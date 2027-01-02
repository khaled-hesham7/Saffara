<?php

namespace App\Services;

use App\Models\Payment;
use App\Models\Payout;
use App\Models\PayoutAccount;
use App\Models\Tenant;
use App\Models\User;
use App\Support\VenueMarkets;
use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

final class WalletService
{
    public static function authorizeAccess(User $actor, Tenant $tenant, string $permission): void
    {
        abort_unless($actor->status === 'active' && $tenant->isOperational()
            && (int) $actor->tenant_id === $tenant->id, 403);

        // Owners inherit every permission. A role alone must not bypass ownership.
        $allowed = $actor->hasRole('tenant_owner')
            ? (int) $tenant->owner_id === $actor->id
            : $actor->hasRole('tenant_staff') && $actor->can($permission);
        abort_unless($allowed, 403);
    }

    public function balance(Tenant $tenant): array
    {
        $real = $this->ledgerBalance($tenant);
        if (!MockBookingGateway::enabled()) {
            return $real;
        }

        // Preview the whole cycle without allowing test receipts to back a real payout.
        return $this->ledgerBalance($tenant, includeMock: true) + [
            'mock_payments_enabled' => true,
            'withdrawable_balance' => $real['available_balance'],
        ];
    }

    /**
     * Rebuild the balance from posted platform receipts rather than a second mutable
     * balance. Cash taken at the venue never funds a payout. Group before charging
     * the booking's snapshotted fee, including when the player paid in instalments.
     */
    private function ledgerBalance(Tenant $tenant, bool $includeMock = false): array
    {
        $currency = $tenant->currency ?? 'EGP';
        $scale = VenueMarkets::precision($currency);
        $now = now();
        $held = $pending = $released = BigDecimal::zero();

        $platform = Payment::query()
            ->where('tenant_id', $tenant->id)->where('currency', $currency)
            ->where('payment_method', '!=', 'cash')
            ->when(!$includeMock, fn ($q) => $q->where('payment_method', '!=', MockBookingGateway::METHOD))
            ->where(function ($query) use ($now) {
                $query->where(fn ($paid) => $paid->where('status', 'completed')->where('paid_at', '<=', $now))
                    ->orWhere(fn ($refund) => $refund->where('status', 'pending')->where('payment_type', 'refund'));
            })
            ->groupBy('booking_id')
            ->select('booking_id')
            ->selectRaw("SUM(CASE WHEN status = 'pending' THEN 0 WHEN payment_type = 'refund' THEN -amount ELSE amount END) AS retained")
            ->selectRaw("SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END) AS refund_hold");

        $bookings = $tenant->bookings()->withTrashed()
            ->where('booking_type', 'online')->where('status', '!=', 'pending_payment')
            ->where(fn ($q) => $q->where('currency', $currency)->orWhereNull('currency'))
            ->joinSub($platform, 'ledger', 'ledger.booking_id', '=', 'bookings.id')
            ->select('bookings.*', 'ledger.retained', 'ledger.refund_hold')
            ->with(['pitch' => fn ($q) => $q->withTrashed(), 'slot' => fn ($q) => $q->withTrashed()]);

        foreach ($bookings->lazyById(250, 'bookings.id', 'id') as $booking) {
            $retained = BigDecimal::of($booking->retained)->toScale($scale, RoundingMode::HalfUp);
            $fee = BigDecimal::min(BigDecimal::max($retained, 0), BigDecimal::max($booking->commission_amount, 0));
            $net = $retained->minus($fee);
            $hold = BigDecimal::min(BigDecimal::max(0, $net), $booking->refund_hold);
            $held = $held->plus($hold);
            $net = $net->minus($hold);

            if ($net->isNegative() || $booking->settlementTime($tenant)?->lte($now)) {
                $released = $released->plus($net);
            } else {
                $pending = $pending->plus($net);
            }
        }

        $payouts = $tenant->payouts()->where('currency', $currency)
            ->selectRaw('status, SUM(amount) AS total')->groupBy('status')->pluck('total', 'status');
        $reserved = BigDecimal::of($payouts['pending'] ?? 0);
        $paid = BigDecimal::of($payouts['paid'] ?? 0);
        $balance = $released->minus($reserved)->minus($paid);
        $format = fn (BigDecimal $amount) => (string) $amount->toScale($scale, RoundingMode::HalfUp);

        return [
            'currency' => $currency,
            'pending_balance' => $format($pending),
            'held_for_refunds' => $format($held),
            'reserved_for_payouts' => $format($reserved),
            'paid_out' => $format($paid),
            'available_balance' => $format(BigDecimal::max(0, $balance)),
            'deficit' => $format(BigDecimal::max(0, $balance->negated())),
        ];
    }

    public function requestPayout(User $actor, string $amount, string $key, int $accountId): Payout
    {
        return DB::transaction(function () use ($actor, $amount, $key, $accountId) {
            $tenant = Tenant::whereKey($actor->tenant_id)->lockForUpdate()->firstOrFail();
            $actor = User::where('tenant_id', $tenant->id)->lockForUpdate()->findOrFail($actor->id);
            self::authorizeAccess($actor, $tenant, 'wallet.request_payout');

            $requested = BigDecimal::of($amount);
            $existing = $tenant->payouts()->where('idempotency_key', $key)->first();
            if ($existing) {
                abort_unless($requested->isEqualTo($existing->amount) && $existing->requested_by === $actor->id
                    && $existing->payout_account_id === $accountId,
                    409, 'This payout request key was already used for a different transfer.');

                return $existing;
            }

            // An exact retry above must work even after replacement. A new transfer must
            // reference the exact, still-approved destination selected by this operator.
            $account = PayoutAccount::where('tenant_id', $tenant->id)->lockForUpdate()->findOrFail($accountId);
            abort_unless($account->status === 'approved' && !$account->archived_at
                && $account->reviewed_at && $account->reviewed_by && $account->currency === $tenant->currency,
                409, 'اختار حساب استلام معتمد وساري بنفس عملة النادي.');

            $balance = $this->ledgerBalance($tenant);
            abort_if(!$requested->isPositive() || $requested->isGreaterThan($balance['available_balance']),
                409, 'Insufficient available balance.');

            return $tenant->payouts()->create([
                'requested_by' => $actor->id,
                'payout_account_id' => $account->id,
                'payout_account_snapshot' => $account->details,
                'idempotency_key' => $key,
                'amount' => (string) $requested,
                'currency' => $balance['currency'],
                'status' => 'pending',
            ]);
        }, 3);
    }

    /** Confirmation records a transfer made externally. It never initiates one. */
    public function review(Payout $payout, User $admin, ?string $reference, ?string $reason): Payout
    {
        try {
            return DB::transaction(function () use ($payout, $admin, $reference, $reason) {
                $tenant = Tenant::whereKey($payout->tenant_id)->lockForUpdate()->firstOrFail();
                $admin = User::lockForUpdate()->findOrFail($admin->id);
                $payout = $tenant->payouts()->whereKey($payout->id)->lockForUpdate()->firstOrFail();
                abort_if(!$admin->hasRole('super_admin') || $admin->status !== 'active'
                    || $admin->id === $payout->requested_by || $admin->id === $tenant->owner_id
                    || $admin->tenant_id === $tenant->id, 403);
                abort_unless($payout->status === 'pending', 409, 'Payout already reviewed.');

                if ($reference !== null) {
                    $balance = $this->ledgerBalance($tenant);
                    abort_unless($payout->currency === $balance['currency'] && BigDecimal::of($balance['deficit'])->isZero(),
                        409, 'Payout no longer covered after refunds. Reject the request and reconcile first.');
                    TransferReference::record($reference, 'outgoing');
                }
                $payout->update([
                    'status' => $reference !== null ? 'paid' : 'rejected',
                    'transaction_id' => $reference,
                    'reviewed_by' => $admin->id,
                    'reviewed_at' => now(),
                    'rejection_reason' => $reason,
                ]);

                return $payout;
            }, 3);
        } catch (UniqueConstraintViolationException) {
            abort(409, 'This payout transaction was already recorded.');
        }
    }
}
