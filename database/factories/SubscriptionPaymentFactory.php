<?php

namespace Database\Factories;

use App\Models\SubscriptionPayment;
use App\Models\Tenant;
use App\Support\VenueTime;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

/** @extends Factory<SubscriptionPayment> */
class SubscriptionPaymentFactory extends Factory
{
    public function definition(): array
    {
        return [
            'tenant_id' => Tenant::factory(),
            'payment_method' => 'bank_transfer',
            'status' => 'completed',
        ];
    }

    protected function expandAttributes(array $definition): array
    {
        $data = parent::expandAttributes($definition);
        $tenant = Tenant::findOrFail($data['tenant_id']);
        $timezone = VenueTime::timezone($tenant);
        $start = isset($data['billing_period_start'])
            ? Carbon::parse($data['billing_period_start'], $timezone)
            : ($tenant->subscription_starts_at ?? now())->copy()->setTimezone($timezone);
        $end = TenantFactory::periodEnd($start, $tenant->subscription_billing_period, $tenant->subscription_period_days);
        $paid = $data['status'] === 'completed';

        return $data + [
            'amount' => $tenant->subscription_price,
            'currency' => $tenant->currency,
            'billing_period_start' => $start->toDateString(),
            'billing_period_end' => $end->toDateString(),
            'transaction_id' => $paid ? 'SUB-'.Str::ulid() : null,
            'paid_at' => $paid ? now() : null,
        ];
    }
}
