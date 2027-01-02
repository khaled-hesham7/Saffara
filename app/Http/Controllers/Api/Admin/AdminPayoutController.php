<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Http\Resources\PayoutResource;
use App\Models\Payout;
use App\Services\WalletService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdminPayoutController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        abort_unless($request->user()->status === 'active', 403);
        $filters = $request->validate([
            'status' => ['sometimes', 'in:pending,paid,rejected'],
            'tenant_id' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'between:1,100'],
        ]);
        $payouts = Payout::with('tenant:id,name')
            ->when($filters['tenant_id'] ?? null, fn ($q, $id) => $q->where('tenant_id', $id))
            ->when($filters['status'] ?? null, fn ($q, $status) => $q->where('status', $status))
            ->latest('id')->paginate($filters['per_page'] ?? 15)->withQueryString();

        return PayoutResource::collection($payouts)->additional(['success' => true])->response();
    }

    public function show(Payout $payout): JsonResponse
    {
        $resource = new PayoutResource($payout->load('tenant:id,name'));

        return response()->json(['success' => true, 'data' => $resource->withDestination()])
            ->header('Cache-Control', 'no-store, private');
    }

    public function confirm(Request $request, Payout $payout, WalletService $wallet): JsonResponse
    {
        $data = $request->validate(['transaction_id' => ['required', 'string', 'max:100']]);
        $payout = $wallet->review($payout, $request->user(), $data['transaction_id'], null);

        return response()->json(['success' => true, 'data' => new PayoutResource($payout)]);
    }

    public function reject(Request $request, Payout $payout, WalletService $wallet): JsonResponse
    {
        $data = $request->validate(['rejection_reason' => ['required', 'string', 'max:500']]);
        $payout = $wallet->review($payout, $request->user(), null, $data['rejection_reason']);

        return response()->json(['success' => true, 'data' => new PayoutResource($payout)]);
    }
}
