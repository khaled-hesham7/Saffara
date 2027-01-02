<?php

namespace App\Http\Resources;

use App\Support\VenueMarkets;
use App\Support\VenueTime;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PitchResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $tenant = $this->tenant;
        $currency = $tenant?->currency ?? 'EGP';

        return [
            'id'                 => $this->id,
            'tenant_id'          => $this->tenant_id,
            'name'               => $this->name,
            'description'        => $this->description,
            'sport_type'         => $this->sport_type,
            'court_size'         => $this->court_size,
            'surface_type'       => $this->surface_type,
            'is_indoor'          => (bool) $this->is_indoor,
            'currency'            => $currency,
            'country_code'        => $tenant?->countryCode(),
            'timezone'            => VenueTime::timezone($tenant),
            'manual_day_price'    => VenueMarkets::format($this->manual_day_price, $currency),
            'manual_night_price'  => VenueMarkets::format($this->manual_night_price, $currency),
            'online_day_price'    => VenueMarkets::format($this->online_day_price, $currency),
            'online_night_price'  => VenueMarkets::format($this->online_night_price, $currency),
            'night_start_at'        => $this->night_start_at,
            'opening_time'          => $this->opening_time,
            'closing_time'          => $this->closing_time,
            ...$this->resource->calendarSettings(),
            'slot_duration_minutes' => (int) ($this->slot_duration_minutes ?? 60),
            'schedule'              => $this->resource->scheduleSummary(),
            'amenities'             => $this->amenities ?? [],
            'status'             => $this->status,
            'images'             => $this->getMedia('images')->map(fn ($media) => [
                'id'       => $media->id,
                'name'     => $media->file_name,
                'url'      => $media->getUrl(),
                'size'     => $media->size,
                'mime'     => $media->mime_type,
            ]),
            'videos'             => $this->getMedia('videos')->map(fn ($media) => [
                'id'       => $media->id,
                'name'     => $media->file_name,
                'url'      => $media->getUrl(),
                'size'     => $media->size,
                'mime'     => $media->mime_type,
            ]),
            'created_at'         => $this->created_at?->toDateTimeString(),
            'updated_at'         => $this->updated_at?->toDateTimeString(),
        ];
    }
}
