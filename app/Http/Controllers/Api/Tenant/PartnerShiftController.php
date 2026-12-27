<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Resources\ShiftResource;
use App\Models\Shift;
use App\Services\ShiftService;
use App\Support\VenueMarkets;
use App\Support\VenueTime;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class PartnerShiftController extends Controller
{
    public function __construct(private ShiftService $shifts)
    {
    }

    public function index(Request $request): AnonymousResourceCollection
    {
        $user = $request->user();
        $filters = $request->validate([
            'status' => ['sometimes', 'in:open,closed,confirmed'],
            'staff_id' => ['sometimes', 'integer', 'min:1'],
            'date_from' => ['sometimes', 'date_format:Y-m-d'],
            'date_to' => ['sometimes', 'date_format:Y-m-d', ...($request->filled('date_from') ? ['after_or_equal:date_from'] : [])],
            'per_page' => ['sometimes', 'integer', 'between:1,100'],
        ]);

        $query = $this->shifts->visibleTo($user)->with('staff:id,name');
        foreach (['staff_id', 'status'] as $key) {
            if (isset($filters[$key])) {
                $query->where($key, $filters[$key]);
            }
        }
        if (isset($filters['date_from'])) {
            $query->where('opened_at', '>=', VenueTime::date($filters['date_from'], $user->tenant)->utc());
        }
        if (isset($filters['date_to'])) {
            $query->where('opened_at', '<', VenueTime::date($filters['date_to'], $user->tenant)->addDay()->startOfDay()->utc());
        }

        $shifts = $this->shifts->withCashTotals($query)->latest('id')->paginate($filters['per_page'] ?? 15)->withQueryString();

        return ShiftResource::collection($shifts)->additional(['success' => true]);
    }

    public function store(Request $request): JsonResponse
    {
        $data = $request->validate(['staff_id' => ['sometimes', 'integer', 'min:1']]);
        $user = $request->user();
        $staffId = (int) ($data['staff_id'] ?? $user->id);
        $shift = $this->shifts->open($user, $staffId);

        return response()->json(['success' => true, 'data' => new ShiftResource($shift)], 201);
    }

    public function show(Request $request, Shift $shift): JsonResponse
    {
        $shift = $this->shifts->withCashTotals($this->shifts->visibleTo($request->user()))->findOrFail($shift->id);

        return response()->json(['success' => true, 'data' => new ShiftResource($shift)]);
    }

    public function close(Request $request, Shift $shift): JsonResponse
    {
        $closed = $this->shifts->close($shift, $request->user(), $this->handoff($request, $shift, 'declared_cash'));

        return response()->json(['success' => true, 'data' => new ShiftResource($closed)]);
    }

    public function confirm(Request $request, Shift $shift): JsonResponse
    {
        $confirmed = $this->shifts->confirm($shift, $request->user(), $this->handoff($request, $shift, 'received_cash'));

        return response()->json(['success' => true, 'data' => new ShiftResource($confirmed)]);
    }

    private function handoff(Request $request, Shift $shift, string $amount): array
    {
        abort_unless((int) $shift->tenant_id === (int) $request->user()->tenant_id, 404);

        return $request->validate([
            $amount => ['required', 'numeric', 'between:-99999999999.999,99999999999.999', VenueMarkets::amountRule($shift->currency)],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);
    }
}
