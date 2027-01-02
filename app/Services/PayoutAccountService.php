<?php

namespace App\Services;

use App\Models\PayoutAccount;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Support\Facades\DB;

final class PayoutAccountService
{
    public const MANAGE = 'wallet.manage_payout_accounts';

    /** PartnerAction holds the exclusive tenant lock through the audit write.
     * Recheck the grant while holding the same owner, staff and venue locks as a withdrawal. */
    public function submit(User $actor, array $details, ?PayoutAccount $original = null): PayoutAccount
    {
        return DB::transaction(function () use ($actor, $details, $original) {
            $tenant = $this->lockManager($actor);
            if ($original) {
                $this->retire($tenant, $actor, $original);
            }

            return PayoutAccount::create([
                'tenant_id' => $tenant->id,
                'submitted_by' => $actor->id,
                'replaces_id' => $original?->id,
                'currency' => $tenant->currency,
                'details' => $details,
                'status' => 'pending',
            ]);
        }, 3);
    }

    public function archive(User $actor, PayoutAccount $account): PayoutAccount
    {
        return DB::transaction(fn () => $this->retire($this->lockManager($actor), $actor, $account), 3);
    }

    private function lockManager(User $actor): Tenant
    {
        $tenant = Tenant::lockForUpdate()->findOrFail($actor->tenant_id);
        $current = User::where('tenant_id', $tenant->id)->lockForUpdate()->findOrFail($actor->id);
        WalletService::authorizeAccess($current, $tenant, self::MANAGE);

        return $tenant;
    }

    private function retire(Tenant $tenant, User $actor, PayoutAccount $original): PayoutAccount
    {
        $account = PayoutAccount::where('tenant_id', $tenant->id)->lockForUpdate()->findOrFail($original->id);
        abort_if($account->archived_at, 409, 'حساب الاستلام ده اتغيّر أو اتأرشف بالفعل.');
        $account->update(['archived_at' => now(), 'archived_by' => $actor->id]);

        return $account;
    }

    public function review(PayoutAccount $original, User $actor, ?string $reason = null): PayoutAccount
    {
        return DB::transaction(function () use ($original, $actor, $reason) {
            $tenant = Tenant::lockForUpdate()->findOrFail($original->tenant_id);
            $admin = User::lockForUpdate()->findOrFail($actor->id);
            $account = PayoutAccount::where('tenant_id', $tenant->id)->lockForUpdate()->findOrFail($original->id);
            abort_unless($admin->status === 'active' && $admin->hasRole('super_admin')
                && $admin->tenant_id !== $tenant->id && $admin->id !== $tenant->owner_id
                && $admin->id !== $account->submitted_by, 403);
            abort_unless($account->status === 'pending' && !$account->archived_at,
                409, 'تمت مراجعة الحساب أو استبداله. حدّث قائمة الطلبات.');
            abort_if($reason === null && $account->currency !== $tenant->currency, 409, 'عملة الحساب مختلفة عن عملة النادي.');

            $account->update([
                'status' => $reason === null ? 'approved' : 'rejected',
                'rejection_reason' => $reason,
                'reviewed_by' => $admin->id,
                'reviewed_at' => now(),
            ]);

            return $account;
        }, 3);
    }
}
