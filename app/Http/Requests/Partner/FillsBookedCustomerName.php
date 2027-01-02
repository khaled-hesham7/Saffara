<?php

namespace App\Http\Requests\Partner;

use App\Services\CustomerHistory;
use App\Support\CustomerPhone;

trait FillsBookedCustomerName
{
    protected function prepareForValidation(): void
    {
        $phone = $this->input('customer_phone');
        if ($this->input('customer_name') !== null || !is_string($phone) || mb_strlen($phone) > 20) {
            return;
        }

        $actor = $this->user();
        if (!$actor->hasRole('tenant_owner') && !$actor->can('customers.view')) {
            return;
        }

        $tenant = $actor->tenant;
        $key = CustomerPhone::key($phone, $tenant->countryCode());
        if ($key !== null && ($name = (new CustomerHistory($tenant))->nameForBooking($key)) !== null) {
            $this->merge(['customer_name' => $name]);
        }
    }
}
