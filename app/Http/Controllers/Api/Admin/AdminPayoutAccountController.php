<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Controller;
use App\Http\Resources\PayoutAccountResource;
use App\Models\PayoutAccount;
use App\Services\PayoutAccountService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AdminPayoutAccountController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'status' => ['sometimes', 'in:pending,approved,rejected'],
            'tenant_id' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'between:1,100'],
        ]);
        $page = PayoutAccount::current()->with('tenant:id,name')
            ->where('status', $filters['status'] ?? 'pending')
            ->when($filters['tenant_id'] ?? null, fn ($q, $id) => $q->where('tenant_id', $id))
            ->oldest('id')->paginate($filters['per_page'] ?? 20)->withQueryString();

        return PayoutAccountResource::collection($page)->additional(['success' => true])->response();
    }

    public function show(PayoutAccount $payoutAccount): JsonResponse
    {
        $resource = new PayoutAccountResource($payoutAccount->load('tenant:id,name'));

        return response()->json(['success' => true, 'data' => $resource->withDetails()])
            ->header('Cache-Control', 'no-store, private');
    }

    public function approve(Request $request, PayoutAccount $payoutAccount, PayoutAccountService $accounts): JsonResponse
    {
        $account = $accounts->review($payoutAccount, $request->user());

        return response()->json(['success' => true, 'data' => new PayoutAccountResource($account)]);
    }

    public function reject(Request $request, PayoutAccount $payoutAccount, PayoutAccountService $accounts): JsonResponse
    {
        $data = $request->validate(['rejection_reason' => ['required', 'string', 'max:500']]);
        $account = $accounts->review($payoutAccount, $request->user(), $data['rejection_reason']);

        return response()->json(['success' => true, 'data' => new PayoutAccountResource($account)]);
    }
}
