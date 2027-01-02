<?php

namespace App\Http\Resources;

use App\Models\PayoutAccount;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PayoutAccountResource extends JsonResource
{
    private bool $includeDetails = false;

    public function withDetails(): self
    {
        $this->includeDetails = true;

        return $this;
    }

    public function toArray(Request $request): array
    {
        $details = $this->details;
        $viewer = $request->user();
        $manager = $viewer->hasRole(['super_admin', 'tenant_owner']) || $viewer->can('wallet.manage_payout_accounts');

        return [
            'id' => $this->id,
            'tenant_id' => $this->tenant_id,
            'venue_name' => $this->whenLoaded('tenant', fn () => $this->tenant->name),
            'status' => $this->status,
            'currency' => $this->currency,
            ...PayoutAccount::masked($details),
            'details' => $this->when($manager && $this->includeDetails, $details),
            $this->mergeWhen($manager, fn () => [
                'replaces_id' => $this->replaces_id,
                'submitted_by' => $this->submitted_by,
                'submitted_at' => $this->created_at->toIso8601String(),
                'reviewed_by' => $this->reviewed_by,
                'reviewed_at' => $this->reviewed_at?->toIso8601String(),
                'rejection_reason' => $this->rejection_reason,
                'archived_at' => $this->archived_at?->toIso8601String(),
            ]),
        ];
    }
}
