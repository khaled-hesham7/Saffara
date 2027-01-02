<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Resources\CustomerVisitResource;
use App\Services\CustomerHistory;
use App\Support\CustomerPhone;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

final class PartnerCustomerController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        [$phone, $perPage] = $this->filters($request);
        $history = new CustomerHistory($request->user()->tenant);
        $page = $history->customers($phone, $request->input('name'), $perPage);

        return response()->json(['success' => true] + $page->toArray());
    }

    public function history(Request $request): JsonResponse
    {
        [$phone, $perPage] = $this->filters($request, true);
        $history = new CustomerHistory($request->user()->tenant);
        $customer = $history->customer($phone);

        return CustomerVisitResource::collection($history->history($phone, $perPage))
            ->additional(['success' => true, 'customer' => $customer])->response();
    }

    public function lookup(Request $request): JsonResponse
    {
        [$phone] = $this->filters($request, true);
        $history = new CustomerHistory($request->user()->tenant);

        return response()->json(['success' => true, 'data' => $history->lookup($phone)])
            ->header('Cache-Control', 'no-store, private');
    }

    private function filters(Request $request, bool $exact = false): array
    {
        $data = $request->validate([
            'phone' => [...($exact ? [] : ['sometimes']), 'required', 'string', 'max:25'],
            'name' => [$exact ? 'missing' : 'sometimes', 'string', 'max:100'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'between:1,50'],
        ]);

        $phone = CustomerPhone::key($data['phone'] ?? null, $request->user()->tenant->countryCode());
        if (isset($data['phone']) && $phone === null) {
            throw ValidationException::withMessages(['phone' => 'اكتب رقم الهاتف بالأرقام.']);
        }

        return [$phone, $data['per_page'] ?? 15];
    }
}
