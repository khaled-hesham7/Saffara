<?php

namespace App\Http\Middleware;

use App\Http\Controllers\Api\Tenant\PartnerBookingMoveController;
use App\Http\Controllers\Api\Tenant\PartnerBookingLinkController;
use App\Http\Controllers\Api\Tenant\PartnerClubController;
use App\Http\Controllers\Api\Tenant\PartnerCollectionController;
use App\Http\Controllers\Api\Tenant\PartnerPayoutAccountController;
use App\Http\Controllers\Api\Tenant\PartnerShiftController;
use App\Http\Controllers\Api\Tenant\PartnerWalletController;
use App\Http\Controllers\Api\Tenant\TenantSubscriptionController;
use App\Models\PartnerActivity;
use App\Services\ShiftService;
use App\Services\SubscriptionPaymentService;
use App\Support\ActionActor;
use Closure;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

final class PartnerAction
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->isMethodSafe()) {
            return $next($request);
        }

        $actor = $request->user();
        $tenant = $actor->tenant;
        abort_unless($tenant, 403);
        $route = $request->route();
        if ($route->getControllerClass() === TenantSubscriptionController::class) {
            // A checkout session can outlive a delegated grant.
            $current = $actor->fresh();
            abort_unless($current && SubscriptionPaymentService::canAccess($current, $tenant, pay: true), 403);
        }

        $opening = $route->getControllerClass() === PartnerShiftController::class && $route->getActionMethod() === 'store';
        $self = $opening && (!$request->has('staff_id') || $request->integer('staff_id') === $actor->id);
        if ($opening && !$self) {
            abort_unless($actor->hasRole('tenant_owner') || $actor->can('shifts.manage'), 403);
        }

        // The controller can wait on another operator's pitch or shift lock after
        // reading permissions. Its subsequent availability/totals queries must see
        // that operator's commit. Scope the isolation change to this transaction.
        $db = DB::connection();
        if ($db->transactionLevel() === 0 && in_array($db->getDriverName(), ['mysql', 'mariadb'], true)) {
            $db->statement('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
        }

        // Hold the actor's shift through the actual write and audit entry. A closing
        // shift must see all accepted collections; a preflight exists() alone races.
        return $db->transaction(function () use ($actor, $tenant, $self, $request, $next, $route) {
            // Take venue locks before user locks, in the same order as billing,
            // collection and wallet operations. Other operators can work in parallel.
            $exclusive = in_array($route->getControllerClass(), [
                TenantSubscriptionController::class, PartnerCollectionController::class, PartnerWalletController::class,
                PartnerBookingMoveController::class, PartnerClubController::class, PartnerPayoutAccountController::class,
                PartnerBookingLinkController::class,
            ], true);
            $tenant->newQuery()->whereKey($tenant->id)->lock($exclusive)->firstOrFail();
            $shiftId = $self ? null : ShiftService::openShiftId($actor, $tenant->id);
            $identity = ActionActor::snapshot($actor, $shiftId);
            $response = $next($request);
            if (!$response->isSuccessful()) {
                // The routing pipeline can render controller exceptions into responses.
                throw new HttpResponseException($response);
            }

            $body = $response instanceof JsonResponse ? $response->getData(true) : [];
            if ($self) {
                $identity['shift_id'] = $body['data']['id'];
            }
            if (!($body['replayed'] ?? false)) {
                PartnerActivity::record($request, $identity, $body['data'] ?? []);
            }

            return $response;
        });
    }
}
