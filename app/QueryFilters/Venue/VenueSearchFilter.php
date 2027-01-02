<?php

namespace App\QueryFilters\Venue;

use Closure;
use Illuminate\Database\Eloquent\Builder;
use Spatie\QueryBuilder\Filters\Filter;

class VenueSearchFilter implements Filter
{
    public function __construct(private Closure $matchingPitches, private bool $joinedPitches = false)
    {
    }

    public function __invoke(Builder $query, $value, string $property): void
    {
        if (blank($value)) {
            return;
        }

        $value = implode(',', (array) $value);
        $query->where(function (Builder $q) use ($value) {
            $q->where('tenants.name', 'like', "%{$value}%")
              ->orWhere('tenants.address', 'like', "%{$value}%")
              ->orWhere('tenants.city', 'like', "%{$value}%");
            if ($this->joinedPitches) {
                $q->orWhere('pitches.name', 'like', "%{$value}%");
            } else {
                $q->orWhereHas('pitches', function (Builder $pitchQ) use ($value) {
                    ($this->matchingPitches)($pitchQ);
                    $pitchQ->where('name', 'like', "%{$value}%");
                });
            }
        });
    }
}

