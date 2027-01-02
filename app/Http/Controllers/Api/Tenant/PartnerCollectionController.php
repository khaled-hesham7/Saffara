<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Models\Booking;
use App\Models\Payment;
use App\Models\RecurringSchedule;
use App\Services\BookingAttendance;
use App\Services\BookingCollectionService;
use App\Support\ActionActor;
use App\Support\VenueMarkets;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PartnerCollectionController extends Controller
{
    public function __construct(private BookingCollectionService $service)
    {
    }

    public function collect(Request $request, Booking $booking): JsonResponse
    {
        return $this->record($request, $booking);
    }

    public function recurring(Request $request, RecurringSchedule $recurringSchedule): JsonResponse
    {
        return $this->record($request, $recurringSchedule);
    }

    private function record(Request $request, Booking|RecurringSchedule $target): JsonResponse
    {
        $amount = ['required', 'numeric', 'gt:0', 'max:99999999.999', VenueMarkets::amountRule($request->user()->tenant->currency)];
        $data = $request->validate([
            'idempotency_key' => ['required', 'string', 'alpha_dash:ascii', 'max:80'],
            'payment_method' => ['sometimes', 'in:cash'],
            'notes' => ['nullable', 'string', 'max:255'],
        ] + ($target instanceof Booking ? ['amount' => $amount] : [
            'items' => ['required', 'array', 'list', 'min:1', 'max:10'],
            'items.*' => ['array:date,amount'],
            'items.*.date' => ['required', 'date_format:Y-m-d', 'distinct'],
            'items.*.amount' => $amount,
        ]));

        [$payments, $created] = $this->service->collect(
            $request->user(), $target, $data['items'] ?? [['amount' => $data['amount']]],
            $data['idempotency_key'], $data['notes'] ?? null
        );
        $payments->load([
            'booking' => fn ($query) => $query->withTrashed()->withRefundFlag()->withAttendanceTimes(),
            'booking.slot' => fn ($query) => $query->withTrashed(),
        ]);

        return response()->json([
            'success' => true, 'replayed' => !$created,
            'data' => $payments->map(fn (Payment $p) => [
                'id' => $p->id, 'payment_code' => $p->payment_code, 'booking_id' => $p->booking_id,
                'shift_id' => $p->shift_id, 'date' => $p->booking->slot?->date?->toDateString(),
                'recorded_by_actor' => ActionActor::forPartner($p->recorded_by_actor),
                ...BookingAttendance::forBooking($p->booking, $request->user()->tenant)->fields(),
                'currency' => $p->currency, 'amount' => VenueMarkets::format($p->amount, $p->currency),
                'paid_amount' => VenueMarkets::format($p->booking->paid_amount, $p->currency),
                'remaining_amount' => VenueMarkets::format($p->booking->remaining_amount, $p->currency),
                'paid_at' => $p->paid_at->toIso8601String(),
            ]),
        ], $created ? 201 : 200);
    }
}
