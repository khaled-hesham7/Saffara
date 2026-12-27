<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Requests\Partner\FinanceReportRequest;
use App\Services\FinanceReport;
use Illuminate\Http\JsonResponse;

class PartnerFinanceController extends Controller
{
    public function summary(FinanceReportRequest $request): JsonResponse
    {
        $report = new FinanceReport($request->user()->tenant, $request->validated());

        return response()->json(['success' => true, 'data' => $report->summary()]);
    }

    public function transactions(FinanceReportRequest $request): JsonResponse
    {
        $report = new FinanceReport($request->user()->tenant, $request->validated());
        $page = $report->transactions();

        return response()->json([
            'success' => true,
            'data' => $page->items(),
            'meta' => $report->period() + [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
            ],
            'links' => ['prev' => $page->previousPageUrl(), 'next' => $page->nextPageUrl()],
        ]);
    }
}
