<?php

namespace App\Services\Documents;

use App\Models\Tenant;
use Symfony\Component\HttpFoundation\Response;

final class ReportDownload
{
    private const TITLES = [
        'finance-summary' => 'الملخص المالي',
        'finance-transactions' => 'كشف العمليات المالية',
        'analytics-summary' => 'ملخص الإشغال',
        'analytics-peak-times' => 'أوقات الذروة',
        'analytics-heatmap' => 'الإشغال حسب اليوم والساعة',
        'analytics-trends' => 'تطور الإشغال',
        'analytics-booking-types' => 'أنواع الحجوزات',
        'analytics-pitches' => 'مقارنة الملاعب',
        'analytics-forecast' => 'الإتاحة المقبلة',
    ];

    public function __construct(private PdfDocument $pdf, private ExcelDocument $excel) {}

    public function download(string $name, Tenant $tenant, array $filters, array $period, array $sections): Response
    {
        $title = self::TITLES[$name];
        $meta = ['النادي' => $tenant->name, 'التوقيت المحلي' => $period['timezone']];
        if (isset($period['date_from'])) {
            $meta += ['من' => $period['date_from'], 'إلى' => $period['date_to']];
        }
        if (isset($period['currency'])) {
            $meta['العملة'] = $period['currency'];
        }
        if (isset($period['as_of_local'])) {
            $meta['وقت التقرير'] = $period['as_of_local'];
        }
        foreach (['pitch_id' => 'رقم الملعب', 'staff_id' => 'رقم الموظف', 'booking_type' => 'نوع الحجز',
            'payment_method' => 'طريقة الدفع', 'group_by' => 'التجميع'] as $field => $label) {
            if (isset($filters[$field])) {
                $meta[$label] = $filters[$field];
            }
        }

        return $filters['format'] === 'pdf'
            ? $this->pdf->download($name.'.pdf', $title, $meta, $sections, true)
            : $this->excel->download($name.'.xlsx', $title, $meta, $sections);
    }
}
