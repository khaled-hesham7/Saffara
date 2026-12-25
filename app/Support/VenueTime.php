<?php

namespace App\Support;

use App\Models\Tenant;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final class VenueTime
{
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
     * Compare local DATE/TIME fields across venues without relying on server timezone tables.
     * The CASE uses a single instant, with PHP calculating all IANA timezone offsets.
     *
     * @return array{string, list<string>}
     */
    public static function localClockExpression(): array
    {
        $instant = now('UTC');
        $fallback = $instant->copy()->setTimezone(self::timezone())->toDateTimeString();
        $zones = DB::table('tenants')->whereNotNull('timezone')->distinct()->pluck('timezone');
        if ($zones->isEmpty()) {
            return ['?', [$fallback]];
        }

        $expression = 'CASE venue_clock.timezone';
        $bindings = [];
        foreach ($zones as $zone) {
            $expression .= ' WHEN ? THEN ?';
            $bindings[] = $zone;
            $bindings[] = $instant->copy()->setTimezone($zone)->toDateTimeString();
        }
        $bindings[] = $fallback;

        return [$expression.' ELSE ? END', $bindings];
    }
}
