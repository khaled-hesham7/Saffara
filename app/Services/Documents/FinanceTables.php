<?php

namespace App\Services\Documents;

use App\Services\FinanceReport;
use App\Support\VenueMarkets;

final class FinanceTables
{
    public function summary(array $data): array
    {
        $precision = VenueMarkets::precision($data['currency']);
        $flow = $data['cash_flow'];
        $cash = [];
        foreach ([
            'cash_collected' => 'التحصيل النقدي', 'online_collected' => 'التحصيل الإلكتروني',
            'collected_amount' => 'إجمالي التحصيل', 'cash_refunded' => 'المرتجع النقدي',
            'online_refunded' => 'المرتجع الإلكتروني', 'refunded_amount' => 'إجمالي المرتجعات',
            'net_collected' => 'صافي التحصيل', 'commission_amount' => 'العمولة المستحقة',
            'net_after_commission' => 'الصافي بعد العمولة', 'expenses' => 'المصروفات',
            'drawer_expenses' => 'منها مصروفات من الدرج',
            'operating_profit' => 'الربح التشغيلي',
        ] as $key => $label) {
            $cash[] = [$label, $flow[$key]];
        }

        $sections = [[
            'title' => 'الحركة المالية', 'headers' => ['البند', 'المبلغ'],
            'rows' => $cash, 'decimals' => [1 => $precision],
        ]];
        if ($b = $data['bookings']) {
            $sections[] = [
                'title' => 'الحجوزات حسب يوم التشغيل',
                'headers' => ['الحجوزات', 'القيمة', 'المتبقي', 'ثابت بلا تحصيل', 'قيمة الثابت بلا تحصيل'],
                'rows' => [[$b['booking_count'], $b['booked_value'], $b['outstanding_amount'],
                    $b['unbilled_recurring_count'], $b['unbilled_recurring_value']]],
                'decimals' => [1 => $precision, 2 => $precision, 4 => $precision],
            ];
            $sections[] = [
                'title' => 'الحضور حسب التحصيل',
                'headers' => ['حضر', 'بانتظار السداد', 'غياب', 'منها إلغاء مع احتفاظ', 'غير محصل للغياب'],
                'rows' => [[$b['attended_count'], $b['attendance_pending_count'], $b['no_show_count'],
                    $b['retained_cancellation_count'], $b['no_show_uncollected_amount']]],
                'decimals' => [4 => $precision],
            ];
        }
        $sections[] = [
            'title' => 'النقدية حسب الموظف',
            'headers' => ['رقم الموظف', 'الموظف', 'المحصل', 'المسترد', 'صافي التحصيل النقدي'],
            'rows' => array_map(fn ($s) => [$s['staff_id'], $s['name'], $s['cash_collected'],
                $s['cash_refunded'], $s['expected_cash']], $data['staff']),
            'decimals' => [2 => $precision, 3 => $precision, 4 => $precision],
        ];
        if ($data['expenses_by_category'] !== null) {
            $expenses = [];
            foreach ($data['expenses_by_category'] as $category => $amount) {
                $expenses[] = [(string) $category, $amount];
            }
            $sections[] = [
                'title' => 'تفاصيل المصروفات', 'headers' => ['الفئة', 'المبلغ'],
                'rows' => $expenses, 'decimals' => [1 => $precision],
            ];
        }

        return $sections;
    }

    public function transactions(FinanceReport $report): array
    {
        return [[
            'title' => 'عمليات التحصيل والاسترداد',
            'headers' => ['وقت السداد', 'رقم العملية', 'رقم الحجز', 'الملعب', 'سجّل العملية', 'نوع العملية', 'الطريقة', 'المبلغ'],
            'rows' => $this->transactionsRows($report->allTransactions()),
            'decimals' => [7 => VenueMarkets::precision($report->period()['currency'])],
        ]];
    }

    private function transactionsRows(iterable $entries): iterable
    {
        $types = ['refund' => 'استرداد', 'deposit' => 'عربون', 'remaining' => 'دفعة', 'full' => 'سداد كامل'];
        foreach ($entries as $entry) {
            yield [
                str_replace('T', ' ', substr($entry->paid_at, 0, 19)),
                $entry->payment_code ?? 'PAYMENT-'.$entry->id, $entry->booking_code, $entry->pitch_name,
                $entry->recorded_by_actor['name'] ?? $entry->staff_name,
                $entry->refund_kind === 'price_difference' ? 'رد فرق السعر' : ($types[$entry->payment_type] ?? $entry->payment_type),
                $entry->payment_method, $entry->amount,
            ];
        }
    }
}
