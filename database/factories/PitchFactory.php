<?php

namespace Database\Factories;

use App\Models\Pitch;
use App\Models\Tenant;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Pitch> */
class PitchFactory extends Factory
{
    public function definition(): array
    {
        return [
            'tenant_id' => Tenant::factory(),
            'name' => 'ملعب خماسي '.$this->faker->unique()->numerify('######'),
            'sport_type' => 'football',
            'court_size' => '5v5',
            'surface_type' => 'Artificial Grass',
            'is_indoor' => false,
            'opening_time' => '08:00:00',
            'closing_time' => '02:00:00',
            'slot_duration_minutes' => 60,
            'night_start_at' => '16:00:00',
            'manual_day_price' => 150,
            'manual_night_price' => 250,
            'online_day_price' => 140,
            'online_night_price' => 230,
            'amenities' => ['lighting', 'parking', 'shower'],
            'status' => 'active',
        ];
    }

    public function padel(): static
    {
        return $this->state([
            'name' => 'ملعب بادل '.$this->faker->unique()->numerify('######'),
            'sport_type' => 'padel',
            'court_size' => 'Standard',
            'surface_type' => 'Turf',
            'slot_duration_minutes' => 90,
        ]);
    }
}
