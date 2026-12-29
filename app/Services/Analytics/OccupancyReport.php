<?php

namespace App\Services\Analytics;

use App\Models\Tenant;
use App\Support\VenueTime;
use Illuminate\Support\Carbon;

final class OccupancyReport
{
    private Carbon $now;

    public function __construct(private Tenant $tenant, private array $filters)
    {
        $this->now = VenueTime::now($tenant);
    }

    public function run(string $metric): array
    {
        $today = $this->now->copy()->startOfDay();
        $pitchId = isset($this->filters['pitch_id']) ? (int) $this->filters['pitch_id'] : null;
        $source = new OccupancySource($this->tenant, $this->now, $pitchId, $metric === 'forecast');
        $meta = [
            'pitch_id' => $pitchId,
            'timezone' => VenueTime::timezone($this->tenant),
            'as_of_local' => $this->now->toIso8601String(),
        ];

        if ($metric === 'forecast') {
            $forecast = new OccupancyForecast($today);
            $from = $today->copy()->subDay()->toDateString();
            $to = $today->copy()->addDays(VenueTime::BOOKABLE_DAYS - 1)->toDateString();
            foreach ($source->slots($from, $to, forecast: true) as $slot) {
                $forecast->record($slot);
            }

            return $meta + $forecast->result();
        }

        $period = new OccupancyPeriod($today, $this->filters);
        $slots = $source->slots($period->from, $period->to);

        return $meta + [
            'period' => $period->period,
            'date_from' => $period->from,
            'date_to' => $period->to,
        ] + match ($metric) {
            'summary' => $this->summary($slots, $source, $period),
            'peak-times', 'heatmap' => $this->peaks($slots, $source, $metric),
            'trends' => $this->trends($slots, $this->filters['group_by']),
            'booking-types' => $this->bookingTypes($slots, $source),
            'pitches' => $this->pitches($slots, $source),
        };
    }

    private function summary(iterable $slots, OccupancySource $source, OccupancyPeriod $period): array
    {
        // Compare a partial day with the same local time, not a complete previous day.
        $cutoff = $period->to === $this->now->toDateString()
            ? $this->now->copy()->setDateFrom(Carbon::parse($period->previousTo, 'UTC'))
            : null;
        $current = $this->totals($slots);
        $prior = $this->totals($source->slots($period->previousFrom, $period->previousTo, cutoff: $cutoff));
        $change = [];
        foreach (['capacity_minutes', 'booked_minutes', 'free_minutes', 'booking_count', 'cancelled_count'] as $field) {
            $change[$field.'_percent'] = $prior[$field] && $current['total_minutes']
                ? round(100 * ($current[$field] - $prior[$field]) / $prior[$field], 2)
                : null;
        }
        // Compare exact ratios, not hours or percentages already rounded for display.
        $change['average_booked_hours_percent'] = $prior['booked_minutes'] && $current['operating_days']
            ? round(100 * (($current['booked_minutes'] / $current['operating_days'])
                / ($prior['booked_minutes'] / $prior['operating_days']) - 1), 2) : null;
        $change['occupancy_points'] = $current['capacity_minutes'] && $prior['capacity_minutes']
            ? round(100 * ($current['booked_minutes'] / $current['capacity_minutes']
                - $prior['booked_minutes'] / $prior['capacity_minutes']), 2) : null;

        return $current + [
            'previous' => [
                'date_from' => $period->previousFrom,
                'date_to' => $period->previousTo,
                'cutoff_local' => $cutoff?->toIso8601String(),
            ] + $prior,
            'change' => $change,
        ];
    }

    private function totals(iterable $slots): array
    {
        $totals = new OccupancyTotals();
        $days = [];
        foreach ($slots as $slot) {
            $totals->record($slot);
            if ($slot->duration && $slot->state !== 'blocked') {
                $days[$slot->date] = true;
            }
        }

        $data = $totals->toArray();
        return $data + [
            'operating_days' => count($days),
            'average_booked_hours' => $days ? round($data['booked_minutes'] / (60 * count($days)), 2) : null,
        ];
    }

    private function peaks(iterable $slots, OccupancySource $source, string $metric): array
    {
        $peaks = new OccupancyPeaks();
        foreach ($slots as $slot) {
            $peaks->record($slot);
        }
        if ($metric === 'heatmap') {
            return $peaks->heatmap();
        }

        $result = $peaks->peakTimes();
        if ($result['busiest_pitch']) {
            $result['busiest_pitch']['name'] = $source->pitches[$result['busiest_pitch']['pitch_id']]->name;
        }

        return $result;
    }

    private function trends(iterable $slots, string $group): array
    {
        $length = ['day' => 10, 'month' => 7, 'year' => 4][$group];
        $buckets = [];
        foreach ($slots as $slot) {
            $key = substr($slot->date, 0, $length);
            ($buckets[$key] ??= new OccupancyTotals())->record($slot);
        }

        ksort($buckets);
        $items = [];
        foreach ($buckets as $key => $totals) {
            $items[] = ['date' => (string) $key] + $totals->toArray();
        }

        return ['group_by' => $group, 'items' => $items];
    }

    private function pitches(iterable $slots, OccupancySource $source): array
    {
        $buckets = [];
        foreach ($slots as $slot) {
            ($buckets[$slot->pitchId] ??= new OccupancyTotals())->record($slot);
        }

        $items = [];
        foreach ($source->pitches as $pitch) {
            if ($pitch->trashed() && !isset($buckets[$pitch->id]) && empty($this->filters['pitch_id'])) {
                continue;
            }
            $items[] = [
                'pitch_id' => $pitch->id,
                'name' => $pitch->name,
                'archived' => $pitch->trashed(),
            ] + ($buckets[$pitch->id] ?? new OccupancyTotals())->toArray();
        }

        return ['items' => $items];
    }

    private function bookingTypes(iterable $slots, OccupancySource $source): array
    {
        $minutes = $counts = ['manual' => 0, 'online' => 0, 'recurring' => 0];
        foreach ($slots as $slot) {
            if ($slot->type !== null) {
                $minutes[$slot->type] = ($minutes[$slot->type] ?? 0) + $slot->duration;
                $counts[$slot->type] = ($counts[$slot->type] ?? 0) + (int) $slot->startsBooking();
            }
        }

        $total = array_sum($minutes);
        $types = [];
        foreach ($minutes as $key => $duration) {
            $types[$key] = [
                'booking_count' => $counts[$key],
                'booked_minutes' => $duration,
                'booked_hours' => round($duration / 60, 2),
                'share_percent' => $total ? round($duration * 100 / $total, 2) : null,
            ];
        }

        return [
            'booking_count' => array_sum($counts),
            'booked_minutes' => $total,
            'booked_hours' => round($total / 60, 2),
            'types' => $types,
            'current_weekly' => $this->weeklyCommitments($source),
        ];
    }

    /** Active weekly agreements are a snapshot, not an extrapolation of historical occurrences. */
    private function weeklyCommitments(OccupancySource $source): array
    {
        $today = $this->now->toDateString();
        $ids = $source->pitches->filter(fn ($pitch) => !$pitch->trashed() && $pitch->status === 'active')->keys();
        $schedules = $this->tenant->recurringSchedules()
            ->whereIntegerInRaw('pitch_id', $ids)->where('status', 'active')->where('booking_type', 'manual')
            ->where('start_date', '<=', $today)
            ->where(fn ($q) => $q->whereNull('end_date')->orWhere('end_date', '>=', $today))
            ->select(['customer_phone', 'start_time', 'end_time'])->toBase()->cursor();

        $count = $minutes = 0;
        $customers = [];
        foreach ($schedules as $schedule) {
            $count++;
            $minutes += VenueTime::minutesBetween($schedule->start_time, $schedule->end_time);
            $phone = preg_replace('/\D+/', '', (string) $schedule->customer_phone);
            if ($phone !== '') {
                $customers[$phone] = true;
            }
        }

        return [
            'as_of' => $today, 'customer_count' => count($customers), 'schedule_count' => $count,
            'weekly_minutes' => $minutes, 'weekly_hours' => round($minutes / 60, 2),
        ];
    }
}
