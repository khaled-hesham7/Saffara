<?php

namespace App\Http\Controllers\Api\Player;

use App\Http\Controllers\Controller;
use App\Http\Requests\Player\ExplorePitchesRequest;
use App\Http\Resources\Player\ExploreVenueResource;
use App\Http\Resources\Player\PlayerPitchDetailResource;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\QueryFilters\Venue\PitchCourtSizeFilter;
use App\QueryFilters\Venue\PitchIndoorFilter;
use App\QueryFilters\Venue\PitchMaxPriceFilter;
use App\QueryFilters\Venue\PitchSportTypeFilter;
use App\QueryFilters\Venue\PitchSurfaceTypeFilter;
use App\QueryFilters\Venue\VenueAvailabilityFilter;
use App\QueryFilters\Venue\VenueDistanceSort;
use App\QueryFilters\Venue\VenueMaxDistanceFilter;
use App\QueryFilters\Venue\VenueSearchFilter;
use App\Services\PitchSlotService;
use App\Support\VenueTime;
use App\Support\VenueMarkets;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\AllowedSort;
use Spatie\QueryBuilder\QueryBuilder;

class PlayerPitchExploreController extends Controller
{
    protected PitchSlotService $slotService;

    public function __construct(PitchSlotService $slotService)
    {
        $this->slotService = $slotService;
    }

    /**
     * استكشاف وتصفح النوادي والملاعب باستخدام Spatie QueryBuilder
     * GET /api/v1/player/explore
     */
    public function explore(ExplorePitchesRequest $request): JsonResponse
    {
        $searchTime = $request->input('time');
        $timeFrom = $request->input('time_from');
        $timeTo = $request->input('time_to');
        $searchDate = $request->validated('date');
        $filterAvailability = $searchDate !== null || $searchTime !== null || ($timeFrom && $timeTo);
        $country = $request->validated('country_code');
        $currency = $request->validated('currency');
        if ($currency === null && $request->filled('max_price')) {
            $currency = VenueMarkets::all()[$country ?? 'EG']['currency'];
        }
        $sportType = $request->input('sport_type');
        $pitchFilters = [
            'sport_type' => new PitchSportTypeFilter(),
            'court_size' => new PitchCourtSizeFilter(),
            'surface_type' => new PitchSurfaceTypeFilter(),
            'is_indoor' => new PitchIndoorFilter(),
            'max_price' => $filterAvailability ? null : new PitchMaxPriceFilter(),
        ];

        $matchingPitches = function (Builder|Relation $pitches) use ($request, $pitchFilters, $searchDate, $filterAvailability) {
            $query = $pitches instanceof Relation ? $pitches->getQuery() : $pitches;
            $query->where('pitches.status', 'active');

            foreach ($pitchFilters as $key => $filter) {
                $value = $request->input($key);
                if (is_string($value) && in_array($key, ['sport_type', 'court_size', 'surface_type'], true)) {
                    $value = explode(',', $value);
                }
                $filter?->__invoke($query, $value, $key);
            }

            if ($filterAvailability) {
                (new VenueAvailabilityFilter($request))($query, $searchDate, 'date');
            }
        };

        $baseQuery = Tenant::operational()->whereHas('pitches', $matchingPitches);
        if ($country !== null) {
            $baseQuery->where(function (Builder $query) use ($country) {
                $query->where('tenants.country_code', $country);
                if ($country === 'EG') {
                    $query->orWhere(fn (Builder $legacy) => $legacy->whereNull('tenants.country_code')->where('tenants.currency', 'EGP'));
                }
            });
        }
        if ($currency !== null) {
            $baseQuery->where('tenants.currency', $currency);
        }

        // 2. إذا توفرت إحداثيات GPS، نقوم بحساب المسافة بالكيلومتر عبر Haversine
        $lat = $request->input('latitude', $request->input('filter.latitude'));
        $lng = $request->input('longitude', $request->input('filter.longitude'));
        $hasCoords = !blank($lat) && !blank($lng);

        if ($hasCoords) {
            $latFloat = (float) $lat;
            $lngFloat = (float) $lng;

            $haversine = "(6371 * acos(least(1.0, greatest(-1.0, cos(radians(?)) * cos(radians(tenants.latitude)) * cos(radians(tenants.longitude) - radians(?)) + sin(radians(?)) * sin(radians(tenants.latitude))))))";

            $baseQuery->select('tenants.*')
                ->selectRaw("{$haversine} AS distance", [$latFloat, $lngFloat, $latFloat])
                ->whereNotNull('tenants.latitude')
                ->whereNotNull('tenants.longitude');
        } else {
            $baseQuery->select('tenants.*');
        }

        // 3. بناء الفلاتر والترتيب عبر Spatie QueryBuilder
        // Pitch filters were applied together above; allow their names in filter[...] here.
        $queryBuilder = QueryBuilder::for($baseQuery, $request)
            ->allowedFilters(
                AllowedFilter::partial('city'),
                AllowedFilter::custom('search', new VenueSearchFilter($matchingPitches)),
                AllowedFilter::callback('sport_type', fn() => null),
                AllowedFilter::callback('court_size', fn() => null),
                AllowedFilter::callback('surface_type', fn() => null),
                AllowedFilter::callback('is_indoor', fn() => null),
                AllowedFilter::callback('max_price', fn() => null),
                AllowedFilter::callback('country_code', fn() => null),
                AllowedFilter::callback('currency', fn() => null),
                AllowedFilter::callback('date', fn() => null),
                AllowedFilter::callback('time', fn() => null),
                AllowedFilter::callback('time_from', fn() => null),
                AllowedFilter::callback('time_to', fn() => null),
                AllowedFilter::callback('latitude', fn() => null),
                AllowedFilter::callback('longitude', fn() => null),
                AllowedFilter::custom('max_distance', new VenueMaxDistanceFilter()),
            )
            ->allowedSorts(
                AllowedSort::custom('distance', new VenueDistanceSort()),
                AllowedSort::field('name'),
                AllowedSort::field('city'),
                AllowedSort::field('created_at'),
            );

        // ترتيب افتراضي: الأقرب مسافة إذا وُجدت الإحداثيات، أو الأحدث
        if (!$request->filled('sort')) {
            if ($hasCoords) {
                $queryBuilder->orderBy('distance', 'asc');
            } else {
                $queryBuilder->latest('tenants.id');
            }
        }

        $queryBuilder->with([
            'media',
            'pitches' => function ($pitches) use ($matchingPitches) {
                $matchingPitches($pitches);
                $pitches->with('media');
            },
        ]);

        $perPage = (int) ($request->validated('per_page') ?? 15);
        $venues = $queryBuilder->paginate($perPage)->withQueryString();

        return response()->json([
            'success' => true,
            'message' => 'تم جلب النوادي والملاعب المتاحة بنجاح.',
            'meta'    => [
                'applied_filters' => [
                    'has_coordinates' => $hasCoords,
                    'latitude'        => $lat,
                    'longitude'       => $lng,
                    'sport_type'      => $sportType,
                    'city'            => $request->input('city', $request->input('filter.city')),
                    'date'            => $searchDate,
                    'date_mode'       => $filterAvailability && $searchDate === null ? 'venue_today' : null,
                    'country_code'    => $country,
                    'currency'        => $currency,
                    'time'            => $searchTime,
                    'time_from'       => $timeFrom,
                    'time_to'         => $timeTo,
                    'sort'            => $request->input('sort', $hasCoords ? 'distance' : '-created_at'),
                ],
                'pagination' => [
                    'current_page' => $venues->currentPage(),
                    'per_page'     => $venues->perPage(),
                    'total'        => $venues->total(),
                    'last_page'    => $venues->lastPage(),
                ],
            ],
            'data'    => ExploreVenueResource::collection($venues->items()),
        ]);
    }

    /**
     * عرض تفاصيل ملعب كاملة للاعب
     * GET /api/v1/player/pitches/{pitch}
     */
    public function show(Request $request, Pitch $pitch): JsonResponse
    {
        $tenant = $pitch->tenant;

        if ($pitch->status !== 'active' || !$tenant?->isOperational()) {
            return response()->json([
                'success' => false,
                'message' => 'عذراً، هذا الملعب غير متاح حالياً.',
            ], 404);
        }

        if ($request->filled(['latitude', 'longitude']) && $tenant->latitude && $tenant->longitude) {
            $lat = (float) $request->latitude;
            $lng = (float) $request->longitude;
            $pitch->distance = $this->calculateDistance($lat, $lng, (float) $tenant->latitude, (float) $tenant->longitude);
        }

        $pitch->load(['tenant.media', 'media']);

        return response()->json([
            'success' => true,
            'data'    => new PlayerPitchDetailResource($pitch),
        ]);
    }

    /**
     * عرض كل الساعات المتاحة للحجز أونلاين لملعب محدد في تاريخ معين
     * GET /api/v1/player/pitches/{pitch}/available-slots?date=YYYY-MM-DD
     */
    public function availableSlots(Request $request, Pitch $pitch): JsonResponse
    {
        $tenant = $pitch->tenant;

        if ($pitch->status !== 'active' || !$tenant?->isOperational()) {
            return response()->json([
                'success' => false,
                'message' => 'عذراً، هذا الملعب غير متاح حالياً.',
            ], 404);
        }

        $validated = $request->validate(['date' => ['sometimes', 'required', 'date_format:Y-m-d']]);
        $today = VenueTime::now($tenant)->startOfDay();
        $dateString = $validated['date'] ?? $today->toDateString();
        $carbonDate = VenueTime::date($dateString, $tenant);
        $overnightStillAvailable = $carbonDate->isSameDay($today->copy()->subDay()) && $pitch->hasUpcomingSlots($carbonDate);
        if ($carbonDate->lt($today) && !$overnightStillAvailable) {
            return response()->json([
                'success' => false,
                'message' => 'لا يمكن استعراض فترات في أيام سابقة.',
            ], 422);
        }

        if ($carbonDate->gt($today->copy()->addDays(60))) {
            return response()->json([
                'success' => false,
                'message' => 'أقصى فترة مسموح باستعراضها هي 60 يوماً مقدماً.',
            ], 422);
        }

        // توليد الساعات تلقائياً إن لم تكن متولدة لهذا اليوم
        $existingCount = PitchSlot::where('pitch_id', $pitch->id)
            ->where('date', $dateString)
            ->count();

        if ($existingCount === 0) {
            $this->slotService->generateSlotForDateRange($pitch, $dateString, $dateString);
        }

        // جلب الساعات المتاحة للأونلاين فقط (المفتوحة وغير المقفولة وغير المحجوزة)
        $availableSlots = PitchSlot::where('pitch_id', $pitch->id)
            ->where('date', $dateString)
            ->bookableOnline($tenant)
            ->orderBy('start_time')
            ->get()
            ->map(function ($slot) use ($tenant) {
                return [
                    'id'           => $slot->id,
                    'date'         => $slot->date?->toDateString(),
                    'start_time'   => substr($slot->start_time, 0, 5),
                    'end_time'     => substr($slot->end_time, 0, 5),
                    'time_label'   => substr($slot->start_time, 0, 5) . ' - ' . substr($slot->end_time, 0, 5),
                    'online_price' => (float) $slot->online_price,
                    'currency'     => $tenant->currency,
                ];
            });

        return response()->json([
            'success' => true,
            'data'    => [
                'pitch' => [
                    'id'   => $pitch->id,
                    'name' => $pitch->name,
                ],
                'date'            => $dateString,
                'timezone'        => VenueTime::timezone($tenant),
                'currency'        => $tenant->currency,
                'country_code'    => $tenant->countryCode(),
                'available_count' => $availableSlots->count(),
                'slots'           => $availableSlots,
            ],
        ]);
    }

    /**
     * دالة مساعدة لحساب المسافة بين نقطتين بالكيلومتر
     */
    protected function calculateDistance(float $lat1, float $lon1, float $lat2, float $lon2): float
    {
        $theta = $lon1 - $lon2;
        $dist = sin(deg2rad($lat1)) * sin(deg2rad($lat2)) + cos(deg2rad($lat1)) * cos(deg2rad($lat2)) * cos(deg2rad($theta));
        $dist = acos(min(max($dist, -1.0), 1.0));
        $dist = rad2deg($dist);
        return $dist * 60 * 1.1515 * 1.609344;
    }
}
