<?php

namespace Database\Factories;

use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\User;
use App\Services\PitchSlotService;
use App\Support\VenueTime;
use Illuminate\Database\Eloquent\Factories\Factory;
use Illuminate\Support\Carbon;
use LogicException;

/** @extends Factory<PitchSlot> */
class PitchSlotFactory extends Factory
{
    /** Laravel makes the whole batch before inserting any of it. */
    private array $taken = [];

    public function definition(): array
    {
        return [
            'pitch_id' => Pitch::factory(),
            'status' => 'available',
            'is_recurring' => false,
        ];
    }

    protected function expandAttributes(array $definition): array
    {
        $data = parent::expandAttributes($definition);
        foreach (['start_time', 'end_time'] as $key) {
            if (isset($data[$key]) && strlen($data[$key]) === 5) {
                $data[$key] .= ':00';
            }
        }
        $pitch = Pitch::with('tenant')->findOrFail($data['pitch_id']);
        [$day, $start, $end] = $this->period($pitch, $data);
        $hours = $pitch->hoursForDate($day);
        $slots = app(PitchSlotService::class);
        $prices = $slots->slotPrices($pitch, $slots->pricingRules($pitch, $day->dayOfWeek), $start, $hours);

        return $data + [
            'date' => $day->toDateString(),
            'start_time' => $start,
            'end_time' => $end,
            'day_opening_time' => $hours['closed'] ? null : substr($hours['opening_time'], 0, 5).':00',
            'day_closing_time' => $hours['closed'] ? null : substr($hours['closing_time'], 0, 5).':00',
        ] + $prices;
    }

    /** Use the real booking grid, including overnight hours, exceptions and clock changes.
     * Explicit historical fixtures can describe a slot that is no longer on that grid.
     */
    private function period(Pitch $pitch, array $data): array
    {
        $today = VenueTime::now($pitch->tenant);
        $day = isset($data['date']) ? Carbon::parse($data['date'], $today->timezone) : $today->copy();
        $last = isset($data['date']) ? $day->copy() : VenueTime::lastBookableDate($pitch->tenant);
        $start = isset($data['start_time']) ? substr($data['start_time'], 0, 5).':00' : null;
        if (isset($data['date'], $data['start_time'], $data['end_time'])) {
            return [$day, $start, $data['end_time']];
        }

        for ($day->startOfDay(); $day->lte($last); $day->addDay()->startOfDay()) {
            $date = $day->toDateString();
            $key = $pitch->id.':'.$date;
            $this->taken[$key] ??= $pitch->slots()->withTrashed()->where('date', $date)
                ->pluck('start_time')->flip()->all();
            foreach ($pitch->slotGrid($day) as $from => $to) {
                if (isset($this->taken[$key][$from]) || ($start !== null && $from !== $start)
                    || (!isset($data['date']) && $pitch->slotStartsAt($day, $from)->lte($today))) {
                    continue;
                }
                $this->taken[$key][$from] = true;

                return [$day, $from, $to];
            }
        }

        throw new LogicException("No free grid period for pitch {$pitch->id} in the requested window.");
    }

    public function locked(): static
    {
        return $this->state(fn () => [
            'status' => 'available',
            'locked_by_user_id' => User::factory()->player(),
            'locked_until' => now()->addMinutes(5),
        ]);
    }

    public function booked(): static
    {
        return $this->state([
            'status' => 'booked',
            'status_before_booking' => 'available',
            'locked_by_user_id' => null,
            'locked_until' => null,
        ]);
    }
}
