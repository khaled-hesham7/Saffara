<?php

namespace App\Support;

use App\Models\Tenant;
use DateTimeImmutable;
use DateTimeZone;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final class VenueTime
{
    public const BOOKABLE_DAYS = 60;

    public static function minute(string $time): int
    {
        return (int) substr($time, 0, 2) * 60 + (int) substr($time, 3, 2);
    }

    /** Wall-clock minutes in one operating day. Equal times mean a full 24 hours. */
    public static function minutesBetween(string $start, string $end): int
    {
        $minutes = self::minute($end) - self::minute($start);

        return $minutes > 0 ? $minutes : $minutes + 1440;
    }

    /** The venue's current operating date counts as day one. */
    public static function lastBookableDate(?Tenant $tenant = null): Carbon
    {
        return self::now($tenant)->addDays(self::BOOKABLE_DAYS - 1)->startOfDay();
    }

    public static function timezone(?Tenant $tenant = null): string
    {
        return $tenant?->timezone ?? config('app.venue_timezone');
    }

    public static function now(?Tenant $tenant = null): Carbon
    {
        return now(self::timezone($tenant));
    }

    public static function date(string $value, ?Tenant $tenant = null): Carbon
    {
        return Carbon::parse($value, self::timezone($tenant))->startOfDay();
    }

    /**
     * Return excluded intervals in local clock coordinates (not UTC instants).
     * Both the generated grid and availability queries use the same boundaries.
     *
     * @return list<array{int, int}>
     */
    public static function clockGaps(string $timezone, int $from, int $until): array
    {
        $zone = new DateTimeZone($timezone);
        $changes = $zone->getTransitions($from, $until) ?: [];
        $previous = null;
        $gaps = [];
        foreach ($changes as $change) {
            $offset = $change['offset'];
            if ($previous !== null && $previous !== $offset) {
                $before = $change['ts'] + $previous;
                $after = $change['ts'] + $offset;
                if ($after > $before) {
                    // Spring: starts in the missing hour normalize to an already sold time.
                    $gaps[] = [$before, $after];
                } else {
                    // Autumn: a TIME column can represent the repeated hour only once.
                    // Use PHP's chosen occurrence, just like slotStartsAt. Exclude the
                    // period crossing the offset jump (its elapsed time would be longer).
                    $chosen = new DateTimeImmutable(gmdate('Y-m-d H:i:s', $after), $zone);
                    $jump = $chosen->getOffset() === $offset ? $after : $before;
                    $gaps[] = [$jump - 1, $jump];
                }
            }
            $previous = $offset;
        }

        return $gaps;
    }

    /** Compare TIME labels against the same occurrence PHP assigns to a repeated hour. */
    public static function comparisonClock(Carbon $instant, string $timezone): string
    {
        $local = $instant->copy()->setTimezone($timezone)->toDateTimeString();
        $resolved = new DateTimeImmutable($local, new DateTimeZone($timezone));
        $difference = $resolved->getTimestamp() - $instant->getTimestamp();
        if ($difference === 0) {
            return $local;
        }

        // One pass through the repeated hour has no representable slot starts.
        // Compare to the last second before (or the end of) all its labels.
        $zone = $resolved->getTimezone();
        $time = $instant->getTimestamp();
        $changes = $zone->getTransitions($time - 86400, $time + 86400);
        $jump = $changes[1]['ts'];
        $offset = $difference > 0 ? $changes[1]['offset'] : $changes[0]['offset'];

        return gmdate('Y-m-d H:i:s', $jump + $offset - 1);
    }

    /**
     * Compare local DATE/TIME fields across venues without relying on server timezone tables.
     * The CASE uses a single instant, with PHP calculating all IANA timezone offsets.
     *
     * @return array{string, list<string>, list<string>}
     */
    public static function localClockExpression(): array
    {
        $instant = now('UTC');
        $fallback = self::comparisonClock($instant, self::timezone());
        $zones = DB::table('tenants')->whereNotNull('timezone')->distinct()->pluck('timezone');
        if ($zones->isEmpty()) {
            return ['?', [$fallback], [self::timezone()]];
        }

        $expression = 'CASE venue_clock.timezone';
        $bindings = [];
        foreach ($zones as $zone) {
            $expression .= ' WHEN ? THEN ?';
            $bindings[] = $zone;
            $bindings[] = self::comparisonClock($instant, $zone);
        }
        $bindings[] = $fallback;

        return [$expression.' ELSE ? END', $bindings, $zones->push(self::timezone())->unique()->values()->all()];
    }
}
