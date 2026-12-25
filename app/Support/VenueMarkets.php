<?php

namespace App\Support;

use DateTimeZone;

final class VenueMarkets
{
    public static function all(): array
    {
        return config('venue_markets');
    }

    public static function timezones(string $country): array
    {
        return DateTimeZone::listIdentifiers(DateTimeZone::PER_COUNTRY, $country);
    }

    public static function precision(string $currency): int
    {
        foreach (self::all() as $market) {
            if ($market['currency'] === $currency) {
                return $market['precision'];
            }
        }

        return 2;
    }

    public static function amountRule(string $currency): string
    {
        return 'decimal:0,'.self::precision($currency);
    }

    /** Preserve the existing JSON string format while showing each currency's precision. */
    public static function format(string|int|float $amount, string $currency): string
    {
        return number_format((float) $amount, self::precision($currency), '.', '');
    }
}
