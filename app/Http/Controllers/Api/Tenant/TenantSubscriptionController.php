<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Requests\Partner\PaySubscriptionRequest;
use App\Http\Resources\SubscriptionPaymentResource;
use App\Http\Resources\TenantResource;
use App\Models\Shift;
use App\Services\SubscriptionPaymentService;
use App\Support\VenueMarkets;
use App\Support\VenueTime;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TenantSubscriptionController extends Controller
{
    /**
     * Show subscription details and billing info for the tenant
     */
    public function show(Request $request): JsonResponse
    {
        $tenant = $request->user()->tenant()->first();

        if (!$tenant) {
            return response()->json([
                'success' => false,
                'message' => 'No venue found for this account.',
            ], 404);
        }

        abort_unless(SubscriptionPaymentService::canAccess($request->user(), $tenant), 403);
        $latestPayment = $tenant->subscriptionPayments()->latest('id')->first();
        $period = SubscriptionPaymentService::nextPeriod($tenant);
        $canPay = SubscriptionPaymentService::canAccess($request->user(), $tenant, pay: true);
        $eligible = $canPay && $period !== null && $latestPayment?->status !== 'pending';
        $needsShift = $eligible && !$request->user()->hasRole('tenant_owner')
            && !Shift::where('tenant_id', $tenant->id)->where('staff_id', $request->user()->id)->where('status', 'open')->exists();
        $canSubmit = $eligible && !$needsShift;
        $early = ($period['kind'] ?? null) === 'early_renewal';

        return response()->json([
            'success' => true,
            'data'    => [
                'can_pay'                 => $canPay,
                'payment_due'             => $period !== null && !$early,
                'shift_required'          => $needsShift,
                'can_submit_payment'      => $canSubmit,
                'can_renew_early'         => $canSubmit && $early,
                'payment_kind'            => $period['kind'] ?? null,
                'next_period_start_local' => $period ? $period['start']->toIso8601String() : null,
                'next_period_end_local'   => $period ? $period['end']->toIso8601String() : null,
                'latest_payment'          => $latestPayment ? new SubscriptionPaymentResource($latestPayment) : null,
                'tenant'                  => new TenantResource($tenant),
                'subscription_price'      => VenueMarkets::format($tenant->subscription_price, $tenant->currency),
                'billing_period'          => $tenant->subscription_billing_period,
                'subscription_period_days' => $tenant->subscription_period_days,
                'currency'                => $tenant->currency ?? 'EGP',
                'country_code'            => $tenant->countryCode(),
                'timezone'                => VenueTime::timezone($tenant),
                'status'                  => $tenant->status === 'active' && $tenant->hasExpiredSubscription() ? 'suspended' : $tenant->status,
                'commission_type'         => $tenant->commission_type,
                'commission_rate'         => VenueMarkets::format($tenant->commission_rate, $tenant->commission_type === 'fixed' ? $tenant->currency : 'EGP'),
            ],
        ]);
    }

    public function pay(PaySubscriptionRequest $request, SubscriptionPaymentService $payments): JsonResponse
    {
        $payment = $payments->submit(
            $request->user(),
            $request->validated('payment_method'),
            $request->validated('transaction_id'),
        );

        return response()->json([
            'success' => true,
            'replayed' => !$payment->wasRecentlyCreated,
            'message' => 'Payment reference submitted for manual verification. The current subscription has not changed.',
            'data' => ['payment' => new SubscriptionPaymentResource($payment)],
        ], 202);
    }
}
