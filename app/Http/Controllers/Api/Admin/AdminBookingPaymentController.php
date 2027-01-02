<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Models\Payment;
use App\Services\BookingPaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AdminBookingPaymentController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->status === 'active', 403);
        $filters = $request->validate([
            'status' => ['sometimes', 'in:pending,completed,failed'],
            'tenant_id' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'between:1,100'],
        ]);
        $queue = Payment::where('status', $filters['status'] ?? 'pending')
            ->where('payment_method', '!=', 'cash')
            ->whereHas('booking', fn ($q) => $q->where('booking_type', 'online'))
            ->when($filters['tenant_id'] ?? null, fn ($q, $id) => $q->where('tenant_id', $id))
            ->with(['booking.payments' => fn ($q) => $q->where('status', 'completed')
                ->where('payment_type', '!=', 'refund')->where('payment_method', '!=', 'cash')])
            ->orderBy('id')->paginate($filters['per_page'] ?? 20)->withQueryString()
            ->through(fn (Payment $payment) => $this->details($payment));

        return response()->json(['success' => true] + $queue->toArray());
    }

    public function confirm(Request $request, Payment $payment, BookingPaymentService $service): JsonResponse
    {
        $data = $request->validate(['transaction_id' => ['required', 'string', 'max:100']]);
        $payment = $service->review($payment, $request->user(), $data['transaction_id']);

        return response()->json(['success' => true, 'data' => $this->details($payment)]);
    }

    public function reject(Request $request, Payment $payment, BookingPaymentService $service): JsonResponse
    {
        $data = $request->validate(['rejection_reason' => ['required', 'string', 'max:500']]);
        $payment = $service->review($payment, $request->user(), null, $data['rejection_reason']);

        return response()->json(['success' => true, 'data' => $this->details($payment)]);
    }

    private function details(Payment $payment): array
    {
        return $payment->only(['id', 'payment_code', 'tenant_id', 'booking_id', 'payment_type', 'payment_method',
            'amount', 'currency', 'status', 'transaction_id', 'paid_at', 'created_at', 'booking_move_id']) + [
            'refund_kind' => $payment->refundKind(),
            'booking_status' => $payment->booking->status,
            'booking_code' => $payment->booking->booking_code,
            'player_id' => $payment->booking->user_id,
            'submitted_reference' => $payment->payload['submitted_reference'] ?? null,
            'original_transaction_id' => $payment->payment_type === 'refund'
                ? $payment->booking->payments->where('status', 'completed')->where('payment_type', '!=', 'refund')
                    ->where('payment_method', '!=', 'cash')->first()?->transaction_id : null,
            'reviewed_by' => $payment->payload['reviewed_by'] ?? null,
            'reviewed_at' => $payment->payload['reviewed_at'] ?? null,
            'rejection_reason' => $payment->payload['rejection_reason'] ?? null,
        ];
    }
}
