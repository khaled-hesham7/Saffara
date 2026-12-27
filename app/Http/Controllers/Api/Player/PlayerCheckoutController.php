<?php

namespace App\Http\Controllers\Api\Player;

use App\Http\Controllers\Controller;
use App\Http\Resources\BookingHistoryResource;
use App\Models\Booking;
use App\Models\PitchSlot;
use App\Services\BookingPaymentService;
use App\Services\BookingService;
use App\Services\OnlinePaymentPolicy;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PlayerCheckoutController extends Controller
{
    public function quote(Request $request, PitchSlot $slot, OnlinePaymentPolicy $policy): JsonResponse
    {
        abort_unless($request->user()->status === 'active', 403);
        $pitch = $slot->pitch;
        $tenant = $pitch?->tenant;
        abort_unless($tenant?->isOperational() && $pitch->status === 'active'
            && $pitch->slots()->whereKey($slot->id)->bookableOnline($tenant)->exists(), 422, 'Slot unavailable.');
        $quote = $policy->quote($tenant, $slot->online_price);
        unset($quote['commission_amount']);

        return response()->json(['success' => true, 'data' => $quote + [
            'slot_id' => $slot->id, 'cancellation_deadline_hours' => $tenant->cancellation_deadline_hours ?? 6,
        ]]);
    }

    public function store(Request $request, PitchSlot $slot, BookingService $bookings): JsonResponse
    {
        abort_unless($request->user()->status === 'active', 403);
        $request->validate([
            'booking_type' => ['sometimes', 'in:online'],
            'is_recurring' => ['sometimes', 'declined'],
            'recurring_schedule_id' => ['prohibited'],
            'deposit_amount' => ['prohibited'],
        ], [
            'is_recurring.declined' => 'الحجز أونلاين لموعد واحد فقط. للتثبيت الأسبوعي تواصل مع الملعب.',
            'deposit_amount.prohibited' => 'العربون إلزامي ويحدده النظام من سعر الموعد وسياسة الملعب.',
        ]);
        $booking = $bookings->createOnlineBooking($slot, $request->user());

        return response()->json(['success' => true, 'data' => new BookingHistoryResource($booking->load('slot'))], 201);
    }

    public function submit(Request $request, Booking $booking, BookingPaymentService $service): JsonResponse
    {
        $data = $request->validate([
            'payment_method' => ['required', 'in:instapay,bank_transfer,vodafone_cash'],
            'transaction_id' => ['required', 'string', 'max:100'],
        ]);
        $payment = $service->submit($booking, $request->user(), $data['payment_method'], $data['transaction_id']);

        return response()->json(['success' => true, 'data' => [
            'payment_code' => $payment->payment_code, 'amount' => $payment->amount, 'currency' => $payment->currency,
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
