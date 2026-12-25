<?php

namespace App\QueryFilters\Venue;

use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Spatie\QueryBuilder\Filters\Filter;

class VenueAvailabilityFilter implements Filter
{
    public function __construct(private Request $request)
    {
    }

    public function __invoke(Builder $query, $value, string $property): void
    {
        $date = $value;
        $time = $this->request->input('time');
        $timeFrom = $this->request->input('time_from');
        $timeTo = $this->request->input('time_to');

        $formattedTime = $time ? Carbon::parse($time)->format('H:i:s') : null;
        $formattedFrom = $timeFrom ? Carbon::parse($timeFrom)->format('H:i:s') : null;
        $formattedTo = $timeTo ? Carbon::parse($timeTo)->format('H:i:s') : null;

        $maxPrice = $this->request->input('max_price');
        $query->whereHas('slots', function (Builder $slotQ) use ($date, $formattedTime, $formattedFrom, $formattedTo, $maxPrice) {
            $slotQ->bookableOnline(todayOnly: $date === null);
            if ($date !== null) {
                $slotQ->where('date', $date);
            }
            if ($maxPrice !== null) {
                $slotQ->where('online_price', '<=', (float) $maxPrice);
            }

            if ($formattedTime) {
                $slotQ->where('start_time', $formattedTime);
            } elseif ($formattedFrom && $formattedTo) {
                $slotQ->where('start_time', '>=', $formattedFrom)
                      ->where('start_time', '<=', $formattedTo);
            }
        });
    }
}

