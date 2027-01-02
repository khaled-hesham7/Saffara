<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Support\VenueMarkets;
use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;
use Carbon\CarbonInterface;

/** One contact at one venue, not a platform-wide player account. */
final class CustomerSummary
{
    private array $counts = ['attended' => 0, 'no_show' => 0, 'cancelled' => 0, 'pending' => 0];
    private int $retained = 0;
    private int $weekly = 0;
    private ?string $name = null;
    private ?CarbonInterface $contactAt = null;
    private ?CarbonInterface $last = null;
    private ?CarbonInterface $next = null;
    private BigDecimal $receipts;
    private BigDecimal $refunds;
    private BigDecimal $pendingRefunds;

    public function __construct(private Tenant $tenant, private string $phone)
    {
        $this->receipts = $this->refunds = $this->pendingRefunds = BigDecimal::zero();
    }

    public function addBooking(Booking $booking): void
    {
        $status = BookingAttendance::forBooking($booking, $this->tenant)->status;
        $this->contact($booking->customer_name, $booking->created_at);
        ++$this->counts[$status];
        if ($booking->status === 'cancelled') {
            $this->retained += (int) ($status === 'no_show');
        } else {
            $this->visit($booking->slot, $booking->pitch);
        }
    }

    public function addHold(PitchSlot $slot): void
    {
        $pitch = $slot->pitch->setRelation('tenant', $this->tenant);
        $this->contact($slot->recurring_customer_name, $slot->reserved_at);
        ++$this->counts[BookingAttendance::forWeekly($slot, $pitch)->status];
        $this->visit($slot, $pitch);
    }

    public function addSchedule(?string $name, ?CarbonInterface $updated): void
    {
        $this->contact($name, $updated);
        ++$this->weekly;
    }

    public function addMoney(string $type, string $status, string $amount): void
    {
        if ($type !== 'refund') {
            $this->receipts = $this->receipts->plus($amount);
        } elseif ($status === 'pending') {
            $this->pendingRefunds = $this->pendingRefunds->plus($amount);
        } else {
            $this->refunds = $this->refunds->plus($amount);
        }
    }

    private function contact(?string $name, ?CarbonInterface $date): void
    {
        if ($name && (!$this->contactAt || $date?->gte($this->contactAt))) {
            $this->name = $name;
            $this->contactAt = $date;
        }
    }

    private function visit(PitchSlot $slot, Pitch $pitch): void
    {
        $start = $slot->startsAt($pitch->setRelation('tenant', $this->tenant));
        if ($start->isFuture()) {
            if (!$this->next || $start->lt($this->next)) {
                $this->next = $start;
            }
        } elseif (!$this->last || $start->gt($this->last)) {
            $this->last = $start;
        }
    }

    public function fields(): array
    {
        $decided = $this->counts['attended'] + $this->counts['no_show'];
        $precision = VenueMarkets::precision($this->tenant->currency);
        $money = fn (BigDecimal $amount) => (string) $amount->toScale($precision, RoundingMode::HalfUp);

        return [
            'customer_name' => $this->name, 'customer_phone' => $this->phone,
            'booking_count' => array_sum($this->counts),
            'attended_count' => $this->counts['attended'], 'no_show_count' => $this->counts['no_show'],
            'cancelled_count' => $this->counts['cancelled'], 'retained_cancellation_count' => $this->retained,
            'attendance_pending_count' => $this->counts['pending'],
            'no_show_percentage' => $decided ? round(100 * $this->counts['no_show'] / $decided, 2) : null,
            'currency' => $this->tenant->currency,
            'paid_amount' => $money($this->receipts), 'refunded_amount' => $money($this->refunds),
            'pending_refund_amount' => $money($this->pendingRefunds),
            'net_paid_amount' => $money($this->receipts->minus($this->refunds)),
            'last_booking_at' => $this->last?->toIso8601String(),
            'next_booking_at' => $this->next?->toIso8601String(),
            'has_active_recurring' => $this->weekly > 0, 'active_recurring_count' => $this->weekly,
        ];
    }
}
