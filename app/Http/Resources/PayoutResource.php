<?php

namespace App\Http\Resources;

use App\Support\VenueMarkets;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PayoutResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'tenant_id' => $this->tenant_id,
            'venue_name' => $this->whenLoaded('tenant', fn () => $this->tenant->name),
            'amount' => VenueMarkets::format($this->amount, $this->currency),
            'currency' => $this->currency,
            'status' => $this->status,
            'transaction_id' => $this->transaction_id,
            'rejection_reason' => $this->rejection_reason,
            'requested_by' => $this->requested_by,
            'reviewed_by' => $this->reviewed_by,
            'created_at' => $this->created_at?->toIso8601String(),
            'reviewed_at' => $this->reviewed_at?->toIso8601String(),
        ];
    }
}
