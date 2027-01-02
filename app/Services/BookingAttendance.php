<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Support\VenueTime;
use Brick\Math\BigDecimal;
use Carbon\CarbonInterface;

/** A live payment-based classification. Never change slot availability or post money here. */
final readonly class BookingAttendance
{
    private const ALWAYS_OPEN_GRACE_HOURS = 12;

    private function __construct(public ?string $status, private ?CarbonInterface $deadline = null) {}

    public function fields(): array
    {
        return [
            'attendance_status' => $this->status,
            'attendance_deadline' => $this->deadline?->toIso8601String(),
        ];
    }

    public static function forBooking(Booking $booking, Tenant $tenant): self
    {
        if ($booking->status === 'pending_payment') {
            return new self(null);
        }

        $paid = BigDecimal::of($booking->paid_amount);
        if ($booking->status === 'cancelled') {
            // Cancellation zeroes the remaining balance even if nothing was paid.
            // An online refund awaiting review is not money retained by the venue.
            if (!$paid->isPositive()) {
                return new self('cancelled');
            }
            $refunding = $booking->has_refund ?? $booking->refundEntries()->where('tenant_id', $tenant->id)->exists();

            return new self($refunding ? 'cancelled' : 'no_show');
        }

        if ($paid->isGreaterThanOrEqualTo($booking->total_price)) {
            return new self('attended');
        }

        $pitch = $booking->pitch;
        $slot = $booking->slot;
        if (!$pitch || !$slot || $pitch->tenant_id !== $tenant->id || $slot->pitch_id !== $pitch->id) {
            return new self('pending');
        }

        $pitch->setRelation('tenant', $tenant);

        return self::unpaid($slot, $pitch, $booking->settlementTime($tenant));
    }

    /** Weekly holds have no booking row before the first collection. */
    public static function forWeekly(PitchSlot $slot, Pitch $pitch): self
    {
        if (BigDecimal::of($slot->manual_price)->isZero()) {
            return new self('attended');
        }

        return self::unpaid($slot, $pitch, $slot->endsAt($pitch));
    }

    private static function unpaid(PitchSlot $slot, Pitch $pitch, CarbonInterface $end): self
    {
        $hours = $slot->operatingHours($pitch);
        if ($hours['closed']) {
            // A legacy slot without published hours can predate a later holiday.
            $hours = $pitch->weekdayHours($slot->date->dayOfWeek);
            if ($hours['closed']) {
                $hours = $pitch->weekdayHours();
            }
        }

        $open = $hours['opening_time'];
        $close = $hours['closing_time'];
        if (VenueTime::minute($open) === VenueTime::minute($close)) {
            // Twelve elapsed hours, even when the local clock jumps during the grace period.
            $deadline = $end->copy()->utc()->addHours(self::ALWAYS_OPEN_GRACE_HOURS);
        } else {
            // Anchor the close to the operating date, not the calendar date of the last slot.
            $deadline = $pitch->slotEndsAt($slot->date, $open, $close, $hours)->max($end);
        }

        $deadline = $deadline->copy()->setTimezone(VenueTime::timezone($pitch->tenant));

        return new self(now()->gte($deadline) ? 'no_show' : 'pending', $deadline);
    }
}
