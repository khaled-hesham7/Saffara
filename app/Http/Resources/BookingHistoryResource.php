<?php

namespace App\Http\Resources;

use App\Models\BookingLink;
use App\Services\BookingAttendance;
use App\Support\VenueTime;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class BookingHistoryResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $tenant = $this->tenant;
        $pitch = $this->pitch;
        $slot = $this->slot;
        $currency = $this->currency ?? $tenant?->currency ?? 'EGP';
        $periods = BookingPeriods::summary($this->items, $currency);

        return [
            'id' => $this->id,
            'booking_code' => $this->booking_code,
            'booking_type' => $this->booking_type,
            'player_link' => $this->when(
                $this->booking_type === 'manual' && $this->resource->relationLoaded('bookingLink')
                && ($request->user()->hasRole('tenant_owner') || $request->user()->can(BookingLink::PERMISSION)),
                fn () => $this->bookingLink?->tenant_id === $this->tenant_id ? $this->bookingLink->summary() : null
            ),
            'status' => $this->status,
            ...BookingAttendance::forBooking($this->resource, $tenant)->fields(),
            'venue' => ['id' => $this->tenant_id, 'name' => $tenant?->name, 'city' => $tenant?->city],
            'pitch' => ['id' => $this->pitch_id, 'name' => $pitch?->name],
            'slot' => [
                'id' => $this->pitch_slot_id,
                'date' => $periods['slots'][0]['date'] ?? null,
                'start_time' => $periods['slots'][0]['start_time'] ?? null,
                'end_time' => $periods['slots'][$periods['period_count'] - 1]['end_time'] ?? null,
                'timezone' => VenueTime::timezone($tenant),
            ],
            'currency' => $currency,
            'unit_price' => (float) $this->unit_price,
            'total_price' => (float) $this->total_price,
            'deposit_amount' => (float) $this->deposit_amount,
            'paid_amount' => (float) $this->paid_amount,
            'remaining_amount' => (float) $this->remaining_amount,
            'locked_until' => $this->when($this->status === 'pending_payment',
                fn () => $slot?->locked_until?->toIso8601String()),
            'payments' => $this->whenLoaded('payments', fn () => $this->payments->map(fn ($payment) => [
                'id' => $payment->id,
                'booking_move_id' => $payment->booking_move_id, 'refund_kind' => $payment->refundKind(),
                'payment_code' => $payment->payment_code, 'payment_type' => $payment->payment_type,
                'payment_method' => $payment->payment_method, 'amount' => $payment->amount,
                'currency' => $payment->currency, 'status' => $payment->status,
                'paid_at' => $payment->paid_at?->toIso8601String(),
            ])),
            'cancelled_at' => $this->cancelled_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
        ] + $periods;
    }
}
