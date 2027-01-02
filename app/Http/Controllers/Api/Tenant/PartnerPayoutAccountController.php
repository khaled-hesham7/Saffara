<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Requests\Partner\PayoutAccountRequest;
use App\Http\Resources\PayoutAccountResource;
use App\Models\PayoutAccount;
use App\Services\PayoutAccountService;
use App\Services\WalletService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PartnerPayoutAccountController extends Controller
{
    public function __construct(private PayoutAccountService $accounts) {}

    public function index(Request $request): JsonResponse
    {
        $actor = $request->user();
        $tenant = $actor->tenant;
        $manager = $actor->hasRole('tenant_owner') || $actor->can(PayoutAccountService::MANAGE);
        WalletService::authorizeAccess($actor, $tenant, $manager ? PayoutAccountService::MANAGE : 'wallet.request_payout');
        $filters = $request->validate([
            'status' => ['sometimes', 'in:pending,approved,rejected'],
            'per_page' => ['sometimes', 'integer', 'between:1,100'],
        ]);
        $page = PayoutAccount::current()->where('tenant_id', $tenant->id)
            ->when(!$manager, fn ($query) => $query->where('status', 'approved')->where('currency', $tenant->currency))
            ->when($filters['status'] ?? null, fn ($query, $status) => $query->where('status', $status))
            ->latest('id')->paginate($filters['per_page'] ?? 20)->withQueryString();

        return PayoutAccountResource::collection($page)->additional(['success' => true])->response();
    }

    public function show(Request $request, PayoutAccount $payoutAccount): JsonResponse
    {
        $actor = $request->user();
        WalletService::authorizeAccess($actor, $actor->tenant, PayoutAccountService::MANAGE);
        abort_unless($payoutAccount->tenant_id === $actor->tenant_id && !$payoutAccount->archived_at, 404);

        return response()->json(['success' => true, 'data' => (new PayoutAccountResource($payoutAccount))->withDetails()])
            ->header('Cache-Control', 'no-store, private');
    }

    public function store(PayoutAccountRequest $request): JsonResponse
    {
        $account = $this->accounts->submit($request->user(), $request->validated());

        return response()->json(['success' => true, 'data' => new PayoutAccountResource($account)], 201);
    }

    public function update(PayoutAccountRequest $request, PayoutAccount $payoutAccount): JsonResponse
    {
        $replacement = $this->accounts->submit($request->user(), $request->validated(), $payoutAccount);

        return response()->json(['success' => true, 'data' => new PayoutAccountResource($replacement)]);
    }

    public function destroy(Request $request, PayoutAccount $payoutAccount): JsonResponse
    {
        $account = $this->accounts->archive($request->user(), $payoutAccount);

        return response()->json(['success' => true, 'data' => new PayoutAccountResource($account)]);
    }
}
