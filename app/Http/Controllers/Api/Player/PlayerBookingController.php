<?php

namespace App\Http\Controllers\Api\Player;

use App\Http\Controllers\Controller;
use App\Http\Resources\BookingHistoryResource;
use App\Models\Booking;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class PlayerBookingController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $filters = $request->validate([
            'page' => ['sometimes', 'required', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'required', 'integer', 'between:1,50'],
        ]);

        $bookings = $this->bookingsFor($request)->latest()->orderByDesc('id')
            ->paginate($filters['per_page'] ?? 15)->withQueryString();

        return BookingHistoryResource::collection($bookings)->additional(['success' => true]);
    }

    public function show(Request $request, string $booking): BookingHistoryResource
    {
        $record = $this->bookingsFor($request)->findOrFail($booking);

        return (new BookingHistoryResource($record))->additional(['success' => true]);
    }

    private function bookingsFor(Request $request): Builder
    {
        abort_unless($request->user()->status === 'active', 403);

        return Booking::where('user_id', $request->user()->id)->withHistoryDetails()
            ->with(['payments' => fn ($query) => $query->orderBy('id')]);
    }
}
