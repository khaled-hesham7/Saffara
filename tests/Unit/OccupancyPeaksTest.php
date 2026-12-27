<?php

namespace Tests\Unit;

use App\Services\Analytics\OccupancyPeaks;
use App\Services\Analytics\OccupancySlot;
use PHPUnit\Framework\TestCase;

class OccupancyPeaksTest extends TestCase
{
    public function test_heatmap_splits_at_hour_boundaries_but_keeps_the_operating_weekday(): void
    {
        $report = new OccupancyPeaks();
        $report->record($this->slot('2026-01-04', 1, 23 * 60 + 45, 90));
        $report->record($this->slot('2026-01-04', 2, 23 * 60 + 30, 30, 'free'));
        $report->record($this->slot('2026-01-04', 2, 0, 60, 'blocked'));

        $rows = $report->heatmap()['rows'];
        $this->assertSame(range(0, 6), array_column($rows, 'day_of_week'));
        foreach ($rows as $row) {
            $this->assertSame(range(0, 23), array_column($row['hours'], 'hour'));
        }
        $sunday = $rows[0]['hours'];
        $this->assertSame(90, array_sum(array_column($sunday, 'booked_minutes')));
        $this->assertSame(15, $sunday[23]['booked_minutes']);
        $this->assertSame(45, $sunday[23]['capacity_minutes']);
        $this->assertEquals(33.33, $sunday[23]['occupancy_rate']);
        $this->assertSame(60, $sunday[0]['booked_minutes']);
        $this->assertEquals(100, $sunday[0]['occupancy_rate']);
        $this->assertSame(15, $sunday[1]['booked_minutes']);
        $this->assertNull($rows[1]['hours'][0]['occupancy_rate']);
        $this->assertSame(0, $report->peakTimes()['busiest_hour']['hour']);
    }

    public function test_weekday_and_hour_use_weighted_rates_while_month_date_and_pitch_use_volume(): void
    {
        $report = new OccupancyPeaks();
        $report->record($this->slot('2026-01-01', 20, 9 * 60, 45));
        $report->record($this->slot('2026-01-01', 20, 11 * 60, 90, 'free'));
        $report->record($this->slot('2026-01-08', 10, 9 * 60, 60));
        $report->record($this->slot('2026-01-08', 20, 9 * 60, 60, 'free'));
        $report->record($this->slot('2026-01-15', 20, 9 * 60, 60, 'blocked'));
        $report->record($this->slot('2026-02-01', 10, 8 * 60, 60));
        $report->record($this->slot('2026-02-01', 10, 11 * 60, 30, 'free'));
        $peaks = $report->peakTimes();

        $this->assertSame(0, $peaks['busiest_weekday']['day_of_week']);
        $this->assertSame(4, $peaks['quietest_weekday']['day_of_week']);
        $this->assertSame(2, $peaks['weekdays'][4]['operating_days']);
        $this->assertEquals(0.88, $peaks['weekdays'][4]['average_booked_hours']);
        $this->assertEquals(41.18, $peaks['weekdays'][4]['occupancy_rate']);
        $this->assertSame(8, $peaks['busiest_hour']['hour']);
        $this->assertSame(11, $peaks['quietest_hour']['hour']);
        $this->assertSame('2026-01', $peaks['busiest_month']['month']);
        $this->assertSame('2026-02', $peaks['quietest_month']['month']);
        $this->assertSame('2026-02-01', $peaks['busiest_date']['date']);
        $this->assertSame(10, $peaks['busiest_pitch']['pitch_id']);
        $this->assertSame(120, $peaks['busiest_pitch']['booked_minutes']);
    }

    public function test_no_capacity_is_unknown_and_free_capacity_is_not_a_peak(): void
    {
        $report = new OccupancyPeaks();
        $report->record($this->slot('2026-01-01', 1, 0, 60, 'blocked'));
        $peaks = $report->peakTimes();
        $this->assertCount(7, $peaks['weekdays']);
        $this->assertNull($peaks['weekdays'][4]['average_booked_hours']);
        unset($peaks['weekdays']);
        foreach ($peaks as $entry) {
            $this->assertNull($entry);
        }

        $report->record($this->slot('2026-02-01', 1, 60, 45, 'free'));
        $peaks = $report->peakTimes();
        $this->assertNull($peaks['busiest_month']);
        $this->assertNull($peaks['busiest_hour']);
        $this->assertSame('2026-02', $peaks['quietest_month']['month']);
        $this->assertSame(1, $peaks['quietest_hour']['hour']);
        $this->assertEquals(0, $peaks['quietest_hour']['occupancy_rate']);
    }

    public function test_exact_ties_are_deterministic_even_when_input_is_reversed(): void
    {
        $report = new OccupancyPeaks();
        $report->record($this->slot('2026-12-01', 13, 21 * 60, 60));
        $report->record($this->slot('2025-12-01', 11, 19 * 60, 60));
        $peaks = $report->peakTimes();
        $this->assertSame('2025-12', $peaks['busiest_month']['month']);
        $this->assertSame('2025-12-01', $peaks['busiest_date']['date']);
        $this->assertSame(19, $peaks['busiest_hour']['hour']);
        $this->assertSame(11, $peaks['busiest_pitch']['pitch_id']);
    }

    private function slot(string $date, int $pitchId, int $start, int $duration, string $state = 'booked'): OccupancySlot
    {
        return new OccupancySlot($date, $pitchId, $start, $duration, $state, $state === 'booked' ? 'manual' : null);
    }
}
