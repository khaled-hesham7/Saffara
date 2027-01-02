<?php

namespace App\Http\Resources;

use App\Support\VenueTime;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ExpenseResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $timezone = VenueTime::timezone($request->user()->tenant);

        return [
            'id' => $this->id,
            'pitch_id' => $this->pitch_id,
            'paid_from_drawer' => $this->shift_id !== null,
            'shift_id' => $this->shift_id,
            'created_by_user_id' => $this->created_by_user_id,
            'category' => $this->category,
            'amount' => (float) $this->amount,
            'currency' => $this->currency,
            'payment_method' => $this->payment_method,
            'spent_at' => $this->spent_at->setTimezone($timezone)->toIso8601String(),
            'notes' => $this->notes,
            'status' => $this->status,
            'voided_by_user_id' => $this->voided_by_user_id,
            'voided_at' => $this->voided_at?->setTimezone($timezone)->toIso8601String(),
            'void_reason' => $this->void_reason,
        ];
    }
}
