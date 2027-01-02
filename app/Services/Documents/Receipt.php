<?php

namespace App\Services\Documents;

use App\Http\Resources\BookingPeriods;
use App\Models\Booking;
use App\Models\BookingMove;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Support\ActionActor;
use App\Support\VenueMarkets;
use App\Support\VenueTime;
use Brick\Math\BigDecimal;
use Carbon\CarbonImmutable;

final class Receipt
{
    /** Labels and calendar day are not recoverable from a later, edited schedule. */
    public static function snapshot(Pitch $pitch, PitchSlot $first, ?string $customer): array
    {
        return [
            'venue_name' => $pitch->tenant->name,
            'pitch_name' => $pitch->name,
            'customer_name' => $customer,
            'timezone' => VenueTime::timezone($pitch->tenant),
            'play_date' => $first->startsAt($pitch)->toDateString(),
        ];
    }

    /** Store alongside the payment audit, before another collection or cancellation can change the balance. */
    public static function balance(Booking $booking): array
    {
        return ['paid_amount' => $booking->paid_amount, 'remaining_amount' => $booking->remaining_amount];
    }

    /** The applied balance excludes reserved move refunds, not just completed ones. */
    public static function postedBalance(Booking $booking, ?Payment $posting = null): array
    {
        $gross = BigDecimal::of($booking->paid_amount);
        $returned = BigDecimal::zero();
        $refunds = $booking->payments()->where('tenant_id', $booking->tenant_id)
            ->where('currency', $booking->currency ?? $booking->tenant->currency)
            ->where('payment_type', 'refund')->whereIn('status', ['completed', 'pending'])
            ->get(['id', 'amount', 'status', 'booking_move_id']);
        foreach ($refunds as $entry) {
            if ($entry->booking_move_id) {
                $gross = $gross->plus($entry->amount);
            }
            if ($entry->status === 'completed' || $entry->id === $posting?->id) {
                $returned = $returned->plus($entry->amount);
            }
        }

        return [
            'paid_amount' => (string) $gross, 'refunded_amount' => (string) $returned,
            'remaining_amount' => $booking->remaining_amount,
        ];
    }

    public static function bookingSnapshot(Booking $booking, Pitch $pitch, PitchSlot $first): array
    {
        return [
            'pitch_id' => $pitch->id, 'recurring_schedule_id' => $booking->recurring_schedule_id,
            'total_price' => $booking->total_price, 'paid_amount' => $booking->paid_amount,
            'commission_amount' => $booking->commission_amount,
            'receipt_details' => $booking->receipt_details ?? self::snapshot($pitch, $first, $booking->customer_name ?? $booking->user?->name),
            'periods' => BookingPeriods::summary($booking->items, $booking->currency ?? $pitch->tenant->currency),
        ];
    }

    /** Called before reducing the applied amount or creating the cash refund. */
    public static function cashRefundBalance(Booking $booking, string $amount): array
    {
        $balance = self::postedBalance($booking);
        $balance['refunded_amount'] = (string) BigDecimal::of($balance['refunded_amount'])->plus($amount);
        $balance['remaining_amount'] = '0';

        return $balance;
    }

    /** A booking receipt is a current statement; each cash/transfer receipt stops at that ledger entry. */
    public static function build(Booking $booking, ?string $paymentId = null, bool $partner = false, bool $showBookingActors = false): array
    {
        abort_if($booking->status === 'pending_payment', 409, 'الحجز في انتظار تأكيد الدفع.');
        $currency = $booking->currency ?? $booking->tenant->currency;
        $ledger = $booking->payments()->where('tenant_id', $booking->tenant_id)->where('currency', $currency)
            ->where('status', 'completed')->where('amount', '>', 0)->where('paid_at', '<=', now())
            ->orderBy('paid_at')->orderBy('id')
            ->get(['id', 'booking_move_id', 'payment_code', 'payment_type', 'payment_method', 'amount', 'currency', 'paid_at', 'payload', 'recorded_by_actor']);

        $paid = $refunded = BigDecimal::zero();
        $payment = null;
        foreach ($ledger as $entry) {
            if ($entry->payment_type === 'refund') {
                $refunded = $refunded->plus($entry->amount);
            } else {
                $paid = $paid->plus($entry->amount);
            }
            if ((string) $entry->id === $paymentId) {
                $payment = $entry;
                break;
            }
        }
        abort_if($paymentId !== null && !$payment, 409, 'لا يوجد إيصال لدفعة غير مؤكدة أو غير صالحة.');

        // A transfer can post after another move, long after its ID was assigned.
        // Otherwise the first move after payment froze the original period prices.
        $previous = $payment ? ($payment->payload['receipt_booking'] ?? BookingMove::where('booking_id', $booking->id)
            ->where('last_payment_id', '>=', $paymentId)->oldest('id')->first()?->previous) : null;
        $total = $previous['total_price'] ?? $booking->total_price;
        $recurring = $previous ? $previous['recurring_schedule_id'] : $booking->recurring_schedule_id;
        $details = $previous['receipt_details'] ?? $booking->receipt_details ?? [
            'venue_name' => $booking->tenant->name,
            'pitch_name' => $booking->pitch->name,
            'customer_name' => $booking->customer_name ?? $booking->user?->name,
            'timezone' => VenueTime::timezone($booking->tenant),
            'play_date' => null,
        ];
        $periods = $previous['periods'] ?? BookingPeriods::summary($booking->items, $currency);
        abort_unless($previous || $periods['period_count'] === $booking->period_count, 409, 'بيانات الفترات غير مكتملة.');
        if ($details['play_date']) {
            // Advance calendar labels only, not instants in a potentially DST-sensitive timezone.
            $date = CarbonImmutable::parse($details['play_date'], 'UTC');
            foreach ($periods['slots'] as $i => $slot) {
                $periods['slots'][$i]['start_date'] = $date->toDateString();
                if ($slot['end_time'] <= $slot['start_time']) {
                    $date = $date->addDay();
                }
                $periods['slots'][$i]['end_date'] = $date->toDateString();
            }
        }

        $timezone = $details['timezone'];
        if ($payment) {
            $refund = $payment->payment_type === 'refund';
            $balance = $payment->payload['receipt_balance'] ?? null;
            if (isset($balance['refunded_amount'])) {
                $paid = BigDecimal::of($balance['paid_amount']);
                $refunded = BigDecimal::of($balance['refunded_amount']);
                $remaining = $balance['remaining_amount'];
            } elseif ($refund) {
                if (!$payment->booking_move_id) {
                    // A cancellation can include legacy cash with no dated ledger entry.
                    $paid = BigDecimal::max($paid, $booking->paid_amount);
                }
                $remaining = BigDecimal::zero();
            } elseif ($balance) {
                $paid = BigDecimal::max($paid, $balance['paid_amount']);
                $remaining = $balance['remaining_amount'];
            } else {
                $remaining = $booking->cancelled_at?->lt($payment->paid_at)
                    ? BigDecimal::zero() : BigDecimal::of($total)->minus($paid)->plus($refunded);
            }
            $document = [
                'receipt_type' => $refund ? 'refund' : 'collection',
                'receipt_number' => $payment->payment_code ?? 'PAYMENT-'.$payment->id,
                'issued_at' => $payment->paid_at->setTimezone($timezone)->toIso8601String(),
                'payment' => self::entry($payment, $timezone, $partner),
            ];
        } else {
            // Manual imports can have a historical balance without a dated ledger entry.
            // The reservation stores the amount applied to its new price, but the
            // statement shows gross receipts and subtracts only posted refunds.
            $paid = BigDecimal::max($paid, self::postedBalance($booking)['paid_amount']);
            $remaining = $booking->remaining_amount;
            $document = [
                'receipt_type' => 'booking',
                'receipt_number' => $booking->booking_code,
                'issued_at' => $booking->created_at?->setTimezone($timezone)->toIso8601String(),
                'payments' => $ledger->map(fn (Payment $entry) => self::entry($entry, $timezone, $partner))->all(),
            ];
        }

        if ($partner && $showBookingActors) {
            $document['created_by_actor'] = ActionActor::forPartner($booking->created_by_actor);
            $document['cancelled_by_actor'] = ActionActor::forPartner($booking->cancelled_by_actor);
        }

        return $document + [
            'booking_id' => $booking->id,
            'booking_code' => $booking->booking_code,
            'booking_type' => $recurring ? 'recurring' : $booking->booking_type,
            'booking_status' => $booking->status,
            'currency' => $currency,
            'total_price' => VenueMarkets::format($total, $currency),
            'paid_amount' => VenueMarkets::format((string) $paid, $currency),
            'refunded_amount' => VenueMarkets::format((string) $refunded, $currency),
            'net_paid_amount' => VenueMarkets::format((string) $paid->minus($refunded), $currency),
            'remaining_amount' => VenueMarkets::format((string) $remaining, $currency),
        ] + $details + $periods;
    }

    private static function entry(Payment $entry, string $timezone, bool $partner): array
    {
        return [
            'id' => $entry->id,
            'payment_code' => $entry->payment_code ?? 'PAYMENT-'.$entry->id,
            'payment_type' => $entry->payment_type,
            'refund_kind' => $entry->refundKind(),
            'booking_move_id' => $entry->booking_move_id,
            'payment_method' => $entry->payment_method,
            'amount' => VenueMarkets::format($entry->amount, $entry->currency),
            'paid_at' => $entry->paid_at->setTimezone($timezone)->toIso8601String(),
        ] + ($partner ? ['recorded_by_actor' => ActionActor::forPartner($entry->recorded_by_actor)] : []);
    }
}
