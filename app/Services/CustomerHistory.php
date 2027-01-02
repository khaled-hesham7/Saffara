<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\Payment;
use App\Models\PitchSlot;
use App\Models\RecurringSchedule;
use App\Models\Tenant;
use App\Support\VenueTime;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

final class CustomerHistory
{
    public function __construct(private Tenant $tenant) {}

    /** Select the page of identities first. Never load the entire club's history to display 15 contacts. */
    public function customers(?string $phone, ?string $name, int $pageSize): LengthAwarePaginator
    {
        $page = $this->contacts()->select('phone_key')
            ->when($phone !== null, fn ($q) => $q->where('phone_key', 'like', '%'.$phone.'%'))
            ->when($name !== null, fn ($q) => $q->where('name', 'like', '%'.$name.'%'))
            ->groupBy('phone_key')->orderBy('phone_key')->paginate($pageSize)->withQueryString();
        $summaries = $this->summaries($page->getCollection()->pluck('phone_key')->all());

        return $page->through(fn ($contact) => $summaries[$contact->phone_key]->fields());
    }

    /** Prefix suggestions never fetch payment totals or load a history per result. */
    public function lookup(string $phone): array
    {
        // The stored contact key normally folds international prefixes only on a complete number.
        $prefix = preg_replace('/^00/', '+', $phone);
        if ($this->tenant->countryCode() === 'EG') {
            $prefix = preg_replace('/^\+?20(1[0125]\d{0,8})$/D', '0$1', $prefix);
        }
        if (strlen(ltrim($prefix, '+')) < 3) {
            return ['suggestions' => [], 'exact_match' => null];
        }

        $latest = $this->namedContacts($prefix, exact: false)->groupLimit(1, 'phone_key');
        $suggestions = DB::query()->fromSub($latest, 'latest_contacts')
            ->select('phone_key as customer_phone', 'name as customer_name')
            ->orderBy('phone_key')->limit(5)->get();
        $exact = null;
        if ($suggestions->containsStrict('customer_phone', $phone)) {
            $summary = $this->summaries([$phone], includeMoney: false)[$phone]->fields();
            $exact = array_intersect_key($summary, array_flip([
                'customer_name', 'customer_phone', 'booking_count', 'attended_count', 'no_show_count',
                'cancelled_count', 'attendance_pending_count', 'no_show_percentage', 'last_booking_at',
                'next_booking_at', 'has_active_recurring',
            ]));
        }

        return ['suggestions' => $suggestions, 'exact_match' => $exact];
    }

    /** Re-read the exact phone on submission. Never accept an arbitrary contact id or the first prefix match. */
    public function nameForBooking(string $phone): ?string
    {
        return strlen(ltrim($phone, '+')) >= 3 ? $this->namedContacts($phone, exact: true)->value('name') : null;
    }

    private function namedContacts(string $phone, bool $exact): QueryBuilder
    {
        return $this->contacts($phone, $exact)->whereNotNull('name')->where('name', '<>', '')
            ->orderByDesc('contact_at')->orderByDesc('source_order')->orderByDesc('contact_id');
    }

    private function contacts(?string $phone = null, bool $exact = false): QueryBuilder
    {
        $bookings = $this->bookings()->selectRaw('bookings.customer_phone_key as phone_key, bookings.customer_name as name,
            bookings.created_at as contact_at, 1 as source_order, bookings.id as contact_id');
        $holds = $this->holds()->selectRaw('pitch_slots.recurring_phone_key, pitch_slots.recurring_customer_name,
            r.created_at, 2, pitch_slots.id');
        $schedules = $this->schedules()->selectRaw('customer_phone_key, customer_name, updated_at, 3, id');
        if ($phone !== null) {
            // Filter inside each union branch to use the contact indexes on a busy club.
            $operator = $exact ? '=' : 'like';
            $value = $exact ? $phone : $phone.'%';
            $bookings->where('bookings.customer_phone_key', $operator, $value);
            $holds->where('pitch_slots.recurring_phone_key', $operator, $value);
            $schedules->where('customer_phone_key', $operator, $value);
        }

        return DB::query()->fromSub($bookings->toBase()->unionAll($holds->toBase())
            ->unionAll($schedules->toBase()), 'contacts');
    }

    public function customer(string $phone): array
    {
        $summary = $this->summaries([$phone])[$phone]->fields();
        abort_unless($summary['booking_count'] || $summary['has_active_recurring'], 404);

        return $summary;
    }

    /** One row per reservation, not per period or ledger entry. */
    public function history(string $phone, int $pageSize): LengthAwarePaginator
    {
        // Midnight periods on an overnight shift follow the evening of their operating date.
        $offset = fn (string $slot) => "CASE WHEN COALESCE($slot.day_closing_time, p.closing_time) <= COALESCE($slot.day_opening_time, p.opening_time)
            AND $slot.start_time < COALESCE($slot.day_closing_time, p.closing_time) THEN 1 ELSE 0 END";
        $bookings = $this->bookings()->where('bookings.customer_phone_key', $phone)
            ->selectRaw('bookings.id as ref, 0 as unbilled, s.date as operating_date, '.$offset('s').' as next_day, s.start_time')->toBase();
        $holds = $this->holds()->where('pitch_slots.recurring_phone_key', $phone)
            ->selectRaw('pitch_slots.id, 1, pitch_slots.date, '.$offset('pitch_slots').', pitch_slots.start_time')->toBase();
        $page = DB::query()->fromSub($bookings->unionAll($holds), 'visits')
            ->orderByDesc('operating_date')->orderByDesc('next_day')->orderByDesc('start_time')
            ->orderBy('unbilled')->orderByDesc('ref')->paginate($pageSize)->withQueryString();

        $refs = $page->getCollection();
        $reservations = $this->bookings()->where('bookings.customer_phone_key', $phone)
            ->whereKey($refs->where('unbilled', 0)->pluck('ref'))->select('bookings.*')
            ->withHistoryDetails()->with('bookingLink:id,tenant_id,expires_at,accepted_at,revoked_at')
            ->with(['payments' => fn ($q) => $q
                ->where('tenant_id', $this->tenant->id)->where('currency', $this->tenant->currency)
                ->orderBy('id')])->get()->keyBy('id');
        $weekly = $this->holds()->where('pitch_slots.recurring_phone_key', $phone)
            ->whereKey($refs->where('unbilled', 1)->pluck('ref'))->select('pitch_slots.*')
            ->with(['pitch' => fn ($q) => $q->withTrashed()])->get()->keyBy('id');

        return $page->through(function ($entry) use ($reservations, $weekly) {
            $visit = ($entry->unbilled ? $weekly : $reservations)->get($entry->ref);
            abort_unless($visit, 409, 'تغيرت الحجوزات، أعد تحميل السجل.');

            return $visit;
        });
    }

    /** @return array<string|int, CustomerSummary> */
    private function summaries(array $phones, bool $includeMoney = true): array
    {
        if (!$phones) {
            return [];
        }
        $summaries = [];
        foreach ($phones as $phone) {
            $summaries[$phone] = new CustomerSummary($this->tenant, $phone);
        }

        $query = $this->bookings()->whereIn('bookings.customer_phone_key', $phones);
        $bookings = (clone $query)->select([
            'bookings.id', 'bookings.pitch_id', 'bookings.pitch_slot_id', 'bookings.period_count', 'bookings.status',
            'bookings.customer_name', 'bookings.customer_phone_key', 'bookings.created_at',
            'bookings.total_price', 'bookings.paid_amount', 'bookings.settles_at',
        ])->withRefundFlag()->withAttendanceTimes()->with([
            'pitch' => fn ($q) => $q->withTrashed(), 'slot' => fn ($q) => $q->withTrashed(),
        ])->lazyById(250, 'bookings.id', 'id');
        foreach ($bookings as $booking) {
            $summaries[$booking->customer_phone_key]->addBooking($booking);
        }

        $holds = $this->holds()->whereIn('pitch_slots.recurring_phone_key', $phones)
            ->select('pitch_slots.*', 'r.created_at as reserved_at')->withCasts(['reserved_at' => 'datetime'])
            ->with(['pitch' => fn ($q) => $q->withTrashed()])->lazyById(250, 'pitch_slots.id', 'id');
        foreach ($holds as $slot) {
            $summaries[$slot->recurring_phone_key]->addHold($slot);
        }
        foreach ($this->schedules()->whereIn('customer_phone_key', $phones)->lazyById() as $schedule) {
            $summaries[$schedule->customer_phone_key]->addSchedule($schedule->customer_name, $schedule->updated_at);
        }
        if (!$includeMoney) {
            return $summaries;
        }

        // A move retains the booking ID; count only actual posted amounts, including price adjustments.
        $ledger = Payment::joinSub($query->select('bookings.id', 'bookings.customer_phone_key'), 'b', 'b.id', '=', 'payments.booking_id')
            ->where('payments.tenant_id', $this->tenant->id)->where('payments.currency', $this->tenant->currency)
            ->where(fn ($q) => $q->where(fn ($q) => $q->where('status', 'completed')->where('paid_at', '<=', now()))
                ->orWhere(fn ($q) => $q->where('status', 'pending')->where('payment_type', 'refund')))
            ->groupBy('b.customer_phone_key', 'payment_type', 'status')
            ->selectRaw('b.customer_phone_key, payment_type, status, SUM(amount) as total')->toBase()->get();
        foreach ($ledger as $row) {
            $summaries[$row->customer_phone_key]->addMoney($row->payment_type, $row->status, $row->total);
        }

        return $summaries;
    }

    private function bookings(): Builder
    {
        return Booking::query()->join('pitches as p', 'p.id', '=', 'bookings.pitch_id')
            ->join('pitch_slots as s', 's.id', '=', 'bookings.pitch_slot_id')
            ->whereColumn('p.tenant_id', 'bookings.tenant_id')->whereColumn('p.id', 's.pitch_id')
            ->where('bookings.tenant_id', $this->tenant->id)->whereNotNull('bookings.customer_phone_key')
            ->where('bookings.status', '!=', 'pending_payment');
    }

    private function holds(): Builder
    {
        return PitchSlot::query()->join('pitches as p', 'p.id', '=', 'pitch_slots.pitch_id')
            ->join('recurring_schedules as r', 'r.id', '=', 'pitch_slots.recurring_schedule_id')
            ->whereColumn('r.pitch_id', 'p.id')->whereColumn('r.tenant_id', 'p.tenant_id')
            ->where('p.tenant_id', $this->tenant->id)->whereNotNull('pitch_slots.recurring_phone_key')
            ->where('pitch_slots.status', 'booked')->where('pitch_slots.is_recurring', true)
            ->whereDoesntHave('booking');
    }

    private function schedules(): Builder
    {
        return RecurringSchedule::where('tenant_id', $this->tenant->id)->whereNotNull('customer_phone_key')
            ->where('status', 'active')->whereHas('pitch', fn ($q) => $q->where('tenant_id', $this->tenant->id))
            ->where(fn ($q) => $q->whereNull('end_date')
                ->orWhere('end_date', '>=', VenueTime::now($this->tenant)->toDateString()));
    }
}
