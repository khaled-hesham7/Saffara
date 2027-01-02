<?php

namespace App\Http\Resources;

use App\Models\Booking;
use App\Services\BookingAttendance;
use App\Support\VenueTime;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

final class CustomerVisitResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        if ($this->resource instanceof Booking) {
            // The player-safe projection omits free-text notes, staff records and transfer payloads.
            return (new BookingHistoryResource($this->resource))->toArray($request) + [
                'unbilled_recurring' => false, 'recurring_schedule_id' => $this->recurring_schedule_id,
            ];
        }

        $tenant = $request->user()->tenant;
        $pitch = $this->pitch->setRelation('tenant', $tenant);
        $periods = BookingPeriods::summary([[
            'pitch_slot_id' => $this->id, 'slot_date' => $this->date->toDateString(),
            'slot_start' => $this->start_time, 'slot_end' => $this->end_time, 'price' => $this->manual_price,
        ]], $tenant->currency);

        return [
            'id' => null, 'booking_code' => null, 'booking_type' => 'manual', 'status' => 'booked',
            'unbilled_recurring' => true, 'recurring_schedule_id' => $this->recurring_schedule_id,
            'pitch' => ['id' => $pitch->id, 'name' => $pitch->name],
            'slot' => $periods['slots'][0] + ['timezone' => VenueTime::timezone($tenant)],
            'currency' => $tenant->currency, 'total_price' => (float) $this->manual_price,
            'paid_amount' => 0, 'remaining_amount' => (float) $this->manual_price, 'payments' => [],
            ...BookingAttendance::forWeekly($this->resource, $pitch)->fields(),
        ] + $periods;
    }
}
