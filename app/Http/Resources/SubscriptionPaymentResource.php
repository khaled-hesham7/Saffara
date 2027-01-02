<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class SubscriptionPaymentResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id'                   => $this->id,
            'tenant_id'            => $this->tenant_id,
            'amount'               => (float) $this->amount,
            'currency'             => $this->currency ?? 'EGP',
            'payment_method'       => $this->payment_method,
            'payment_kind'         => $this->payload['payment_kind'] ?? null,
            'transaction_id'       => $this->transaction_id,
            'submitted_reference'  => $this->payload['submitted_reference'] ?? null,
            'reviewed_at'          => $this->payload['reviewed_at'] ?? null,
            'reviewed_by'          => $this->when($request->user()?->hasRole('super_admin'), $this->payload['reviewed_by'] ?? null),
            'billing_period_start' => $this->paid_at ? $this->billing_period_start?->toDateString() : null,
            'billing_period_end'   => $this->paid_at ? $this->billing_period_end?->toDateString() : null,
            'billing_period_start_local' => $this->payload['billing_period_start_local'] ?? null,
            'billing_period_end_local'   => $this->payload['billing_period_end_local'] ?? null,
            'status'               => $this->status,
            'notes'                => $this->notes,
            'paid_at'              => $this->paid_at?->toDateTimeString(),
            'created_at'           => $this->created_at?->toDateTimeString(),
            'tenant'               => new TenantResource($this->whenLoaded('tenant')),
        ];
    }
}
