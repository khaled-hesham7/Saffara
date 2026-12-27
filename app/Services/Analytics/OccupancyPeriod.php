<?php

namespace App\Services\Analytics;

use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;

final readonly class OccupancyPeriod
{
    public const PERIODS = [
        'today', 'yesterday', 'week', 'last_week', 'month', 'last_month',
        'last_3_months', 'last_6_months', 'year', 'last_12_months', 'custom',
    ];

    public string $period;
    public string $from;
    public string $to;
    public string $previousFrom;
    public string $previousTo;

    public function __construct(Carbon $today, array $filters)
    {
        // Use local date labels, not elapsed hours: DST must not change the number of days.
        $day = CarbonImmutable::parse($today->toDateString(), 'UTC');
        $week = $day->startOfWeek(CarbonInterface::MONDAY);
        $month = $day->startOfMonth();
        $this->period = $filters['period'];

        [$from, $to, $previousFrom, $previousTo] = match ($this->period) {
            'today' => self::adjacent($day, $day),
            'yesterday' => self::adjacent($day->subDay(), $day->subDay()),
            'week' => [$week, $day, $week->subWeek(), $day->subWeek()],
            'last_week' => self::adjacent($week->subWeek(), $week->subDay()),
            'month' => [$month, $day, $month->subMonth(), $day->subMonthNoOverflow()],
            'last_month' => [$month->subMonth(), $month->subDay(), $month->subMonths(2), $month->subMonth()->subDay()],
            'year' => [$day->startOfYear(), $day, $day->startOfYear()->subYear(), $day->subYearNoOverflow()],
            'last_3_months' => self::rolling($day, 3),
            'last_6_months' => self::rolling($day, 6),
            'last_12_months' => self::rolling($day, 12),
            'custom' => self::adjacent(
                CarbonImmutable::parse($filters['date_from'], 'UTC'),
                CarbonImmutable::parse($filters['date_to'], 'UTC'),
            ),
        };

        $this->from = $from->toDateString();
        $this->to = $to->toDateString();
        $this->previousFrom = $previousFrom->toDateString();
        $this->previousTo = $previousTo->toDateString();
    }

    private static function adjacent(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $days = (int) $from->diffInDays($to) + 1;

        return [$from, $to, $from->subDays($days), $from->subDay()];
    }

    private static function rolling(CarbonImmutable $day, int $months): array
    {
        // Anchor both boundaries to today so clamping February never shifts the next boundary.
        $previousEnd = $day->subMonthsNoOverflow($months);

        return [$previousEnd->addDay(), $day, $day->subMonthsNoOverflow(2 * $months)->addDay(), $previousEnd];
    }
}
