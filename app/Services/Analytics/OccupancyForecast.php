<?php

namespace App\Services\Analytics;

use App\Support\VenueTime;
use Illuminate\Support\Carbon;

/** Cumulative availability of published, not-yet-started slots, not a demand estimate. */
final class OccupancyForecast
{
    private readonly string $today;

    /** @var array<int, array{date_to: string, totals: OccupancyTotals, recurring_minutes: int}> */
    private array $windows = [];

    /** @var array<string, OccupancyTotals> */
    private array $dates = [];

    private ?OccupancySlot $nextSlot = null;

    public function __construct(Carbon $today)
    {
        $this->today = $today->toDateString();
        foreach ([7, 30, VenueTime::BOOKABLE_DAYS] as $days) {
            $this->windows[$days] = [
                'date_to' => $today->copy()->addDays($days - 1)->toDateString(),
                'totals' => new OccupancyTotals(),
                'recurring_minutes' => 0,
            ];
        }
    }

    public function record(OccupancySlot $slot): void
    {
        // The source includes the tail of yesterday's overnight operating day if still upcoming.
        $this->dates[$slot->date] ??= new OccupancyTotals();
        $this->dates[$slot->date]->record($slot);
        // Order by the actual local start, not the clock time on the operating date.
        $next = $this->nextSlot;
        if ($slot->state === 'free' && $slot->startsAtLocal !== null
            && (!$next || [$slot->startsAtLocal, $slot->pitchId] < [$next->startsAtLocal, $next->pitchId])) {
            $this->nextSlot = $slot;
        }

        foreach ($this->windows as $days => $window) {
            if ($slot->date > $window['date_to']) {
                continue;
            }

            $window['totals']->record($slot);
            if ($slot->state === 'booked' && $slot->type === 'recurring') {
                $this->windows[$days]['recurring_minutes'] += $slot->duration;
            }
        }
    }

    public function result(): array
    {
        ksort($this->dates);
        $fullyBooked = [];
        $carryover = null;
        foreach ($this->dates as $date => $totals) {
            if ($date < $this->today) {
                $carryover = $date;
            }
            $day = $totals->toArray();
            // Neither a closure nor a temporary checkout makes the day sold out.
            if ($day['booked_minutes'] > 0 && $day['booked_minutes'] === $day['capacity_minutes']) {
                $fullyBooked[] = $date;
            }
        }

        $windows = [];
        foreach ($this->windows as $days => $window) {
            $windows[] = [
                'days' => $days,
                'date_from' => $this->today,
                'date_to' => $window['date_to'],
                'days_with_slots' => count(array_filter(
                    array_keys($this->dates),
                    fn (string $date) => $date >= $this->today && $date <= $window['date_to']
                )),
                'recurring_minutes' => $window['recurring_minutes'],
                'recurring_hours' => round($window['recurring_minutes'] / 60, 2),
            ] + $window['totals']->toArray();
        }

        return [
            'windows' => $windows,
            'fully_booked_dates' => $fullyBooked,
            'next_available_date' => $this->nextSlot?->date,
            'next_available_slot' => $this->nextSlot ? [
                'pitch_id' => $this->nextSlot->pitchId,
                'operating_date' => $this->nextSlot->date,
                'starts_at_local' => $this->nextSlot->startsAtLocal,
                'duration_minutes' => $this->nextSlot->duration,
            ] : null,
            'carryover_date' => $carryover,
        ];
    }
}
