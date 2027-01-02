<?php

namespace Database\Factories;

use App\Models\Booking;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\User;
use App\Services\OnlinePaymentPolicy;
use Brick\Math\BigDecimal;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Str;

/** @extends Factory<Booking> */
class BookingFactory extends Factory
{
    public function definition(): array
    {
        return [
            'booking_type' => 'online',
            'booking_code' => fn (array $data) => ($data['booking_type'] === 'online' ? 'MLB-' : 'MNL-').Str::ulid(),
            'user_id' => fn (array $data) => $data['booking_type'] === 'online' ? User::factory()->player() : null,
            'period_count' => 1,
            'status' => 'confirmed',
        ];
    }

    protected function expandAttributes(array $definition): array
    {
        // Resolve for(...) and explicit IDs first. Never create a different club for each link.
        $data = parent::expandAttributes($definition);
        $slot = isset($data['pitch_slot_id'])
            ? PitchSlot::withTrashed()->findOrFail($data['pitch_slot_id'])
            : $this->makeSlot($data);
        $pitch = $slot->pitch;
        $tenant = $pitch->tenant;
        $online = $data['booking_type'] === 'online';
        $unit = $data['unit_price'] ?? ($online ? $slot->online_price : $slot->manual_price);
        $total = $data['total_price'] ?? $unit;
        $paid = $data['paid_amount'] ?? ($data['status'] === 'pending_payment' ? 0 : $total);
        $quote = $online ? app(OnlinePaymentPolicy::class)->quote($tenant, $total) : [];

        return $data + [
            'pitch_slot_id' => $slot->id,
            'pitch_id' => $pitch->id,
            'tenant_id' => $tenant->id,
            'currency' => $tenant->currency,
            'customer_name' => $online ? null : $this->faker->name(),
            'customer_phone' => $online ? null : $this->faker->numerify('011########'),
            'unit_price' => $unit,
            'total_price' => $total,
            'deposit_amount' => $quote['deposit_amount'] ?? $paid,
            'paid_amount' => $paid,
            'remaining_amount' => (string) BigDecimal::of($total)->minus($paid),
            'commission_amount' => $quote['commission_amount'] ?? 0,
            'settles_at' => $data['period_count'] === 1 ? $slot->endsAt($pitch)->utc() : null,
            'cancelled_at' => $data['status'] === 'cancelled' ? now() : null,
        ];
    }

    private function makeSlot(array $data): PitchSlot
    {
        $pitchId = $data['pitch_id'] ?? Pitch::factory()->create(array_intersect_key($data, ['tenant_id' => true]))->id;
        $factory = PitchSlot::factory()->state(['pitch_id' => $pitchId]);

        return match ($data['status']) {
            'cancelled' => $factory->create(),
            'pending_payment' => $factory->locked()->create(['locked_by_user_id' => $data['user_id']]),
            default => $factory->booked()->create(),
        };
    }

    public function manual(): static
    {
        return $this->state(['booking_type' => 'manual', 'user_id' => null, 'paid_amount' => 0]);
    }
}
