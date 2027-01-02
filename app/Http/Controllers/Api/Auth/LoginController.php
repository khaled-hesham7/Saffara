<?php

namespace App\Http\Controllers\Api\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\LoginRequest;
use App\Http\Resources\Auth\LoginResource;
use App\Http\Resources\Auth\UserProfileResource;
use App\Http\Resources\TenantResource;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Services\SubscriptionPaymentService;
use App\Support\AccountContact;
use App\Support\VenueMarkets;
use App\Support\VenueTime;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\NewAccessToken;

class LoginController extends Controller
{
    /**
     * Unified Login endpoint for all users (Super Admin, Venue Owner, Staff, Player).
     * Accepts Phone Number OR Email + Password.
     */
    public function login(LoginRequest $request): JsonResponse
    {
        $loginInput = $request->login;

        // البحث برقم الهاتف أو بالبريد الإلكتروني
        $user = User::where('phone', $loginInput)
            ->orWhere('email', $loginInput)
            ->with(['tenant', 'roles', 'permissions'])
            ->first();

        // Preserve exact matches for legacy accounts before trying the registration format.
        if (!$user) {
            $email = str_contains($loginInput, '@');
            $normalized = $email ? AccountContact::email($loginInput) : AccountContact::phone($loginInput);
            if ($normalized !== $loginInput) {
                $user = User::where($email ? 'email' : 'phone', $normalized)
                    ->with(['tenant', 'roles', 'permissions'])->first();
            }
        }

        if (! $user || ! Hash::check($request->password, $user->password)) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid phone/email or password.',
            ], 401);
        }

        // فحص حالة الحساب إن كان محظوراً
        if ($user->status === 'banned') {
            return response()->json([
                'success' => false,
                'message' => 'Your account has been banned. Please contact platform support.',
            ], 403);
        }

        // A disabled administrator must not receive even a temporary tenant checkout token.
        if ($user->status !== 'active' && $user->hasRole('super_admin')) {
            return response()->json([
                'success' => false,
                'message' => 'Your account is inactive.',
            ], 403);
        }

        // فحص حساب صاحب المنشأة أو الموظفين بالاعتماد على Spatie Roles
        if ($user->hasRole(['tenant_owner', 'tenant_staff'])) {
            $tenant = $user->tenant;

            if (! $tenant) {
                return response()->json([
                    'success' => false,
                    'message' => 'No venue affiliated with this account.',
                ], 403);
            }

            if ($tenant->status === 'pending') {
                return response()->json([
                    'success' => false,
                    'status'  => 'pending',
                    'message' => 'Your venue application is pending Super Admin review.',
                ], 403);
            }

            // فحص انتهاء صلاحية الاشتراك تلقائياً وتحويله لمعلق (suspended)
            if ($tenant->status === 'active' && $tenant->hasExpiredSubscription()) {
                $tenant->newQuery()->whereKey($tenant->id)
                    ->where('status', 'active')
                    ->where('subscription_price', '>', 0)
                    ->where('subscription_expires_at', '<=', now())
                    ->update(['status' => 'suspended']);
                $tenant->refresh();
            }

            if ($tenant->status === 'awaiting_payment' || $tenant->status === 'suspended') {
                $token = $this->checkoutToken($user);
                if (!$token) {
                    return response()->json([
                        'success' => false,
                        'status' => $tenant->status,
                        'message' => 'The venue subscription is not active. Please contact the venue owner.',
                    ], 403);
                }

                $canPay = SubscriptionPaymentService::canAccess($user, $tenant, pay: true);

                return response()->json([
                    'success' => true,
                    'status'  => $tenant->status,
                    'message' => match (true) {
                        !$canPay => 'Billing is read-only. Ask the venue owner or an authorized colleague to complete payment.',
                        $tenant->status === 'suspended' => 'Your venue subscription has expired. Please renew your subscription to reactivate your dashboard.',
                        default => 'Application approved! Please complete your subscription payment to activate your dashboard.',
                    },
                    'data'    => [
                        'user'         => new UserResource($user),
                        'token'        => $token->plainTextToken,
                        'token_expires_at' => $token->accessToken->expires_at->toIso8601String(),
                        'redirect_url' => '/partner/subscription/checkout',
                        'subscription' => [
                            'can_pay'        => $canPay,
                            'price'          => VenueMarkets::format($tenant->subscription_price, $tenant->currency),
                            'billing_period' => $tenant->subscription_billing_period,
                            'subscription_period_days' => $tenant->subscription_period_days,
                            'currency'       => $tenant->currency ?? 'EGP',
                            'country_code'   => $tenant->countryCode(),
                            'timezone'       => VenueTime::timezone($tenant),
                            'expires_at'     => $tenant->subscription_expires_at?->toDateTimeString(),
                            'expires_at_local' => $tenant->subscription_expires_at?->copy()
                                ->setTimezone(VenueTime::timezone($tenant))->toIso8601String(),
                        ],
                        'tenant'       => new TenantResource($tenant),
                    ],
                ]);
            }

            if ($tenant->status === 'rejected') {
                return response()->json([
                    'success'          => false,
                    'status'           => 'rejected',
                    'rejection_reason' => $tenant->rejection_reason,
                    'message'          => 'Your venue application was rejected. Reason: ' . ($tenant->rejection_reason ?? 'Not specified'),
                ], 403);
            }

            if ($user->status === 'inactive') {
                return response()->json([
                    'success' => false,
                    'message' => 'Your staff account is currently inactive. Contact your venue manager.',
                ], 403);
            }
        }

        // فحص الحساب العادي لو كان inactive
        if ($user->hasRole('player') && $user->status === 'inactive') {
            return response()->json([
                'success' => false,
                'message' => 'Your account is inactive.',
            ], 403);
        }

        // مسح التوكنز القديمة وتوليد توكن جلسة جديدة
        $token = DB::transaction(function () use ($user) {
            // A concurrent password reset may have revoked all sessions after Hash::check.
            $current = User::lockForUpdate()->find($user->id);
            abort_unless($current && $current->status === 'active' && hash_equals($user->password, $current->password), 401);
            $current->tokens()->delete();

            return $current->createToken('web_session_token')->plainTextToken;
        }, 3);

        return response()->json([
            'success' => true,
            'message' => 'Logged in successfully.',
            'data'    => new LoginResource([
                'user'   => $user,
                'token'  => $token,
                'tenant' => $user->tenant,
            ]),
        ]);
    }

    private function checkoutToken(User $user): ?NewAccessToken
    {
        // Serialize with approval so a concurrent login cannot leave a checkout
        // token behind after the tenant's temporary sessions have been revoked.
        return DB::transaction(function () use ($user) {
            $tenant = $user->tenant()->lockForUpdate()->first();
            if (!$tenant || !in_array($tenant->status, ['awaiting_payment', 'suspended'], true)) {
                return null;
            }
            $actor = $tenant->users()->lockForUpdate()->find($user->id);
            if (!$actor || !hash_equals($user->password, $actor->password) || !SubscriptionPaymentService::canAccess($actor, $tenant)) {
                return null;
            }

            $actor->tokens()->delete();

            return $actor->createToken('subscription_checkout', ['subscription:checkout'], now()->addMinutes(30));
        }, 3);
    }

    /**
     * Get Authenticated User Profile
     */
    public function me(Request $request): JsonResponse
    {
        $user = $request->user()->load(['roles', 'permissions', 'tenant']);

        return response()->json([
            'success' => true,
            'data'    => new UserProfileResource($user),
        ]);
    }

    /**
     * Logout and revoke the current access token.
     */
    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()->delete();

        return response()->json([
            'success' => true,
            'message' => 'Logged out successfully.',
        ]);
    }
}
