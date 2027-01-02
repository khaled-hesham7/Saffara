<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Resources\BookingResource;
use App\Models\Booking;
use App\Services\BookingMoveService;
use App\Services\BookingSelection;
use App\Support\VenueMarkets;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PartnerBookingMoveController extends Controller
{
    public function __invoke(Request $request, Booking $booking, BookingMoveService $service): JsonResponse
    {
        $currency = $request->user()->tenant->currency;
        $money = ['sometimes', 'required', 'numeric', 'min:0', 'max:99999999.999', VenueMarkets::amountRule($currency)];
        $data = $request->validate([
            'slot_ids' => ['required', 'array', 'list', 'min:1', 'max:1440'],
            'reason' => ['nullable', 'string', 'max:255'],
            'expected_total' => $money,
            'refund_excess' => $money,
        ] + BookingSelection::rules());

        [$updated, $summary] = $service->move($request->user(), $booking, $data);
        $viewer = $request->user();
        $details = (new BookingResource($updated))->withCustomerDetails(
            $viewer->hasRole('tenant_owner') || $viewer->can('bookings.view')
        );

        return response()->json([
            'success' => true,
            'message' => 'تم نقل الحجز بنفس رقم الحجز وسجل الدفع.',
            'data' => $summary + ['booking' => $details],
        ]);
    }
}
