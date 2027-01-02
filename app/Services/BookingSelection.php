<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Support\VenueMarkets;
use App\Support\VenueTime;
use Brick\Math\BigDecimal;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Validation\ValidationException;

/** A single continuous session. Quotes and writes use the same server-side selection. */
final class BookingSelection
{
    private function __construct(
        public readonly Pitch $pitch,
        public readonly Collection $slots,
        public readonly array $items,
    ) {
    }

    public static function rules(): array
    {
        return [
            'slot_ids' => ['sometimes', 'required', 'array', 'list', 'min:1', 'max:1440'],
            'slot_ids.*' => ['required', 'integer', 'min:1', 'distinct'],
        ];
    }

    /** Writes must run in a transaction. No locks or inventory generation on a quote. */
    public static function select(PitchSlot $anchor, ?array $slotIds, bool $online, bool $lock): self
    {
        $ids = array_map('intval', $slotIds ?? [$anchor->id]);
        $key = $slotIds === null ? 'slot' : 'slot_ids';
        if (!in_array($anchor->id, $ids, true) || count(array_unique($ids)) !== count($ids)) {
            throw ValidationException::withMessages([$key => 'اختار الفترات بدون تكرار، بما فيها الفترة الموجودة في الرابط.']);
        }

        $pitch = Pitch::active()->whereKey($anchor->pitch_id)
            ->when($lock, fn ($query) => $query->lockForUpdate())->first();
        if (!$pitch?->tenant?->isOperational()) {
            throw ValidationException::withMessages([$key => 'الملعب غير متاح للحجز.']);
        }

        $date = $anchor->date;
        $grid = $pitch->slotGrid($date);
        if ($date->toDateString() > VenueTime::lastBookableDate($pitch->tenant)->toDateString() || count($ids) > count($grid)) {
            throw ValidationException::withMessages([$key => 'الفترات خارج جدول الحجز المتاح.']);
        }

        // Lock in a fixed order, but display and charge in operating order (including midnight).
        $query = $pitch->slots()->whereKey($ids)->where('date', $date->toDateString());
        $slots = (clone $query)->orderBy('id')->when($lock, fn ($q) => $q->lockForUpdate())->get();
        if ($slots->count() !== count($ids)) {
            throw ValidationException::withMessages([$key => 'اختار فترات لنفس الملعب وفي نفس يوم التشغيل.']);
        }
        $available = $online ? $query->bookableOnline($pitch->tenant) : $query->bookableManually();
        if ($available->count() !== count($ids)) {
            throw ValidationException::withMessages([$key => 'إحدى الفترات غير متاحة. لم يتم حجز أي فترة.']);
        }

        $order = array_flip(array_keys($grid));
        $slots = $slots->sortBy(fn (PitchSlot $slot) => $order[$slot->start_time] ?? PHP_INT_MAX)->values();
        $items = [];
        $previousEnd = null;
        foreach ($slots as $position => $slot) {
            $start = $slot->startsAt($pitch);
            if (($grid[$slot->start_time] ?? null) !== $slot->end_time || !$start->isFuture()
                || ($previousEnd && !$start->equalTo($previousEnd))) {
                throw ValidationException::withMessages([$key => 'اختار فترات متتالية لم تبدأ بعد، بدون فواصل.']);
            }
            $previousEnd = $slot->endsAt($pitch);
            $items[] = [
                'pitch_slot_id' => $slot->id, 'position' => $position, 'slot_date' => $date->toDateString(),
                'slot_start' => $slot->start_time, 'slot_end' => $slot->end_time,
                'price' => VenueMarkets::format($online ? $slot->online_price : $slot->manual_price, $pitch->tenant->currency),
            ];
        }

        return new self($pitch, $slots, $items);
    }

    public function total(): BigDecimal
    {
        $total = BigDecimal::sum(...array_column($this->items, 'price'));
        if ($total->isGreaterThan('99999999.999')) {
            throw ValidationException::withMessages(['slot_ids' => 'إجمالي السعر أكبر من الحد الممكن للحجز الواحد.']);
        }

        return $total;
    }

    /** Round and cap deposit and commission per period, then collect one transfer. */
    public function quote(OnlinePaymentPolicy $policy): array
    {
        $total = $this->total();
        $deposit = $commission = BigDecimal::zero();
        foreach ($this->items as $item) {
            $quote = $policy->quote($this->pitch->tenant, $item['price']);
            $deposit = $deposit->plus($quote['deposit_amount']);
            $commission = $commission->plus($quote['commission_amount']);
        }

        return [
            'currency' => $this->pitch->tenant->currency,
            'total_price' => (string) $total,
            'deposit_amount' => (string) $deposit,
            'remaining_amount' => (string) $total->minus($deposit),
            'commission_amount' => (string) $commission,
        ];
    }

    public function bookingAttributes(): array
    {
        return [
            'pitch_slot_id' => $this->slots->first()->id,
            'period_count' => $this->slots->count(),
            'settles_at' => $this->slots->last()->endsAt($this->pitch)->utc(),
            'unit_price' => $this->items[0]['price'],
            'pitch_id' => $this->pitch->id,
            'tenant_id' => $this->pitch->tenant_id,
            'currency' => $this->pitch->tenant->currency,
        ];
    }

    public function attachPeriods(Booking $booking): void
    {
        foreach (array_chunk($this->items, 100) as $chunk) {
            $booking->periods()->attach(array_column($chunk, null, 'pitch_slot_id'));
        }
    }

    public function createBooking(array $attributes): Booking
    {
        $booking = Booking::create($this->bookingAttributes() + $attributes);
        if ($booking->period_count > 1) {
            $this->attachPeriods($booking);
        }

        return $booking;
    }
}
