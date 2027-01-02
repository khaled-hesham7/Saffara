<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Resources\PartnerBookingHistoryResource;
use App\Models\Booking;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Validation\Rule;

class PartnerBookingController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $filters = $request->validate([
            'pitch_id' => ['sometimes', 'required', 'integer', 'min:1'],
            'status' => ['sometimes', 'required', Rule::in(Booking::STATUSES)],
            'booking_type' => ['sometimes', 'required', 'in:manual,online'],
            'date_from' => ['sometimes', 'required', 'date_format:Y-m-d'],
            'date_to' => [
                'sometimes', 'required', 'date_format:Y-m-d',
                Rule::when($request->filled('date_from'), 'after_or_equal:date_from'),
            ],
            'page' => ['sometimes', 'required', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'required', 'integer', 'between:1,50'],
        ]);

        $query = $request->user()->tenant->bookings()
            ->withHistoryDetails()
            ->with(['user:id,name,phone', 'bookingLink:id,tenant_id,expires_at,accepted_at,revoked_at']);

        foreach (['pitch_id', 'status', 'booking_type'] as $filter) {
            if (isset($filters[$filter])) {
                $query->where($filter, $filters[$filter]);
            }
        }

        if (isset($filters['date_from']) || isset($filters['date_to'])) {
            $query->whereHas('slot', function (Builder $slots) use ($filters) {
                $slots->withTrashed()
                    ->when($filters['date_from'] ?? null, fn (Builder $query, $date) => $query->whereDate('date', '>=', $date))
                    ->when($filters['date_to'] ?? null, fn (Builder $query, $date) => $query->whereDate('date', '<=', $date));
            });
        }

        $bookings = $query->latest()->orderByDesc('id')
            ->paginate($filters['per_page'] ?? 15)->withQueryString();

        return PartnerBookingHistoryResource::collection($bookings)->additional(['success' => true]);
    }
}
