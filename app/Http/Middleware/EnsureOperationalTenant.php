<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureOperationalTenant
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        $tenant = $user?->tenant;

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
