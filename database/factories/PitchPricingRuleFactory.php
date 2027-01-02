<?php

namespace Database\Factories;

use App\Models\Pitch;
use App\Models\PitchPricingRule;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<PitchPricingRule> */
class PitchPricingRuleFactory extends Factory
{
    public function definition(): array
    {
        return [
            'pitch_id' => Pitch::factory(),
            'name' => 'سعر الفترة المسائية',
            'day_of_week' => null,
            'start_time' => '18:00:00',
            'end_time' => '23:00:00',
            'manual_price_per_hour' => 300,
            'online_price_per_hour' => 280,
            'min_deposit_type' => 'percentage',
            'min_deposit_amount' => 25,
            'status' => 'active',
        ];
    }
}
