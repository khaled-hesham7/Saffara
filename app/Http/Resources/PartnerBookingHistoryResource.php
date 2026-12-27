<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;

class PartnerBookingHistoryResource extends BookingHistoryResource
{
    public function toArray(Request $request): array
    {
        return parent::toArray($request) + [
            'recurring_schedule_id' => $this->recurring_schedule_id,
            'customer_name' => $this->customer_name ?? $this->user?->name,
            'customer_phone' => $this->customer_phone ?? $this->user?->phone,
            'notes' => $this->notes,
            'cancellation_reason' => $this->cancellation_reason,
        ];
    }
}
