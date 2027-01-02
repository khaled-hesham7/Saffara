<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Models\PartnerActivity;
use App\Support\VenueTime;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PartnerActivityController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        $tenant = $request->user()->tenant;
        $filters = $request->validate([
            'actor_id' => ['sometimes', 'integer', 'min:1'],
            'shift_id' => ['sometimes', 'integer', 'min:1'],
            'action' => ['sometimes', 'string', 'max:80'],
            'date_from' => ['sometimes', 'date_format:Y-m-d'],
            'date_to' => ['sometimes', 'date_format:Y-m-d', ...($request->filled('date_from') ? ['after_or_equal:date_from'] : [])],
            'per_page' => ['sometimes', 'integer', 'between:1,100'],
        ]);
        $query = PartnerActivity::where('tenant_id', $tenant->id);
        foreach (['actor_id', 'shift_id', 'action'] as $key) {
            if (isset($filters[$key])) {
                $query->where($key, $filters[$key]);
            }
        }
        if (isset($filters['date_from'])) {
            $query->where('created_at', '>=', VenueTime::date($filters['date_from'], $tenant)->utc());
        }
        if (isset($filters['date_to'])) {
            $query->where('created_at', '<', VenueTime::date($filters['date_to'], $tenant)->addDay()->startOfDay()->utc());
        }
        $timezone = VenueTime::timezone($tenant);
        $page = $query->latest('id')->paginate($filters['per_page'] ?? 20)->withQueryString()
            ->through(fn (PartnerActivity $event) => [
                'id' => $event->id,
                'actor' => ['id' => $event->actor_id, 'name' => $event->actor_name,
                    'role' => $event->actor_role, 'shift_id' => $event->shift_id],
                'action' => $event->action,
                'targets' => $event->targets,
                'created_at' => $event->created_at->setTimezone($timezone)->toIso8601String(),
            ]);

        return response()->json([
            'success' => true, 'data' => $page->items(),
            'meta' => [
                'current_page' => $page->currentPage(), 'last_page' => $page->lastPage(),
                'total' => $page->total(), 'per_page' => $page->perPage(), 'timezone' => $timezone,
            ],
        ]);
    }
}
