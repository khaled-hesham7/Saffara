<?php

namespace App\Http\Controllers\Api\Player;

use App\Http\Controllers\Controller;
use App\Http\Resources\BookingHistoryResource;
use App\Http\Resources\BookingPeriods;
use App\Models\Booking;
use App\Models\PitchSlot;
use App\Services\BookingPaymentService;
use App\Services\BookingSelection;
use App\Services\BookingService;
use App\Services\MockBookingGateway;
use App\Services\OnlinePaymentPolicy;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final class PlayerCheckoutController extends Controller
{
    public function quote(Request $request, PitchSlot $slot, OnlinePaymentPolicy $policy): JsonResponse
    {
        abort_unless($request->user()->status === 'active', 403);
        $data = $request->validate(BookingSelection::rules());
        $selection = BookingSelection::select($slot, $data['slot_ids'] ?? null, online: true, lock: false);
        $tenant = $selection->pitch->tenant;
        $quote = $selection->quote($policy);
        unset($quote['commission_amount']);

        return response()->json(['success' => true, 'data' => $quote + BookingPeriods::summary($selection->items, $tenant->currency) + [
            'payment_methods' => BookingPaymentService::paymentMethods(),
            'slot_id' => $selection->slots->first()->id, 'cancellation_deadline_hours' => $tenant->cancellation_deadline_hours ?? 6,
        ]]);
    }

    public function store(Request $request, PitchSlot $slot, BookingService $bookings): JsonResponse
    {
        abort_unless($request->user()->status === 'active', 403);
        $data = $request->validate(BookingSelection::rules() + [
            'booking_type' => ['sometimes', 'in:online'],
            'is_recurring' => ['sometimes', 'declined'],
            'recurring_schedule_id' => ['prohibited'],
            'deposit_amount' => ['prohibited'],
        ], [
            'is_recurring.declined' => 'الحجز أونلاين لفترات متتالية فقط. للتثبيت الأسبوعي تواصل مع الملعب.',
            'deposit_amount.prohibited' => 'العربون إلزامي ويحدده النظام من سعر الموعد وسياسة الملعب.',
        ]);
        $booking = $bookings->createOnlineBooking($slot, $request->user(), slotIds: $data['slot_ids'] ?? null);

        $details = (new BookingHistoryResource($booking->load('slot')))->resolve($request);

        return response()->json(['success' => true, 'data' => $details + [
            'payment_methods' => BookingPaymentService::paymentMethods(),
        ]], 201);
    }

    public function submit(Request $request, Booking $booking, BookingPaymentService $service): JsonResponse
    {
        $mock = $request->input('payment_method') === MockBookingGateway::METHOD;
        $data = $request->validate([
            'payment_method' => ['required', 'string', Rule::in(BookingPaymentService::paymentMethods())],
            'transaction_id' => $mock ? ['missing'] : ['required', 'string', 'max:100'],
        ] + ($mock ? [
            'amount' => ['missing'], 'deposit_amount' => ['missing'], 'commission_amount' => ['missing'],
            'status' => ['missing'],
        ] : []));
        $payment = $service->submit($booking, $request->user(), $data['payment_method'], $data['transaction_id'] ?? null);

        return response()->json(['success' => true, 'data' => [
            'payment_code' => $payment->payment_code, 'amount' => $payment->amount, 'currency' => $payment->currency,
            'payment_method' => $payment->payment_method, 'is_mock' => $payment->payment_method === MockBookingGateway::METHOD,
            'status' => $payment->status, 'booking' => new BookingHistoryResource($booking->refresh()),
        ]], $payment->wasRecentlyCreated ? 201 : 200);
    }

    public function cancel(Request $request, Booking $booking, BookingPaymentService $service): JsonResponse
    {
        $data = $request->validate(['reason' => ['nullable', 'string', 'max:255'], 'refund_deposit' => ['prohibited']]);
        $booking = $service->cancel($booking, $request->user(), $data['reason'] ?? 'طلب اللاعب الإلغاء');

        return response()->json(['success' => true, 'data' => new BookingHistoryResource($booking->load('payments'))]);
    }
}
