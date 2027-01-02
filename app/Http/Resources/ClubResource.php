<?php

namespace App\Http\Resources;

use App\Support\VenueTime;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** Shared public profile; never include the owner's account, billing or private business details. */
final class ClubResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'slug' => $this->slug,
            'phone' => $this->phone,
            'city' => $this->city,
            'address' => $this->address,
            'description' => $this->description,
            'country_code' => $this->resource->countryCode(),
            'currency' => $this->currency,
            'timezone' => VenueTime::timezone($this->resource),
            'latitude' => $this->latitude,
            'longitude' => $this->longitude,
            'amenities' => $this->amenities ?? [],
            'logo_url' => $this->getFirstMediaUrl('logo') ?: null,
            'images' => $this->getMedia('images')->map(fn ($image) => [
                'id' => $image->id, 'url' => $image->getUrl(),
            ])->values(),
        ];
    }
}
