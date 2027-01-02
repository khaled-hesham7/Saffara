<?php

namespace App\Http\Resources;

use App\Services\BookingAttendance;
use App\Support\ActionActor;
use App\Support\VenueMarkets;
use App\Support\VenueTime;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class PitchSlotResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $tenant = $this->pitch?->tenant;
        $currency = $tenant?->currency ?? 'EGP';
        $viewer = $request->user();
        $owner = $viewer?->hasRole('tenant_owner');
        $hasBooking = $this->relationLoaded('booking') && $this->booking && $this->status === 'booked';

        return [
            'id'           => $this->id,
            'pitch_id'     => $this->pitch_id,
            'date'         => $this->date?->toDateString(),
            'start_time'   => substr($this->start_time, 0, 5), // عرض HH:mm مثلاً 18:00
            'end_time'     => substr($this->end_time, 0, 5),   // عرض HH:mm مثلاً 19:00
            'time_label'   => substr($this->start_time, 0, 5) . ' - ' . substr($this->end_time, 0, 5),
            'duration_minutes' => VenueTime::minutesBetween($this->start_time, $this->end_time),
            'currency'     => $currency,
            'timezone'     => VenueTime::timezone($tenant),
            'manual_price' => VenueMarkets::format($this->manual_price, $currency),
            'online_price' => VenueMarkets::format($this->online_price, $currency),
            'status'       => $this->status, // available, booked, locked, blocked
            'is_locked'    => (bool) $this->isLocked(),
            'is_recurring' => (bool) $this->is_recurring,
            'recurring'    => $this->when($this->is_recurring && ($owner || $viewer?->can('recurring.view')), function () use ($tenant, $hasBooking) {
                return [
                    'schedule_id'   => $this->recurring_schedule_id,
                    $this->mergeWhen($this->relationLoaded('booking') && $this->status === 'booked',
                        fn () => ($hasBooking ? BookingAttendance::forBooking($this->booking, $tenant)
                            : BookingAttendance::forWeekly($this->resource, $this->pitch))->fields()),
                    'created_by_actor' => ActionActor::forPartner($this->recurringSchedule?->created_by_actor),
                    'customer_name' => $this->recurring_customer_name ?? $this->recurringSchedule?->customer_name,
                    'customer_phone'=> $this->recurring_customer_phone ?? $this->recurringSchedule?->customer_phone,
                    'agreed_price'  => $this->recurringSchedule?->agreed_price ? (float) $this->recurringSchedule->agreed_price : null,
                ];
            }),
            'booking'      => $this->when($hasBooking && ($owner || $viewer?->can('bookings.view')), function () use ($currency, $tenant) {
                $bookingCurrency = $this->booking->currency ?? $currency;

                return [
                    'id'             => $this->booking->id,
                    ...BookingAttendance::forBooking($this->booking, $tenant)->fields(),
                    'booking_code'   => $this->booking->booking_code,
                    'created_by_actor' => ActionActor::forPartner($this->booking->created_by_actor),
                    'period_count'   => $this->booking->period_count,
                    'first_slot_id'  => $this->booking->pitch_slot_id,
                    'customer_name'  => $this->booking->customer_name ?? $this->booking->user?->name,
                    'customer_phone' => $this->booking->customer_phone ?? $this->booking->user?->phone,
                    'booking_type'   => $this->booking->booking_type,
                    'currency'         => $bookingCurrency,
                    'total_price'      => VenueMarkets::format($this->booking->total_price, $bookingCurrency),
                    'paid_amount'      => VenueMarkets::format($this->booking->paid_amount, $bookingCurrency),
                    'remaining_amount' => VenueMarkets::format($this->booking->remaining_amount, $bookingCurrency),
                    'status'           => $this->booking->status,
                ];
            }),
        ];
    }
}
