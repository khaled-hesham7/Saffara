<?php

namespace App\Services;

use App\Models\Shift;
use App\Models\User;
use App\Support\VenueMarkets;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ShiftService
{
    /**
     * Called inside the payment transaction, before inserting a cash receipt/refund.
     * Locking the staff row also serializes first receipt vs. opening a new shift.
     */
    public static function openShiftId(?User $actor, int $tenantId): ?int
    {
        if (!$actor || (int) $actor->tenant_id !== $tenantId) {
            return null;
        }

        User::where('tenant_id', $tenantId)->whereKey($actor->id)->lockForUpdate()->firstOrFail();

        return Shift::where('tenant_id', $tenantId)->where('staff_id', $actor->id)
            ->where('status', 'open')->lockForUpdate()->value('id');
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

    public function open(User $actor, int $staffId): Shift
    {
        abort_unless($this->canManage($actor, $staffId), 403);

        return DB::transaction(function () use ($actor, $staffId) {
            $staff = User::where('tenant_id', $actor->tenant_id)->where('status', 'active')
                ->whereKey($staffId)->lockForUpdate()->firstOrFail();
            abort_unless($staff->hasRole(['tenant_staff', 'tenant_owner']), 404);
            abort_if(Shift::where('tenant_id', $actor->tenant_id)->where('staff_id', $staffId)
                ->where('status', 'open')->lockForUpdate()->first(), 409, 'This employee already has an open shift.');

            return Shift::create([
                'staff_id' => $staffId,
                'tenant_id' => $actor->tenant_id,
                'currency' => $actor->tenant->currency,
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
            ->withSum(['payments as live_refunded' => fn ($payments) => $cash($payments)->where('payment_type', 'refund')], 'amount');
    }

    public static function totals(Shift $shift): array
    {
        $open = $shift->status === 'open';
        $collected = (float) ($open ? $shift->live_collected : $shift->collected_cash);
        $refunded = (float) ($open ? $shift->live_refunded : $shift->refunded_cash);
        $precision = VenueMarkets::precision($shift->currency);

        return [
            'collected_cash' => round($collected, $precision),
            'refunded_cash' => round($refunded, $precision),
            'expected_cash' => $open ? round($collected - $refunded, $precision) : (float) $shift->expected_cash,
        ];
    }

    public function close(Shift $shift, User $actor, array $data): Shift
    {
        return DB::transaction(function () use ($shift, $actor, $data) {
            // Obtain the same lock as the cash writer before reading committed payments.
            $shift = Shift::where('tenant_id', $actor->tenant_id)->lockForUpdate()->findOrFail($shift->id);
            abort_unless($this->canManage($actor, $shift->staff_id), 404);
            abort_unless($shift->status === 'open', 409, 'This shift has already been closed.');
            $snapshot = $this->withCashTotals(Shift::query())->findOrFail($shift->id);
            $totals = self::totals($snapshot);
            $this->checkHandoffDirection($totals['expected_cash'], 'declared_cash', $data);
            $shift->update($totals + [
                'status' => 'closed',
                'declared_cash' => $data['declared_cash'],
                'closing_notes' => $data['notes'] ?? null,
                'closed_at' => now(),
                'closed_by_user_id' => $actor->id,
            ]);

            return $shift;
        }, 3);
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
            $this->checkHandoffDirection((float) $shift->expected_cash, 'received_cash', $data);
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

    private function checkHandoffDirection(float $expected, string $field, array $data): void
    {
        // A refund paid in a later shift may require reimbursement from the owner.
        if ($expected >= 0 && $data[$field] < 0) {
            throw ValidationException::withMessages([$field => 'Negative handovers require a net refund balance.']);
        }
    }
}
