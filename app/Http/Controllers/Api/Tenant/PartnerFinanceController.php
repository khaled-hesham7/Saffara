<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Requests\Partner\FinanceReportRequest;
use App\Services\Documents\FinanceTables;
use App\Services\Documents\ReportDownload;
use App\Services\FinanceReport;
use Symfony\Component\HttpFoundation\Response;

class PartnerFinanceController extends Controller
{
    public function __construct(private ReportDownload $export, private FinanceTables $tables) {}

    public function summary(FinanceReportRequest $request): Response
    {
        $tenant = $request->user()->tenant;
        $filters = $request->validated();
        $data = (new FinanceReport($tenant, $filters))->summary();
        if (($filters['format'] ?? 'json') !== 'json') {
            return $this->export->download('finance-summary', $tenant, $filters, $data, $this->tables->summary($data));
        }

        return response()->json(['success' => true, 'data' => $data]);
    }

    public function transactions(FinanceReportRequest $request): Response
    {
        $tenant = $request->user()->tenant;
        $filters = $request->validated();
        $report = new FinanceReport($tenant, $filters);
        if (($filters['format'] ?? 'json') !== 'json') {
            return $this->export->download('finance-transactions', $tenant, $filters, $report->period(), $this->tables->transactions($report));
        }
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
