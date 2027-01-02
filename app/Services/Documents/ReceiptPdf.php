<?php

namespace App\Services\Documents;

use Carbon\CarbonImmutable;
use Symfony\Component\HttpFoundation\Response;

final class ReceiptPdf
{
    public function __construct(private PdfDocument $pdf) {}

    public function download(array $receipt): Response
    {
        $type = $receipt['receipt_type'];
        $id = $receipt['payment']['id'] ?? $receipt['booking_id'];
        $title = match ($type) {
            'collection' => 'إيصال تحصيل',
            'refund' => 'إيصال استرداد',
            'booking' => $receipt['booking_status'] === 'cancelled' ? 'إيصال حجز ملغى' : 'إيصال حجز',
        };
        $status = [
            'confirmed' => 'مؤكد', 'completed' => 'مكتمل', 'cancelled' => 'ملغى', 'no_show' => 'لم يحضر',
        ];
        $meta = [
            'رقم الإيصال' => $receipt['receipt_number'],
            'تاريخ الإصدار' => self::localTime($receipt['issued_at']),
            'المنشأة' => $receipt['venue_name'],
            'الملعب' => $receipt['pitch_name'],
            'العميل' => $receipt['customer_name'] ?? '—',
            'حالة الحجز الحالية' => $status[$receipt['booking_status']],
            'التوقيت المحلي' => $receipt['timezone'],
            'مدة الحجز بالدقائق' => (string) $receipt['duration_minutes'],
        ];
        if ($type !== 'booking') {
            $meta['رقم الحجز'] = $receipt['booking_code'];
            $meta[$type === 'refund' ? 'المسترد بهذه العملية' : 'المحصل بهذه العملية'] =
                $receipt['payment']['amount'].' '.$receipt['currency'];
        }
        if (isset($receipt['created_by_actor'])) {
            $meta['أنشأ الحجز'] = $receipt['created_by_actor']['name'];
        }
        if (isset($receipt['cancelled_by_actor'])) {
            $meta['ألغى الحجز'] = $receipt['cancelled_by_actor']['name'];
        }

        $hasCalendarDate = $receipt['play_date'] !== null;
        $sections = [[
            'title' => 'تفاصيل الحجز',
            'headers' => [$hasCalendarDate ? 'تاريخ اللعب' : 'يوم التشغيل', 'من', 'إلى', 'المدة بالدقائق', 'السعر'],
            'rows' => array_map(fn ($slot) => [
                $slot['start_date'] ?? $slot['date'], $slot['start_time'], $slot['end_time'],
                $slot['duration_minutes'], $slot['price'],
            ], $receipt['slots']),
        ], [
            'title' => ($type === 'booking' ? 'الرصيد الحالي' : 'الرصيد بعد العملية').' ('.$receipt['currency'].')',
            'headers' => ['سعر الحجز', 'إجمالي المدفوع', 'المسترد', 'صافي المدفوع', 'المتبقي'],
            'rows' => [[
                $receipt['total_price'], $receipt['paid_amount'], $receipt['refunded_amount'],
                $receipt['net_paid_amount'], $receipt['remaining_amount'],
            ]],
        ]];
        $entries = $receipt['payments'] ?? [$receipt['payment']];
        if ($entries !== []) {
            $headers = ['رقم العملية', 'تاريخ السداد', 'النوع', 'الطريقة', 'المبلغ'];
            if (array_key_exists('recorded_by_actor', $entries[0])) {
                $headers[] = 'سجّل العملية';
            }
            $sections[] = [
                'title' => $type === 'booking' ? 'العمليات المؤكدة' : 'تفاصيل العملية',
                'headers' => $headers,
                'rows' => array_map(self::paymentRow(...), $entries),
            ];
        }

        return $this->pdf->download("receipt-{$type}-{$id}.pdf", $title, $meta, $sections);
    }

    private static function paymentRow(array $payment): array
    {
        $types = ['deposit' => 'عربون', 'full' => 'سداد كامل', 'remaining' => 'دفعة', 'refund' => 'استرداد'];
        $methods = [
            'cash' => 'نقدي', 'instapay' => 'إنستاباي', 'bank_transfer' => 'تحويل بنكي',
            'vodafone_cash' => 'فودافون كاش', 'online_gateway' => 'دفع إلكتروني',
            'mock' => 'دفع تجريبي (بدون تحويل فعلي)',
        ];

        $row = [
            $payment['payment_code'], self::localTime($payment['paid_at']), $types[$payment['payment_type']],
            $methods[$payment['payment_method']] ?? $payment['payment_method'], $payment['amount'],
        ];
        if (array_key_exists('recorded_by_actor', $payment)) {
            $row[] = $payment['recorded_by_actor']['name'] ?? null;
        }

        return $row;
    }

    private static function localTime(?string $time): string
    {
        return $time ? CarbonImmutable::parse($time)->format('Y-m-d H:i') : '—';
    }
}
