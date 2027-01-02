<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Resources\PayoutResource;
use App\Models\Tenant;
use App\Services\OnlinePaymentPolicy;
use App\Services\WalletService;
use App\Support\VenueMarkets;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PartnerWalletController extends Controller
{
    private function venue(Request $request, string $permission): Tenant
    {
        $actor = $request->user();
        $tenant = $actor->tenant;
        abort_unless($tenant, 403);
        WalletService::authorizeAccess($actor, $tenant, $permission);

        return $tenant;
    }

    public function show(Request $request, WalletService $wallet): JsonResponse
    {
        return response()->json(['success' => true, 'data' => $wallet->balance($this->venue($request, 'wallet.view'))]);
    }

    public function payouts(Request $request): JsonResponse
    {
        $venue = $this->venue($request, 'wallet.view');
        $filters = $request->validate([
            'status' => ['sometimes', 'in:pending,paid,rejected'],
            'per_page' => ['sometimes', 'integer', 'between:1,100'],
        ]);
        $payouts = $venue->payouts()
            ->when($filters['status'] ?? null, fn ($q, $status) => $q->where('status', $status))
            ->latest('id')->paginate($filters['per_page'] ?? 15)->withQueryString();

        return PayoutResource::collection($payouts)->additional(['success' => true])->response();
    }

    public function store(Request $request, WalletService $wallet): JsonResponse
    {
        $venue = $this->venue($request, 'wallet.request_payout');
        $data = $request->validate([
            'payout_account_id' => ['required', 'integer', 'min:1'],
            'payout_account_snapshot' => ['missing'],
            'amount' => ['required', 'numeric', 'gt:0', 'max:99999999999.999', VenueMarkets::amountRule($venue->currency ?? 'EGP')],
            'idempotency_key' => ['required', 'string', 'max:100'],
        ]);
        $payout = $wallet->requestPayout($request->user(), $data['amount'], $data['idempotency_key'], $data['payout_account_id']);

        return response()->json([
            'success' => true, 'replayed' => !$payout->wasRecentlyCreated, 'data' => new PayoutResource($payout),
        ], $payout->wasRecentlyCreated ? 201 : 200);
    }

    public function policy(Request $request, OnlinePaymentPolicy $policy): JsonResponse
    {
        return response()->json(['success' => true, 'data' => $policy->settings($this->venue($request, 'payment_policy.view'))]);
    }

    public function updatePolicy(Request $request, OnlinePaymentPolicy $policy): JsonResponse
    {
        $venue = $this->venue($request, 'payment_policy.update');
        $percentage = $request->input('mode') === 'percentage';
        $limits = $policy->minimums($venue);
        $minimum = $percentage ? $limits['minimum_percentage'] : $limits['minimum_fixed'];
        $unit = $percentage ? '%' : ' '.$venue->currency;
        $data = $request->validate([
            'mode' => ['required', 'in:fixed,percentage,full'],
            'value' => ['prohibited_if:mode,full', 'required_unless:mode,full', 'nullable', 'numeric', 'min:'.$minimum,
                $percentage ? 'max:100' : 'max:99999999.999',
                $percentage ? 'decimal:0,2' : VenueMarkets::amountRule($venue->currency ?? 'EGP')],
        ], [
            'value.min' => "الحد الأدنى للعربون هو {$minimum}{$unit} لتغطية عمولة المنصة.",
        ]);
        $venue->update(['online_payment_mode' => $data['mode'], 'online_payment_value' => $data['value'] ?? null]);

        return response()->json(['success' => true, 'data' => $policy->settings($venue)]);
    }
}
