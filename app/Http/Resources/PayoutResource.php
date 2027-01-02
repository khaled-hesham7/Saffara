<?php

namespace App\Http\Resources;

use App\Models\PayoutAccount;
use App\Support\VenueMarkets;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PayoutResource extends JsonResource
{
    private bool $includeDestination = false;

    public function withDestination(): self
    {
        $this->includeDestination = true;

        return $this;
    }

    public function toArray(Request $request): array
    {
        // Never resolve an old request against the club's latest account.
        $snapshot = $this->payout_account_snapshot;

        return [
            'id' => $this->id,
            'tenant_id' => $this->tenant_id,
            'venue_name' => $this->whenLoaded('tenant', fn () => $this->tenant->name),
            'amount' => VenueMarkets::format($this->amount, $this->currency),
            'currency' => $this->currency,
            'payout_account_id' => $this->payout_account_id,
            'payout_account' => $snapshot === null ? null : PayoutAccount::masked($snapshot),
            'destination' => $this->when($this->includeDestination && $request->user()->hasRole('super_admin'), $snapshot),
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
