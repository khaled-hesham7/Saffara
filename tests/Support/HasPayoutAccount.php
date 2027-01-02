<?php

namespace Tests\Support;

use App\Models\PayoutAccount;
use App\Models\Tenant;
use App\Models\User;

trait HasPayoutAccount
{
    protected function approvedAccountId(Tenant $tenant, User $admin): int
    {
        return PayoutAccount::create([
            'tenant_id' => $tenant->id, 'currency' => $tenant->currency,
            'submitted_by' => $tenant->owner_id,
            'details' => [
                'method' => 'bank_transfer', 'bank_name' => 'Test bank',
                'beneficiary_name' => 'Test owner', 'account_number' => '0001234567',
            ],
            'status' => 'approved', 'reviewed_by' => $admin->id, 'reviewed_at' => now(),
        ])->id;
    }
}
