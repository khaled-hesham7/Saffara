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
