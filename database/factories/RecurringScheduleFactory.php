<?php

namespace Database\Factories;

use App\Models\Pitch;
use App\Models\RecurringSchedule;
use App\Services\PitchSlotService;
use App\Support\VenueTime;
use Illuminate\Database\Eloquent\Factories\Factory;
use LogicException;

/** @extends Factory<RecurringSchedule> */
class RecurringScheduleFactory extends Factory
{
    private array $taken = [];

    public function definition(): array
    {
        return [
            'booking_type' => 'manual',
            'customer_name' => $this->faker->name(),
            'customer_phone' => $this->faker->numerify('011########'),
            'status' => 'active',
            'end_date' => null,
        ];
    }

    protected function expandAttributes(array $definition): array
    {
        $data = parent::expandAttributes($definition);
        $pitch = isset($data['pitch_id'])
            ? Pitch::findOrFail($data['pitch_id'])
            : Pitch::factory()->create(array_intersect_key($data, ['tenant_id' => true]));

        $days = isset($data['day_of_week']) ? [$data['day_of_week']] : [5, 6, 0, 1, 2, 3, 4];
        $pricing = app(PitchSlotService::class);
        foreach ($days as $day) {
            $grid = $pitch->nominalSlotGrid($day);
            $key = $pitch->id.':'.$day;
            $this->taken[$key] ??= $pitch->recurringSchedules()->where('day_of_week', $day)
                ->where('status', 'active')->pluck('start_time')->flip()->all();
            $free = array_diff_key($grid, $this->taken[$key]);
            $start = $data['start_time'] ?? (isset($free['20:00:00']) ? '20:00:00' : array_key_first($free));
            $end = $data['end_time'] ?? $grid[$start] ?? null;
            if ($start !== null && $end !== null) {
                $this->taken[$key][$start] = true;
                $hours = $pitch->weekdayHours($day);
                $prices = $pricing->slotPrices($pitch, $pricing->pricingRules($pitch, $day), $start, $hours);

                return $data + [
                    'pitch_id' => $pitch->id,
                    'tenant_id' => $pitch->tenant_id,
                    'agreed_price' => $prices['manual_price'],
                    'day_of_week' => $day,
                    'start_time' => $start,
                    'end_time' => $end,
                    'starts_next_day' => Pitch::startsNextDay($hours, $start),
                    'start_date' => VenueTime::now($pitch->tenant)->toDateString(),
                ];
            }
        }

        throw new LogicException("No matching weekly period for pitch {$pitch->id}.");
    }
}
