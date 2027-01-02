<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Models\BookingLink;
use App\Services\BookingLinkService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PartnerBookingLinkController extends Controller
{
    public function store(Request $request, BookingLinkService $service): JsonResponse
    {
        $data = $request->validate([
            'customer_phone' => ['required', 'string', 'max:25'],
            'booking_ids' => ['required', 'array', 'list', 'min:1', 'max:50'],
            'booking_ids.*' => ['required', 'integer', 'min:1', 'distinct'],
            'tenant_id' => ['missing'], 'player_id' => ['missing'], 'user_id' => ['missing'],
        ]);
        [$link, $token] = $service->issue($request->user(), $data['customer_phone'], $data['booking_ids']);

        return $this->respond($link, $token);
    }

    public function show(Request $request, int $id): JsonResponse
    {
        return $this->respond(BookingLink::where('tenant_id', $request->user()->tenant_id)->findOrFail($id));
    }

    public function destroy(Request $request, int $id, BookingLinkService $service): JsonResponse
    {
        return $this->respond($service->revoke($request->user(), $id));
    }

    private function respond(BookingLink $link, ?string $token = null): JsonResponse
    {
        $data = $link->summary() + ['booking_ids' => $link->booking_ids];
        if ($token !== null) {
            $data['token'] = $token;
        }

        return response()->json(['success' => true, 'data' => $data], $token ? 201 : 200)
            ->header('Cache-Control', 'private, no-store');
    }
}
