<?php

namespace App\Http\Resources;

use App\Models\User;
use App\Support\VenueMarkets;
use App\Support\VenueTime;
use Illuminate\Http\Resources\Json\JsonResource;

class TenantResource extends JsonResource
{
    private ?User $viewer = null;

    /** The login response is built before the client can authenticate with the new token. */
    public function forViewer(User $user): self
    {
        $this->viewer = $user;

        return $this;
    }

    public function toArray($request): array
    {
        $timezone = VenueTime::timezone($this->resource);
        $viewer = $this->viewer ?? $request->user();
        $showBilling = !$viewer?->hasRole('tenant_staff') || $viewer->hasRole(['tenant_owner', 'super_admin'])
            || $viewer->canAny(['subscription.view', 'subscription.pay']);

        return [
            'id'                          => $this->id,
            'name'                        => $this->name,
            'slug'                        => $this->slug,
            'company_name'                => $this->company_name,
            'logo'                        => $this->getFirstMediaUrl('logo') ?: null,
            'phone'                       => $this->phone,
            'city'                        => $this->city,
            'country_code'                 => $this->resource->countryCode(),
            'timezone'                     => $timezone,
            'currency'                     => $this->currency,
            'address'                     => $this->address,
            'description'                 => $this->description,
            'latitude'                    => $this->latitude,
            'longitude'                   => $this->longitude,
            'status'                      => $this->status,
            'rejection_reason'            => $this->when($this->status === 'rejected', $this->rejection_reason),
            $this->mergeWhen($showBilling, fn () => [
                'subscription_price' => VenueMarkets::format($this->subscription_price, $this->currency),
                'subscription_billing_period' => $this->subscription_billing_period,
                'subscription_period_days' => $this->subscription_period_days,
                'subscription_starts_at' => $this->subscription_starts_at?->toDateTimeString(),
                'subscription_expires_at' => $this->subscription_expires_at?->toDateTimeString(),
                'subscription_starts_at_local' => $this->subscription_starts_at?->copy()->setTimezone($timezone)->toIso8601String(),
                'subscription_expires_at_local' => $this->subscription_expires_at?->copy()->setTimezone($timezone)->toIso8601String(),
                'commission_type' => $this->commission_type,
                'commission_rate' => VenueMarkets::format($this->commission_rate, $this->commission_type === 'fixed' ? $this->currency : 'EGP'),
                'preferred_plan' => $this->preferred_plan,
            ]),
            'owner'                       => new UserResource($this->whenLoaded('owner')),
            'created_at'                  => $this->created_at?->toDateTimeString(),
        ];
    }
}
