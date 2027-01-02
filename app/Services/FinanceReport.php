<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Support\ActionActor;
use App\Support\VenueMarkets;
use App\Support\VenueTime;
use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;
use Carbon\CarbonInterface;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final class FinanceReport
{
    private Carbon $from;
    private Carbon $until;
    private int $scale;

    public function __construct(private Tenant $tenant, private array $filters)
    {
        $today = VenueTime::now($tenant)->startOfDay();
        [$this->from, $this->until] = match ($filters['period']) {
            'today' => [$today, $today->copy()->addDay()],
            'yesterday' => [$today->copy()->subDay(), $today],
            'week' => [$today->copy()->startOfWeek(CarbonInterface::MONDAY), $today->copy()->startOfWeek(CarbonInterface::MONDAY)->addWeek()],
            'month' => [$today->copy()->startOfMonth(), $today->copy()->startOfMonth()->addMonth()],
            'custom' => [VenueTime::date($filters['date_from'], $tenant), VenueTime::date($filters['date_to'], $tenant)->addDay()],
        };
        $this->from->startOfDay();
        $this->until->startOfDay();
        $this->scale = 10 ** VenueMarkets::precision($tenant->currency);
    }

    public function period(): array
    {
        return [
            'period' => $this->filters['period'],
            'date_from' => $this->from->toDateString(),
            'date_to' => $this->until->copy()->subDay()->toDateString(),
            'timezone' => VenueTime::timezone($this->tenant),
            'currency' => $this->tenant->currency,
        ];
    }

    public function summary(): array
    {
        // A single match may span several collectors or payment methods. Never
        // attribute its whole value or commission to each of those collectors.
        $split = isset($this->filters['staff_id']) || isset($this->filters['payment_method']);
        $bookings = $split ? null : $this->bookingTotals();
        $commission = $split ? null : $this->earnedCommission();
        [$cash, $staff] = $this->collectionTotals();
        $expenses = isset($this->filters['booking_type']) ? null : $this->expenses();
        $collected = $cash['cash_collected'] + $cash['online_collected'];
        $refunded = $cash['cash_refunded'] + $cash['online_refunded'];
        $net = $collected - $refunded;
        $afterCommission = $commission === null ? null : $net - $commission;
        $cost = $expenses === null ? null : array_sum($expenses['categories']);

        return $this->period() + [
            'bookings' => $bookings,
            'cash_flow' => $this->amounts($cash + [
                'collected_amount' => $collected,
                'refunded_amount' => $refunded,
                'net_collected' => $net,
                'commission_amount' => $commission,
                'net_after_commission' => $afterCommission,
                'expenses' => $cost,
                // A subset of expenses, not another deduction (and a float isn't revenue).
                'drawer_expenses' => $expenses['drawer'] ?? null,
                'operating_profit' => $afterCommission === null || $cost === null ? null : $afterCommission - $cost,
            ]),
            'staff' => $staff,
            'expenses_by_category' => $expenses === null ? null : (object) $this->amounts($expenses['categories']),
        ];
    }

    public function transactions(): LengthAwarePaginator
    {
        return $this->transactionRows()->paginate($this->filters['per_page'] ?? 15)
            ->withQueryString()->through($this->localTransaction(...));
    }

    /** Export every matching entry in the same stable order, without applying UI pagination. */
    public function allTransactions(): iterable
    {
        return $this->transactionRows()->cursor()->map($this->localTransaction(...));
    }

    private function transactionRows(): Builder
    {
        return $this->transactionsInPeriod()
            ->select([
                'pay.id', 'pay.payment_code', 'pay.payment_type', 'pay.payment_method', 'pay.amount', 'pay.booking_move_id',
                'pay.paid_at', 'pay.booking_id', 'pay.shift_id', 'b.booking_code', 'b.booking_type', 'b.recurring_schedule_id',
                'b.pitch_id', 'p.name as pitch_name', 's.date as operating_date',
                'staff.id as staff_id', 'staff.name as staff_name', 'pay.recorded_by_actor',
            ])
            ->orderByDesc('pay.paid_at')->orderByDesc('pay.id');
    }

    private function localTransaction(object $row): object
    {
        $row->paid_at = Carbon::parse($row->paid_at, 'UTC')
            ->setTimezone(VenueTime::timezone($this->tenant))->toIso8601String();
        $row->amount = $this->minor($row->amount) / $this->scale;
        $row->refund_kind = Payment::refundKindFor($row->payment_type, $row->booking_move_id);
        $row->recorded_by_actor = ActionActor::forPartner(
            $row->recorded_by_actor === null ? null : json_decode($row->recorded_by_actor, true, flags: JSON_THROW_ON_ERROR)
        );
        if ($row->payment_method === 'cash' && $row->recorded_by_actor !== null) {
            $row->staff_name = $row->recorded_by_actor['name'];
        }

        return $row;
    }

    /** Operating dates use local calendar days, including games after midnight. */
    private function bookings(): Builder
    {
        $query = DB::table('bookings as b')
            ->join('pitches as p', 'p.id', '=', 'b.pitch_id')
            ->join('pitch_slots as s', 's.id', '=', 'b.pitch_slot_id')
            ->whereColumn('p.tenant_id', 'b.tenant_id')->whereColumn('s.pitch_id', 'p.id')
            ->where('b.tenant_id', $this->tenant->id)
            ->where(fn ($q) => $q->where('b.currency', $this->tenant->currency)->orWhereNull('b.currency'))
            ->when($this->filters['pitch_id'] ?? null, fn ($q, $id) => $q->where('b.pitch_id', $id));

        return match ($this->filters['booking_type'] ?? null) {
            'recurring' => $query->whereNotNull('b.recurring_schedule_id'),
            'manual', 'online' => $query->whereNull('b.recurring_schedule_id')->where('b.booking_type', $this->filters['booking_type']),
            default => $query,
        };
    }

    private function bookingTotals(): array
    {
        $dates = [$this->from->toDateString(), $this->until->copy()->subDay()->toDateString()];
        $matches = $this->bookings()->whereBetween('s.date', $dates)
            ->where('b.status', '!=', 'pending_payment')->select('b.id');
        $bookings = Booking::whereIn('id', $matches)->select([
            'id', 'pitch_id', 'pitch_slot_id', 'period_count', 'status',
            'total_price', 'paid_amount', 'remaining_amount', 'settles_at',
        ])->withRefundFlag()->withAttendanceTimes()->lazyById(500);

        // A weekly hold becomes a normal booking when its first payment is posted.
        $holds = [];
        if (!isset($this->filters['booking_type']) || $this->filters['booking_type'] === 'recurring') {
            $holds = PitchSlot::whereBetween('date', $dates)->where('is_recurring', true)->where('status', 'booked')
                ->whereHas('pitch', fn ($q) => $q->withTrashed()->where('tenant_id', $this->tenant->id))
                ->when($this->filters['pitch_id'] ?? null, fn ($q, $id) => $q->where('pitch_id', $id))
                ->whereDoesntHave('bookings', fn ($q) => $q->where('status', '!=', 'cancelled'))
                ->with(['pitch' => fn ($q) => $q->withTrashed()])->lazyById(500);
        }

        return BookingTotals::summarize($this->tenant, $bookings, $holds);
    }

    private function postedPayments(): Builder
    {
        return $this->bookings()->join('payments as pay', 'pay.booking_id', '=', 'b.id')
            ->whereColumn('pay.tenant_id', 'b.tenant_id')->where('pay.currency', $this->tenant->currency)
            ->where('pay.status', 'completed')->where('pay.paid_at', '<=', now())->whereNull('pay.deleted_at');
    }

    private function transactionsInPeriod(): Builder
    {
        return $this->postedPayments()
            // On online refunds created_by_user_id can be the requester, not the person returning funds.
            ->leftJoin('users as staff', fn (JoinClause $join) => $join->where('pay.payment_method', 'cash')
                ->on('staff.id', '=', 'pay.created_by_user_id')
                ->on('staff.tenant_id', '=', 'pay.tenant_id'))
            ->where('pay.paid_at', '>=', $this->from->copy()->utc())
            ->where('pay.paid_at', '<', $this->until->copy()->utc())
            ->when($this->filters['staff_id'] ?? null, fn ($q, $id) => $q->where('staff.id', $id))
            ->when($this->filters['payment_method'] ?? null, fn ($q, $method) => $q->where('pay.payment_method', $method));
    }

    private function collectionTotals(): array
    {
        $cash = ['cash_collected' => 0, 'online_collected' => 0, 'cash_refunded' => 0, 'online_refunded' => 0];
        $staff = [];
        $groups = $this->transactionsInPeriod()
            ->select(['staff.id', 'staff.name', 'pay.payment_method', 'pay.payment_type'])
            ->selectRaw('SUM(pay.amount) as amount')
            ->groupBy('staff.id', 'staff.name', 'pay.payment_method', 'pay.payment_type')
            ->orderBy('staff.id')->get();

        foreach ($groups as $group) {
            $inHand = $group->payment_method === 'cash';
            $key = ($inHand ? 'cash_' : 'online_').($group->payment_type === 'refund' ? 'refunded' : 'collected');
            $amount = $this->minor($group->amount);
            $cash[$key] += $amount;
            if ($inHand) {
                $staff[$group->id] ??= ['staff_id' => $group->id, 'name' => $group->name, 'cash_collected' => 0, 'cash_refunded' => 0];
                $staff[$group->id][$key] += $amount;
            }
        }

        foreach ($staff as $key => $row) {
            $row['expected_cash'] = $row['cash_collected'] - $row['cash_refunded'];
            foreach (['cash_collected', 'cash_refunded', 'expected_cash'] as $field) {
                $row[$field] /= $this->scale;
            }
            $staff[$key] = $row;
        }

        return [$cash, array_values($staff)];
    }

    /** Commission is earned once at actual match end, not once per instalment. */
    private function earnedCommission(): int
    {
        $receipts = $this->postedPayments()->where('b.booking_type', 'online')
            ->where('b.status', '!=', 'pending_payment')->where('b.commission_amount', '>', 0)
            ->where('pay.payment_method', '!=', 'cash')
            ->where(function ($query) {
                $query->whereBetween('b.settles_at', [$this->from->copy()->utc(), $this->until->copy()->utc()])
                    ->orWhere(fn ($legacy) => $legacy->whereNull('b.settles_at')->whereBetween('s.date', [
                        $this->from->copy()->subDay()->toDateString(), $this->until->copy()->subDay()->toDateString(),
                    ]));
            })
            ->select('b.id')->groupBy('b.id')
            ->selectRaw("SUM(CASE WHEN pay.payment_type = 'refund' THEN -pay.amount ELSE pay.amount END) AS retained");

        $commission = 0;
        $matches = Booking::withTrashed()->joinSub($receipts, 'posted', 'posted.id', '=', 'bookings.id')
            ->select(['bookings.*', 'posted.retained'])
            ->with(['pitch' => fn ($q) => $q->withTrashed(), 'slot' => fn ($q) => $q->withTrashed()])
            ->lazyById(250, 'bookings.id', 'id');
        $now = now();
        foreach ($matches as $match) {
            $end = $match->settlementTime($this->tenant);
            if ($end?->gte($this->from) && $end->lt($this->until) && $end->lte($now)) {
                $commission += max(0, min($this->minor($match->commission_amount), $this->minor($match->retained)));
            }
        }

        return $commission;
    }

    /** @return array{categories: array<string, int>, drawer: int} Amounts in minor units. */
    private function expenses(): array
    {
        $rows = Expense::where('tenant_id', $this->tenant->id)->where('currency', $this->tenant->currency)
            ->where('status', 'recorded')->whereNull('voided_at')->where('spent_at', '<=', now())
            ->where('spent_at', '>=', $this->from->copy()->utc())
            ->where('spent_at', '<', $this->until->copy()->utc())
            ->when($this->filters['pitch_id'] ?? null, fn ($q, $id) => $q->where('pitch_id', $id))
            ->when($this->filters['staff_id'] ?? null, fn ($q, $id) => $q->where('created_by_user_id', $id))
            ->when($this->filters['payment_method'] ?? null, fn ($q, $method) => $q->where('payment_method', $method))
            ->groupBy('category')->selectRaw('category, SUM(amount) as total')
            ->selectRaw('SUM(CASE WHEN shift_id IS NOT NULL THEN amount ELSE 0 END) as drawer')
            ->toBase()->get();

        $categories = [];
        $drawer = 0;
        foreach ($rows as $row) {
            $categories[$row->category] = $this->minor($row->total);
            $drawer += $this->minor($row->drawer);
        }

        return compact('categories', 'drawer');
    }

    private function minor(mixed $amount): int
    {
        return BigDecimal::of($amount ?? 0)->multipliedBy($this->scale)->toScale(0, RoundingMode::HalfUp)->toInt();
    }

    private function amounts(array $values): array
    {
        return array_map(fn ($value) => $value === null ? null : $value / $this->scale, $values);
    }
}
