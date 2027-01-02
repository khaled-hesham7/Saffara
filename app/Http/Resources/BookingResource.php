<?php

namespace App\Http\Resources;

use App\Services\BookingAttendance;
use App\Support\ActionActor;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class BookingResource extends JsonResource
{
    private bool $showCustomer = true;

    public function withCustomerDetails(bool $show): self
    {
        $this->showCustomer = $show;

        return $this;
    }

    public function toArray(Request $request): array
    {
        // Looking up a player's display name below must not expose their full account.
        $user = $this->whenLoaded('user');

        return [
            'id'                    => $this->id,
            'booking_code'          => $this->booking_code,
            'created_by_actor'      => ActionActor::forPartner($this->created_by_actor),
            'cancelled_by_actor'    => ActionActor::forPartner($this->cancelled_by_actor),
            'tenant_id'             => $this->tenant_id,
            'pitch_id'              => $this->pitch_id,
            'pitch_slot_id'         => $this->pitch_slot_id,
            $this->mergeWhen($this->showCustomer, fn () => [
                'user_id' => $this->user_id,
                'customer_name' => $this->customer_name ?? $this->user?->name,
                'customer_phone' => $this->customer_phone ?? $this->user?->phone,
                'notes' => $this->notes,
                'user' => new UserResource($user),
            ]),
            'booking_type'          => $this->booking_type,
            'currency'              => $this->currency ?? $this->tenant?->currency ?? 'EGP',
            'unit_price'            => (float) $this->unit_price,
            'total_price'           => (float) $this->total_price,
            'deposit_amount'        => (float) $this->deposit_amount,
            'paid_amount'           => (float) $this->paid_amount,
            'remaining_amount'      => (float) $this->remaining_amount,
            'commission_amount'     => (float) $this->commission_amount,
            'status'                => $this->status,
            'cancellation_reason'   => $this->cancellation_reason,
            'cancelled_at'          => $this->cancelled_at?->toDateTimeString(),
            'created_at'            => $this->created_at?->toDateTimeString(),
            'pitch'                 => new PitchResource($this->whenLoaded('pitch')),
            'slot'                  => new PitchSlotResource($this->whenLoaded('slot')),
            'tenant'                => new TenantResource($this->whenLoaded('tenant')),
            // Looking up the deadline must not opt the response into extra nested resources.
            ...BookingAttendance::forBooking($this->resource, $request->user()->tenant)->fields(),
        ] + BookingPeriods::summary($this->items, $this->currency ?? $this->tenant?->currency ?? 'EGP');
    }
}
