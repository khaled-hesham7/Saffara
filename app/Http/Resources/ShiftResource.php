<?php

namespace App\Http\Resources;

use App\Services\ShiftService;
use App\Support\VenueMarkets;
use App\Support\VenueTime;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ShiftResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $timezone = VenueTime::timezone($request->user()->tenant);

        return [
            'id' => $this->id,
            'staff_id' => $this->staff_id,
            'staff_name' => $this->staff?->name,
            'status' => $this->status,
            'currency' => $this->currency,
            'opened_at' => $this->opened_at->setTimezone($timezone)->toIso8601String(),
            'open_minutes' => $this->status === 'open' ? (int) $this->opened_at->diffInMinutes(now()) : null,
            'close_type' => $this->close_type,
            'opening_cash' => (float) $this->opening_cash,
            'closed_at' => $this->closed_at?->setTimezone($timezone)->toIso8601String(),
            'confirmed_at' => $this->confirmed_at?->setTimezone($timezone)->toIso8601String(),
            'opened_by_user_id' => $this->opened_by_user_id,
            'closed_by_user_id' => $this->closed_by_user_id,
            'confirmed_by_user_id' => $this->confirmed_by_user_id,
            'declared_cash' => $this->declared_cash === null ? null : (float) $this->declared_cash,
            'declared_variance' => $this->declared_cash === null ? null
                : round($this->declared_cash - $this->expected_cash, VenueMarkets::precision($this->currency)),
            'received_cash' => $this->received_cash === null ? null : (float) $this->received_cash,
            'variance' => $this->variance === null ? null : (float) $this->variance,
            'closing_notes' => $this->closing_notes,
            'confirmation_notes' => $this->confirmation_notes,
        ] + ShiftService::totals($this->resource);
    }
}
