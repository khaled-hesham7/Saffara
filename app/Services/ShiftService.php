<?php

namespace App\Services;

use App\Models\Shift;
use App\Models\User;
use App\Support\VenueMarkets;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ShiftService
{
    /**
     * Keep the operator and their shift locked for the entire write. An owner
     * can work without a shift, but an employee must have their own open one.
     */
    public static function openShiftId(User $actor, int $tenantId): ?int
    {
        abort_unless((int) $actor->tenant_id === $tenantId, 403);

        $staff = User::where('tenant_id', $tenantId)->whereKey($actor->id)->lockForUpdate()->firstOrFail();

        $id = Shift::where('tenant_id', $tenantId)->where('staff_id', $actor->id)
            ->where('status', 'open')->lockForUpdate()->value('id');

        if (!$staff->hasRole('tenant_owner')) {
            abort_unless($staff->status === 'active' && $staff->hasRole('tenant_staff'), 403);
            if (!$id) {
                throw new HttpResponseException(response()->json([
                    'success' => false,
                    'code' => 'shift_required',
                    'message' => 'افتح وردية باسمك أولًا قبل تنفيذ الإجراء.',
                ], 409));
            }
        }

        return $id;
    }

    public function visibleTo(User $actor): Builder
    {
        $query = Shift::where('tenant_id', $actor->tenant_id);
        if (!$actor->hasRole('tenant_owner') && !$actor->can('shifts.view_all')) {
            $query->where('staff_id', $actor->id);
        }

        return $query;
    }

    private function canManage(User $actor, int $staffId): bool
    {
        return $actor->id === $staffId || $actor->hasRole('tenant_owner') || $actor->can('shifts.manage');
    }

    public function open(User $actor, int $staffId, string|int|float $openingCash = 0): Shift
    {
        abort_unless($this->canManage($actor, $staffId), 403);

        return DB::transaction(function () use ($actor, $staffId, $openingCash) {
            $staff = User::where('tenant_id', $actor->tenant_id)->where('status', 'active')
                ->whereKey($staffId)->lockForUpdate()->firstOrFail();
            abort_unless($staff->hasRole(['tenant_staff', 'tenant_owner']), 404);
            abort_if(!$actor->hasRole('tenant_owner') && $staff->hasRole('tenant_owner'), 403);
            abort_if(Shift::where('tenant_id', $actor->tenant_id)->where('staff_id', $staffId)
                ->where('status', 'open')->lockForUpdate()->first(), 409, 'This employee already has an open shift.');

            return Shift::create([
                'staff_id' => $staffId,
                'tenant_id' => $actor->tenant_id,
                'currency' => $actor->tenant->currency,
                'opening_cash' => $openingCash,
                'status' => 'open',
                'opened_by_user_id' => $actor->id,
                'opened_at' => now(),
            ]);
        }, 3);
    }

    /** Open shifts display running totals; closed shifts always display the frozen handoff. */
    public function withCashTotals(Builder $query): Builder
    {
        $cash = fn (Builder $payments) => $payments
            ->whereColumn('payments.tenant_id', 'shifts.tenant_id')
            ->whereColumn('payments.currency', 'shifts.currency')
            ->whereColumn('payments.created_by_user_id', 'shifts.staff_id')
            ->where('shifts.status', 'open')
            ->where('payments.payment_method', 'cash')->where('payments.status', 'completed');

        return $query
            ->withSum(['payments as live_collected' => fn ($payments) => $cash($payments)->where('payment_type', '!=', 'refund')], 'amount')
            ->withSum(['payments as live_refunded' => fn ($payments) => $cash($payments)->where('payment_type', 'refund')], 'amount')
            ->withSum(['expenses as live_expenses' => fn ($expenses) => $expenses
                ->whereColumn('expenses.tenant_id', 'shifts.tenant_id')
                ->whereColumn('expenses.currency', 'shifts.currency')
                ->where('shifts.status', 'open')->where('payment_method', 'cash')
                ->where('expenses.status', 'recorded')->whereNull('voided_at')], 'amount');
    }

    public static function totals(Shift $shift): array
    {
        $open = $shift->status === 'open';
        $collected = (float) ($open ? $shift->live_collected : $shift->collected_cash);
        $refunded = (float) ($open ? $shift->live_refunded : $shift->refunded_cash);
        $expenses = (float) ($open ? $shift->live_expenses : $shift->drawer_expenses);
        $precision = VenueMarkets::precision($shift->currency);

        return [
            'collected_cash' => round($collected, $precision),
            'refunded_cash' => round($refunded, $precision),
            'drawer_expenses' => round($expenses, $precision),
            'expected_cash' => $open
                ? round((float) $shift->opening_cash + $collected - $refunded - $expenses, $precision)
                : (float) $shift->expected_cash,
        ];
    }

    public function close(Shift $shift, User $actor, array $data): Shift
    {
        return DB::transaction(function () use ($shift, $actor, $data) {
            $shift = $this->lockOpenShift($shift, $actor);
            $type = (int) $shift->staff_id === $actor->id ? 'self' : 'on_behalf';

            return $this->freeze($shift, $actor, $type, $data['notes'] ?? null, $data['declared_cash']);
        }, 3);
    }

    public function forceClose(Shift $shift, User $actor, string $reason): Shift
    {
        return DB::transaction(function () use ($shift, $actor, $reason) {
            $shift = $this->lockOpenShift($shift, $actor);
            abort_unless($actor->hasRole('tenant_owner') ||
                ($actor->can('shifts.manage') && (int) $shift->staff_id !== $actor->id), 403);

            return $this->freeze($shift, $actor, 'forced', $reason);
        }, 3);
    }

    /** Invoked inside the account change transaction with the staff row locked. */
    public function closeForInactiveStaff(User $staff, User $actor): ?int
    {
        abort_unless((int) $staff->tenant_id === (int) $actor->tenant_id, 404);
        // Also retire a legacy open drawer left behind before deactivation
        // started closing shifts, rather than reviving it on reactivation.
        if (!$staff->trashed() && $staff->status === 'active' && !$staff->wasChanged('status')) {
            return null;
        }

        $shift = Shift::where('tenant_id', $staff->tenant_id)->where('staff_id', $staff->id)
            ->where('status', 'open')->lockForUpdate()->first();
        if (!$shift) {
            return null;
        }

        return $this->freeze($shift, $actor, $staff->trashed() ? 'staff_deleted' : 'staff_disabled')->id;
    }

    private function lockOpenShift(Shift $shift, User $actor): Shift
    {
        $shift = Shift::where('tenant_id', $actor->tenant_id)->lockForUpdate()->findOrFail($shift->id);
        abort_unless($this->canManage($actor, $shift->staff_id), 404);
        if (!$actor->hasRole('tenant_owner') && (int) $shift->staff_id !== $actor->id) {
            abort_unless($shift->staff()->where('tenant_id', $actor->tenant_id)->role('tenant_staff')->exists(), 403);
        }
        abort_unless($shift->status === 'open', 409, 'This shift has already been closed.');

        return $shift;
    }

    /**
     * Freeze the ledger under the same lock as collections, refunds and drawer expenses.
     * An unattended close has no cash declaration. Only confirmation records receipt.
     */
    private function freeze(Shift $shift, User $actor, string $type, ?string $notes = null, string|int|float|null $declared = null): Shift
    {
        $totals = self::totals($this->withCashTotals(Shift::query())->findOrFail($shift->id));
        if ($declared !== null) {
            $this->checkHandoffDirection($totals['expected_cash'], 'declared_cash', $declared);
        }
        $shift->update($totals + [
            'status' => 'closed',
            'close_type' => $type,
            'declared_cash' => $declared,
            'closing_notes' => $notes,
            'closed_at' => now(),
            'closed_by_user_id' => $actor->id,
        ]);

        return $shift;
    }

    public function confirm(Shift $shift, User $actor, array $data): Shift
    {
        return DB::transaction(function () use ($shift, $actor, $data) {
            $shift = Shift::where('tenant_id', $actor->tenant_id)->lockForUpdate()->findOrFail($shift->id);
            if (!$actor->hasRole('tenant_owner')) {
                abort_unless($actor->hasRole('tenant_staff') && $actor->can('shifts.confirm')
                    && (int) $shift->staff_id !== $actor->id
                    && $shift->staff()->where('tenant_id', $actor->tenant_id)->role('tenant_staff')->exists(), 403);
            }
            abort_unless($shift->status === 'closed', 409, 'Only a closed, unconfirmed shift can be confirmed.');
            $this->checkHandoffDirection((float) $shift->expected_cash, 'received_cash', $data['received_cash']);
            $shift->update([
                'status' => 'confirmed',
                'received_cash' => $data['received_cash'],
                'variance' => round($data['received_cash'] - $shift->expected_cash, VenueMarkets::precision($shift->currency)),
                'confirmation_notes' => $data['notes'] ?? null,
                'confirmed_at' => now(),
                'confirmed_by_user_id' => $actor->id,
            ]);

            return $shift;
        }, 3);
    }

    private function checkHandoffDirection(float $expected, string $field, float $amount): void
    {
        // Refunds and expenses can exceed the float and cash collected this shift.
        if ($expected >= 0 && $amount < 0) {
            throw ValidationException::withMessages([$field => 'Negative handovers require a negative expected cash balance.']);
        }
    }
}
