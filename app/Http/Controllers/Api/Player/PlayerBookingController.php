<?php

namespace App\Http\Controllers\Api\Player;

use App\Http\Controllers\Controller;
use App\Http\Resources\BookingHistoryResource;
use App\Models\Booking;
use App\Services\BookingLinkService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class PlayerBookingController extends Controller
{
    public function acceptLink(Request $request, BookingLinkService $service): JsonResponse
    {
        abort_if($request->query->has('token'), 422, 'أرسل الدعوة في جسم الطلب فقط.');
        $data = $request->validate([
            'token' => ['required', 'string', 'size:48', 'alpha_num:ascii'],
            'phone' => ['missing'], 'customer_phone' => ['missing'], 'player_id' => ['missing'],
            'user_id' => ['missing'], 'booking_ids' => ['missing'], 'tenant_id' => ['missing'],
        ]);
        $link = $service->accept($request->user(), $data['token']);

        return response()->json(['success' => true, 'data' => [
            'status' => $link->status(), 'booking_ids' => $link->booking_ids,
        ]])->header('Cache-Control', 'private, no-store');
    }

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

        return Booking::visibleToPlayer($request->user())->withHistoryDetails()
            ->with(['payments' => fn ($query) => $query
                ->join('bookings as visit', 'visit.id', '=', 'payments.booking_id')
                ->join('tenants as venue', 'venue.id', '=', 'visit.tenant_id')
                ->whereColumn('visit.tenant_id', 'payments.tenant_id')
                ->whereRaw('payments.currency = COALESCE(visit.currency, venue.currency)')
                ->select('payments.*')->orderBy('payments.id')]);
    }
}
