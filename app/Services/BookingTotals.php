<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Support\VenueMarkets;
use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;

/** Same operating-day totals on the pitch calendar and the financial report. */
final class BookingTotals
{
    /**
     * @param iterable<Booking> $bookings One row per reservation, not per period or payment.
     * @param iterable<PitchSlot> $holds Only recurring periods with no active booking.
     */
    public static function summarize(Tenant $tenant, iterable $bookings, iterable $holds): array
    {
        $counts = ['attended' => 0, 'pending' => 0, 'no_show' => 0];
        $retained = $unbilled = $matches = 0;
        $value = $unbilledValue = $outstanding = $uncollected = BigDecimal::zero();

        foreach ($bookings as $booking) {
            $attendance = BookingAttendance::forBooking($booking, $tenant)->status;
            if ($attendance === null || $attendance === 'cancelled') {
                continue;
            }

            ++$counts[$attendance];
            if ($booking->status === 'cancelled') {
                // Kept deposits count as absence, not a second reservation of the slot.
                ++$retained;
                continue;
            }

            ++$matches;
            $value = $value->plus($booking->total_price);
            if ($attendance === 'no_show') {
                $uncollected = $uncollected->plus($booking->remaining_amount);
            } else {
                $outstanding = $outstanding->plus($booking->remaining_amount);
            }
        }

        foreach ($holds as $slot) {
            $attendance = BookingAttendance::forWeekly($slot, $slot->pitch->setRelation('tenant', $tenant))->status;
            ++$counts[$attendance];
            ++$unbilled;
            $unbilledValue = $unbilledValue->plus($slot->manual_price);
            if ($attendance === 'no_show') {
                $uncollected = $uncollected->plus($slot->manual_price);
            } else {
                $outstanding = $outstanding->plus($slot->manual_price);
            }
        }

        $precision = VenueMarkets::precision($tenant->currency);
        $amount = fn (BigDecimal $v) => $v->toScale($precision, RoundingMode::HalfUp)->toFloat();

        return [
            'booking_count' => $matches + $unbilled,
            'unbilled_recurring_count' => $unbilled,
            'booked_value' => $amount($value->plus($unbilledValue)),
            'outstanding_amount' => $amount($outstanding),
            'unbilled_recurring_value' => $amount($unbilledValue),
            'attended_count' => $counts['attended'],
            'attendance_pending_count' => $counts['pending'],
            'no_show_count' => $counts['no_show'],
            'retained_cancellation_count' => $retained,
            'no_show_uncollected_amount' => $amount($uncollected),
        ];
    }
}
