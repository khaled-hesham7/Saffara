<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Booking;
use App\Services\Documents\Receipt;
use App\Services\Documents\ReceiptPdf;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

final class ReceiptController extends Controller
{
    public function partnerBooking(Request $request, string $booking): Response
    {
        return $this->respond($request, Booking::where('tenant_id', $request->user()->tenant_id)->whereKey($booking), partner: true);
    }

    public function partnerPayment(Request $request, string $payment): Response
    {
        $actor = $request->user();
        $scope = Booking::where('tenant_id', $actor->tenant_id);
        $collector = $actor->hasRole('tenant_owner') || $actor->can('bookings.view') ? null : $actor->id;

        return $this->respond($request, $scope, $payment, $collector, partner: true);
    }

    public function playerBooking(Request $request, string $booking): Response
    {
        return $this->respond($request, $this->playerBookings($request)->whereKey($booking));
    }

    public function playerPayment(Request $request, string $payment): Response
    {
        return $this->respond($request, $this->playerBookings($request), $payment);
    }

    private function playerBookings(Request $request): Builder
    {
        abort_unless($request->user()->status === 'active', 403);

        return Booking::visibleToPlayer($request->user());
    }

    private function respond(Request $request, Builder $scope, ?string $payment = null, ?int $collector = null, bool $partner = false): Response
    {
        $format = $request->validate(['format' => ['sometimes', 'required', 'in:json,pdf']])['format'] ?? 'json';

        $receipt = DB::transaction(function () use ($scope, $payment, $collector, $partner) {
            if ($payment !== null) {
                $scope->whereHas('payments', fn (Builder $query) => $query->whereKey($payment)
                    ->whereColumn('payments.tenant_id', 'bookings.tenant_id')
                    ->when($collector, fn (Builder $query) => $query->where('payment_method', 'cash')
                        ->where('created_by_user_id', $collector)));
            }
            $booking = $scope->withHistoryDetails()->firstOrFail();
            abort_unless($booking->pitch?->tenant_id === $booking->tenant_id, 404);

            return Receipt::build($booking, $payment, $partner, $partner && $collector === null);
        });

        $response = $format === 'pdf'
            ? app(ReceiptPdf::class)->download($receipt)
            : response()->json(['success' => true, 'data' => $receipt]);
        $response->headers->set('Cache-Control', 'private, no-store');

        return $response;
    }
}
