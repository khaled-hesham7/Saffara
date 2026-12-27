<?php

namespace App\Services;

use App\Models\SubscriptionPayment;
use App\Models\Tenant;
use App\Models\User;
use App\Support\VenueTime;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;

class SubscriptionPaymentService
{
    public static function canAccess(User $user, Tenant $tenant, bool $pay = false): bool
    {
        if ((int) $user->tenant_id !== (int) $tenant->id || $user->status === 'banned') {
            return false;
        }

        // The actual owner is inactive until the first paid subscription is approved.
        if ($user->hasRole('tenant_owner')) {
            return (int) $user->id === (int) $tenant->owner_id;
        }

        return $user->status === 'active' && $user->hasRole('tenant_staff')
            && ($user->can('subscription.pay') || (!$pay && $user->can('subscription.view')));
    }

    public function submit(User $actor, string $method, string $reference): SubscriptionPayment
    {
        return DB::transaction(function () use ($actor, $method, $reference) {
            $tenant = Tenant::lockForUpdate()->findOrFail($actor->tenant_id);
            $owner = $this->lockAndVerifyParties($tenant, $actor->id);
            abort_unless($owner, 403);
            $this->assertPaymentDue($tenant);

            $pending = $tenant->subscriptionPayments()->where('status', 'pending')->lockForUpdate()->first();
            if ($pending) {
                $claim = $pending->payload;
                abort_unless($pending->payment_method === $method && ($claim['submitted_reference'] ?? null) === $reference
                    && (int) ($claim['submitted_by'] ?? 0) === (int) $actor->id
                    && (int) ($claim['owner_id'] ?? $claim['submitted_by']) === (int) $owner->id,
                    409, 'Another payment is already awaiting review.');

                return $pending;
            }

            // The schema requires proposed dates. Recalculate them at approval,
            // so time spent waiting for review never shortens a subscription.
            $start = VenueTime::now($tenant);
            return $tenant->subscriptionPayments()->create([
                'amount' => $tenant->subscription_price,
                'currency' => $tenant->currency,
                'payment_method' => $method,
                'status' => 'pending',
                'billing_period_start' => $start->toDateString(),
                'billing_period_end' => $this->endDate($tenant, $start)->toDateString(),
                // Do not reserve a globally unique transaction ID on an unverified claim.
                'payload' => [
                    'submitted_reference' => $reference,
                    'owner_id' => $owner->id,
                    'submitted_by' => $actor->id,
                    'billing_period' => $tenant->subscription_billing_period,
                    'period_days' => $tenant->subscription_period_days,
                ],
            ]);
        }, 3);
    }

    public function review(SubscriptionPayment $payment, User $admin, ?string $rejectionReason = null): SubscriptionPayment
    {
        try {
            return DB::transaction(function () use ($payment, $admin, $rejectionReason) {
                $tenant = Tenant::lockForUpdate()->findOrFail($payment->tenant_id);
                $payment = $tenant->subscriptionPayments()->lockForUpdate()->findOrFail($payment->id);
                abort_unless($payment->status === 'pending', 409, 'Payment has already been reviewed.');
                $claim = $payment->payload ?? [];
                $submittedBy = (int) ($claim['submitted_by'] ?? 0);
                // Older claims could only be filed by the owner.
                $originalOwner = (int) ($claim['owner_id'] ?? $submittedBy);
                $admin = User::lockForUpdate()->find($admin->id);
                abort_unless($admin && $admin->status === 'active'
                    && !in_array((int) $admin->id, [$submittedBy, $originalOwner, (int) $tenant->owner_id], true), 403);

                // Acquire every account lock before the first roles/permissions read
                // on repeatable-read databases. Stale claims must still be rejectable.
                $owner = $rejectionReason === null ? $this->lockAndVerifyParties($tenant, $submittedBy) : null;
                abort_unless($admin->hasRole('super_admin'), 403);

                $payment->created_by_user_id = $admin->id;
                $payment->payload = array_merge($claim, [
                    'reviewed_by' => $admin->id,
                    'reviewed_at' => now()->toIso8601String(),
                ]);
                if ($rejectionReason !== null) {
                    $payment->update(['status' => 'failed', 'notes' => $rejectionReason]);

                    return $payment;
                }

                $this->assertPaymentDue($tenant);
                abort_unless($owner && (int) $owner->id === $originalOwner
                    && filled($claim['submitted_reference'] ?? null)
                    && $payment->amount === $tenant->subscription_price && $payment->currency === $tenant->currency
                    && ($claim['billing_period'] ?? null) === $tenant->subscription_billing_period
                    && ($claim['period_days'] ?? null) === $tenant->subscription_period_days,
                    409, 'Payment details no longer match this subscription. Reject the request and resubmit.');

                $start = VenueTime::now($tenant);
                $end = $this->endDate($tenant, $start);
                TransferReference::record($claim['submitted_reference'], 'incoming');
                $payment->update([
                    'status' => 'completed',
                    'transaction_id' => $claim['submitted_reference'],
                    'paid_at' => now(),
                    'billing_period_start' => $start->toDateString(),
                    'billing_period_end' => $end->toDateString(),
                ]);
                $tenant->update([
                    'status' => 'active',
                    'subscription_starts_at' => $start->utc(),
                    'subscription_expires_at' => $end->utc(),
                ]);
                $owner->update(['status' => 'active']);
                Sanctum::personalAccessTokenModel()::where('tokenable_type', $owner->getMorphClass())
                    ->whereIn('tokenable_id', $tenant->users()->withTrashed()->select('users.id'))
                    ->where('name', 'subscription_checkout')->delete();

                return $payment;
            }, 3);
        } catch (UniqueConstraintViolationException) {
            abort(409, 'This transaction has already been recorded.');
        }
    }

    /** Re-check both accounts under the tenant lock, not from cached authentication relations. */
    private function lockAndVerifyParties(Tenant $tenant, int $submittedBy): ?User
    {
        $users = $tenant->users()->whereKey([$tenant->owner_id, $submittedBy])
            ->orderBy('id')->lockForUpdate()->get()->keyBy('id');
        $owner = $users->get($tenant->owner_id);
        $submitter = $users->get($submittedBy);
        if (!$owner || $owner->status === 'banned' || !$owner->hasRole('tenant_owner')
            || !$submitter || !self::canAccess($submitter, $tenant, pay: true)) {
            return null;
        }

        return $owner;
    }

    private function assertPaymentDue(Tenant $tenant): void
    {
        $eligible = in_array($tenant->status, ['awaiting_payment', 'suspended'], true)
            || ($tenant->status === 'active' && $tenant->hasExpiredSubscription());
        abort_unless($eligible && (float) $tenant->subscription_price > 0, 409, 'No subscription payment is due.');
    }

    private function endDate(Tenant $tenant, Carbon $start): Carbon
    {
        return match ($tenant->subscription_billing_period) {
            'monthly' => $start->copy()->addMonthNoOverflow(),
            'yearly' => $start->copy()->addYearNoOverflow(),
            'custom' => $tenant->subscription_period_days > 0
                ? $start->copy()->addDays($tenant->subscription_period_days)
                : abort(409, 'An administrator must set the custom subscription duration.'),
            default => abort(409, 'Invalid subscription duration.'),
        };
    }
}
