<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class EnsureActiveAdmin
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        // A previously issued session must stop working as soon as the account is disabled.
        abort_if($user->currentAccessToken()?->name === 'subscription_checkout', 403);
        abort_unless(User::whereKey($user->id)->where('status', 'active')->exists(), 403);

        return $next($request);
    }
}
