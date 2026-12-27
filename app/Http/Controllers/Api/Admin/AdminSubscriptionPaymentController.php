<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Http\Resources\SubscriptionPaymentResource;
use App\Models\SubscriptionPayment;
use App\Services\SubscriptionPaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdminSubscriptionPaymentController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $data = $request->validate(['status' => ['sometimes', 'in:pending,completed,failed,refunded']]);
        $payments = SubscriptionPayment::with('tenant.media')
            ->where('status', $data['status'] ?? 'pending')
            ->latest('id')->paginate(15)->withQueryString();

        return SubscriptionPaymentResource::collection($payments)->additional(['success' => true])->response();
    }

    public function approve(Request $request, SubscriptionPayment $payment, SubscriptionPaymentService $payments): JsonResponse
    {
        $payment = $payments->review($payment, $request->user());

        return response()->json(['success' => true, 'data' => new SubscriptionPaymentResource($payment)]);
    }

    public function reject(Request $request, SubscriptionPayment $payment, SubscriptionPaymentService $payments): JsonResponse
    {
        $data = $request->validate(['rejection_reason' => ['required', 'string', 'max:1000']]);
        $payment = $payments->review($payment, $request->user(), $data['rejection_reason']);

        return response()->json(['success' => true, 'data' => new SubscriptionPaymentResource($payment)]);
    }
}
