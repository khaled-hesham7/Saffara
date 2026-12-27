<?php

namespace App\Services\Analytics;

use DateTimeImmutable;
use Generator;

final class OccupancyPeaks
{
    private array $weekdayByDate = [];
    private array $weekdays = [];
    private array $hours = [];
    private array $cells = [];
    private array $months = [];
    private array $dates = [];
    private array $pitches = [];

    public function record(OccupancySlot $slot): void
    {
        $date = $slot->date;
        $weekday = $this->weekdayByDate[$date] ??= (int) (new DateTimeImmutable($date.' UTC'))->format('w');
        $month = substr($date, 0, 7);

        ($this->weekdays[$weekday] ??= new OccupancyTotals())->record($slot);
        ($this->months[$month] ??= new OccupancyTotals())->record($slot);
        ($this->dates[$date] ??= new OccupancyTotals())->record($slot);
        ($this->pitches[$slot->pitchId] ??= new OccupancyTotals())->record($slot);

        // Split minutes, not booking counts. Midnight wraps the clock, not the operating date.
        $end = $slot->startMinute + $slot->duration;
        for ($minute = $slot->startMinute; $minute < $end; $minute += $length) {
            $hour = intdiv($minute, 60) % 24;
            $length = min(60 - $minute % 60, $end - $minute);
            ($this->hours[$hour] ??= new OccupancyTotals())->addMinutes($slot->state, $length);
            ($this->cells[$weekday][$hour] ??= new OccupancyTotals())->addMinutes($slot->state, $length);
        }
    }

    public function heatmap(): array
    {
        $rows = [];
        $empty = new OccupancyTotals();
        for ($day = 0; $day < 7; $day++) {
            $hours = [];
            for ($hour = 0; $hour < 24; $hour++) {
                $totals = ($this->cells[$day][$hour] ?? $empty)->toArray();
                $hours[] = [
                    'hour' => $hour,
                    'booked_minutes' => $totals['booked_minutes'],
                    'capacity_minutes' => $totals['capacity_minutes'],
                    'occupancy_rate' => $totals['occupancy_rate'],
                ];
            }
            $rows[] = ['day_of_week' => $day, 'hours' => $hours];
        }

        return ['rows' => $rows];
    }

    public function peakTimes(): array
    {
        $days = array_fill(0, 7, 0);
        foreach ($this->dates as $date => $totals) {
            if ($totals->toArray()['capacity_minutes'] > 0) {
                $days[$this->weekdayByDate[$date]]++;
            }
        }

        $weekdays = [];
        foreach ($days as $day => $count) {
            $metrics = $this->metrics($this->weekdays[$day] ?? new OccupancyTotals());
            $weekdays[] = [
                'day_of_week' => $day,
                'operating_days' => $count,
                'average_booked_hours' => $count ? round($metrics['booked_minutes'] / (60 * $count), 2) : null,
            ] + $metrics;
        }

        [$peakDay, $quietDay] = $this->extremes($weekdays, byRate: true);
        [$peakHour, $quietHour] = $this->extremes($this->groups($this->hours, 'hour'), byRate: true);
        [$peakMonth, $quietMonth] = $this->extremes($this->groups($this->months, 'month'));
        [$peakDate] = $this->extremes($this->groups($this->dates, 'date'));
        [$peakPitch] = $this->extremes($this->groups($this->pitches, 'pitch_id'));

        return [
            'weekdays' => $weekdays,
            'busiest_weekday' => $peakDay,
            'quietest_weekday' => $quietDay,
            'busiest_hour' => $peakHour,
            'quietest_hour' => $quietHour,
            'busiest_month' => $peakMonth,
            'quietest_month' => $quietMonth,
            'busiest_date' => $peakDate,
            'busiest_pitch' => $peakPitch,
        ];
    }

    private function metrics(OccupancyTotals $totals): array
    {
        $data = $totals->toArray();

        return [
            'booked_minutes' => $data['booked_minutes'],
            'booked_hours' => $data['booked_hours'],
            'capacity_minutes' => $data['capacity_minutes'],
            'capacity_hours' => $data['capacity_hours'],
            'occupancy_rate' => $data['occupancy_rate'],
        ];
    }

    private function groups(array $buckets, string $key): Generator
    {
        ksort($buckets);
        foreach ($buckets as $value => $totals) {
            yield [$key => $value] + $this->metrics($totals);
        }
    }

    /** Compare unrounded rates. Input order (earliest date, lowest ID, etc.) breaks exact ties. */
    private function extremes(iterable $rows, bool $byRate = false): array
    {
        $peak = $quiet = $high = $low = null;
        foreach ($rows as $row) {
            if ($row['capacity_minutes'] === 0) {
                continue;
            }

            $booked = $row['booked_minutes'];
            $rate = $booked / $row['capacity_minutes'];
            $score = $byRate ? [$rate, $booked] : [$booked, $rate];
            if ($booked > 0 && ($peak === null || $score > $high)) {
                $peak = $row;
                $high = $score;
            }
            if ($quiet === null || $score < $low) {
                $quiet = $row;
                $low = $score;
            }
        }

        return [$peak, $quiet];
    }
}
