<?php

namespace App\Services\Analytics;

/** One operating slot, irrespective of the number of payment or cancellation records. */
final readonly class OccupancySlot
{
    public function __construct(
        public string $date,
        public int $pitchId,
        public int $startMinute,
        public int $duration,
        public string $state,
        public ?string $type = null,
        public int $cancelledCount = 0,
        public ?string $startsAtLocal = null,
    ) {}

}
