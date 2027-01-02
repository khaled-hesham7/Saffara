<?php

namespace App\Http\Middleware;

use App\Http\Controllers\Api\Tenant\PartnerShiftController;
use App\Models\Shift;
use App\Services\SubscriptionPaymentService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureOperationalTenant
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        $tenant = $user?->tenant;

        // A delegated payer can renew an expired club only after starting their
        // own shift. Never unlock another account's shift or the rest of the API.
        if ($user && $tenant && !$tenant->isOperational()
            && ($tenant->status === 'suspended' || $tenant->status === 'awaiting_payment'
                || ($tenant->status === 'active' && $tenant->hasExpiredSubscription()))
            && $user->hasRole('tenant_staff') && $user->status === 'active'
            && $request->route()->getControllerClass() === PartnerShiftController::class
            && SubscriptionPaymentService::canAccess($user, $tenant, pay: true)) {
            $shift = $request->route('shift');
            $self = match ($request->route()->getActionMethod()) {
                'store' => !$request->has('staff_id') || $request->integer('staff_id') === $user->id,
                'close' => $shift instanceof Shift && $shift->tenant_id === $tenant->id && $shift->staff_id === $user->id,
                default => false,
            };
            abort_unless($self, 403);

            return $next($request);
        }

        abort_if($user?->currentAccessToken()?->name === 'subscription_checkout', 403);
        abort_if($tenant?->owner_id && $user->hasRole('tenant_owner') && $tenant->owner_id !== $user->id, 403);

        if ($user?->status !== 'active' || !$tenant?->isOperational()) {
            return response()->json([
                'success' => false,
                'status' => $tenant?->status === 'active' && $tenant->hasExpiredSubscription()
                    ? 'suspended'
                    : $tenant?->status,
                'message' => 'The venue or user account is not active.',
            ], 403);
        }

        return $next($request);
    }
}
