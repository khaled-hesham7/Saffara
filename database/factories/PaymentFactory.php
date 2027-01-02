<?php

namespace Database\Factories;

use App\Models\Booking;
use App\Models\Payment;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/** @extends Factory<Payment> */
class PaymentFactory extends Factory
{
    public function definition(): array
    {
        return [
            'payment_code' => 'PAY-'.Str::ulid(),
            'status' => 'completed',
        ];
    }

    protected function expandAttributes(array $definition): array
    {
        $data = parent::expandAttributes($definition);
        $booking = isset($data['booking_id'])
            ? Booking::findOrFail($data['booking_id'])
            : Booking::factory()->create(array_intersect_key($data, ['tenant_id' => true]));
        $method = $data['payment_method'] ?? ($booking->booking_type === 'manual' ? 'cash' : 'instapay');
        $amount = $data['amount'] ?? ((float) $booking->paid_amount > 0 ? $booking->paid_amount : $booking->total_price);
        $paid = $data['status'] === 'completed';

        return $data + [
            'tenant_id' => $booking->tenant_id,
            'booking_id' => $booking->id,
            'created_by_user_id' => $method === 'cash' ? $booking->tenant->owner_id : null,
            'amount' => $amount,
            'currency' => $booking->currency ?? $booking->tenant->currency,
            'payment_method' => $method,
            'payment_type' => $amount >= $booking->total_price ? 'full' : 'deposit',
            'transaction_id' => $paid && $method !== 'cash' ? 'TXN-'.Str::ulid() : null,
            'paid_at' => $paid ? now() : null,
        ];
    }
}
