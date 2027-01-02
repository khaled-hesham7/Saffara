<?php

namespace App\QueryFilters\Venue;

use Illuminate\Database\Eloquent\Builder;
use Spatie\QueryBuilder\Filters\Filter;

class VenueMaxDistanceFilter implements Filter
{
    private ?string $expression = null;
    private array $bindings = [];

    public function selectDistance(Builder $query, float $lat, float $lng): void
    {
        $connection = $query->getConnection();
        if ($connection->getDriverName() === 'sqlite') {
            // SQLite builds without the optional math extension have no acos/radians.
            $connection->getReadPdo()->sqliteCreateFunction('venue_distance_km', self::kilometres(...), 4);
            $this->expression = 'venue_distance_km(?, ?, tenants.latitude, tenants.longitude)';
            $this->bindings = [$lat, $lng];
        } else {
            $this->expression = '(6371 * acos(least(1.0, greatest(-1.0, cos(radians(?)) * cos(radians(tenants.latitude)) * cos(radians(tenants.longitude) - radians(?)) + sin(radians(?)) * sin(radians(tenants.latitude))))))';
            $this->bindings = [$lat, $lng, $lat];
        }

        $query->selectRaw($this->expression.' AS distance', $this->bindings)
            ->whereNotNull('tenants.latitude')->whereNotNull('tenants.longitude');
    }

    public static function kilometres(float $lat, float $lng, float $toLat, float $toLng): float
    {
        $cosine = cos(deg2rad($lat)) * cos(deg2rad($toLat)) * cos(deg2rad($toLng - $lng))
            + sin(deg2rad($lat)) * sin(deg2rad($toLat));

        return 6371 * acos(min(1.0, max(-1.0, $cosine)));
    }

    public function __invoke(Builder $query, $value, string $property): void
    {
        // The options query projects only identifiers and labels, not the distance alias.
        if ($this->expression !== null && is_numeric($value)) {
            $query->whereRaw($this->expression.' <= CAST(? AS DECIMAL(12, 8))', [...$this->bindings, $value]);
        }
    }
}

