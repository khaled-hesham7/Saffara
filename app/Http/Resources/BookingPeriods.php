<?php

namespace App\Http\Resources;

use App\Support\VenueMarkets;
use App\Support\VenueTime;

/** Shared by live quotes and immutable booking snapshots. */
final class BookingPeriods
{
    public static function summary(iterable $items, string $currency): array
    {
        $slots = [];
        foreach ($items as $item) {
            $slots[] = [
                'id' => (int) $item['pitch_slot_id'],
                'date' => $item['slot_date'],
                'start_time' => substr($item['slot_start'], 0, 5),
                'end_time' => substr($item['slot_end'], 0, 5),
                'duration_minutes' => VenueTime::minutesBetween($item['slot_start'], $item['slot_end']),
                'price' => VenueMarkets::format($item['price'], $currency),
            ];
        }

        return [
            'slot_ids' => array_column($slots, 'id'),
            'period_count' => count($slots),
            'duration_minutes' => array_sum(array_column($slots, 'duration_minutes')),
            'slots' => $slots,
        ];
    }
}
