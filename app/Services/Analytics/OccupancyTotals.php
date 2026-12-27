<?php

namespace App\Services\Analytics;

final class OccupancyTotals
{
    private array $minutes = ['booked' => 0, 'free' => 0, 'held' => 0, 'blocked' => 0];
    private int $bookings = 0;
    private int $cancellations = 0;

    public function record(OccupancySlot $slot): void
    {
        $this->addMinutes($slot->state, $slot->duration);
        $this->bookings += (int) ($slot->state === 'booked');
        $this->cancellations += $slot->cancelledCount;
    }

    public function addMinutes(string $state, int $minutes): void
    {
        $this->minutes[$state] += $minutes;
    }

    public function toArray(): array
    {
        $total = array_sum($this->minutes);
        $capacity = $total - $this->minutes['blocked'];
        $result = [
            'booking_count' => $this->bookings,
            'cancelled_count' => $this->cancellations,
            'occupancy_rate' => $capacity ? round(100 * $this->minutes['booked'] / $capacity, 2) : null,
        ];

        foreach (['total' => $total, 'capacity' => $capacity] + $this->minutes as $key => $minutes) {
            $result[$key.'_minutes'] = $minutes;
            $result[$key.'_hours'] = round($minutes / 60, 2);
        }

        return $result;
    }
}
