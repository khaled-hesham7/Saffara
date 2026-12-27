<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Requests\Partner\OccupancyRequest;
use App\Services\Analytics\OccupancyReport;
use Illuminate\Http\JsonResponse;

final class PartnerAnalyticsController extends Controller
{
    public function __invoke(OccupancyRequest $request, string $metric): JsonResponse
    {
        $report = new OccupancyReport($request->user()->tenant, $request->validated());

        return response()->json(['success' => true, 'data' => $report->run($metric)]);
    }
}
