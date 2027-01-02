<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Requests\Partner\OccupancyRequest;
use App\Services\Analytics\OccupancyReport;
use App\Services\Documents\OccupancyTables;
use App\Services\Documents\ReportDownload;
use Symfony\Component\HttpFoundation\Response;

final class PartnerAnalyticsController extends Controller
{
    public function __invoke(OccupancyRequest $request, string $metric, ReportDownload $export, OccupancyTables $tables): Response
    {
        $tenant = $request->user()->tenant;
        $filters = $request->validated();
        $data = (new OccupancyReport($tenant, $filters))->run($metric);
        if (($filters['format'] ?? 'json') !== 'json') {
            return $export->download('analytics-'.$metric, $tenant, $filters, $data, $tables->sections($metric, $data));
        }

        return response()->json(['success' => true, 'data' => $data]);
    }
}
