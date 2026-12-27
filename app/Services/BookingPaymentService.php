<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use Brick\Math\BigDecimal;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class BookingPaymentService
{
    public function __construct(private BookingService $bookings)
    {
    }

    /** A submitted reference is an unverified claim, not a posted receipt. */
    public function submit(Booking $booking, User $player, string $method, string $reference): Payment
    {
        return DB::transaction(function () use ($booking, $player, $method, $reference) {
            [$tenant, $pitch, $slot, $booking] = $this->lockBooking($booking);
            $this->authorizePlayer($booking, $player);
            $existing = $booking->payments()->where('payment_type', '!=', 'refund')
                ->where('payment_method', '!=', 'cash')->lockForUpdate()->first();
            if ($existing) {
                abort_unless($existing->payment_method === $method
                    && ($existing->payload['submitted_reference'] ?? null) === $reference, 409, 'Payment already submitted.');

                return $existing;
            }

            abort_unless($this->canConfirm($tenant, $pitch, $slot, $booking), 409, 'Checkout expired or unavailable.');
            $amount = BigDecimal::of($booking->deposit_amount);
            abort_unless($amount->isPositive() && $amount->isLessThanOrEqualTo($booking->total_price), 409);

            // Allow time for one manual review. Retrying the request never renews the hold.
            $start = $pitch->slotStartsAt($slot->date, $slot->start_time);
            $slot->update(['locked_until' => now()->addMinutes(30)->min($start->utc())]);

            return $booking->payments()->create([
                'tenant_id' => $tenant->id, 'payment_code' => 'WEB-'.Str::ulid(),
                'amount' => (string) $amount, 'currency' => $booking->currency,
                'payment_type' => $amount->isEqualTo($booking->total_price) ? 'full' : 'deposit',
                'payment_method' => $method, 'status' => 'pending',
                'payload' => ['submitted_reference' => $reference, 'submitted_by' => $player->id],
            ]);
        }, 3);
    }

    public function cancel(Booking $booking, User $player, string $reason): Booking
    {
        return DB::transaction(function () use ($booking, $player, $reason) {
            [, $pitch, $slot, $booking] = $this->lockBooking($booking);
            $this->authorizePlayer($booking, $player);
            abort_unless(in_array($booking->status, ['pending_payment', 'confirmed'], true)
                && $pitch->slotStartsAt($slot->date, $slot->start_time)->isFuture(), 409, 'Booking cannot be cancelled.');
            abort_if($booking->payments()->where('payment_method', 'cash')->where('status', 'completed')->exists(),
                409, 'Contact the venue to return cash.');

            if ($booking->status === 'pending_payment') {
                $this->releaseCheckout($booking, $slot, $reason);
            } else {
                // Never accept a player-supplied override of the venue's cancellation deadline.
                $this->bookings->cancelBooking($booking, $reason, $player);
            }

            return $booking->refresh();
        }, 3);
    }

    /** Post only audited external transfers. A late payment must not displace a new booking. */
    public function review(Payment $claim, User $admin, ?string $reference, ?string $reason = null): Payment
    {
        try {
            return DB::transaction(function () use ($claim, $admin, $reference, $reason) {
                [$tenant, $pitch, $slot, $booking] = $this->lockBooking($claim->booking()->firstOrFail());
                $payment = $booking->payments()->where('tenant_id', $tenant->id)
                    ->where('payment_method', '!=', 'cash')->lockForUpdate()->findOrFail($claim->id);
                abort_if($admin->status !== 'active' || $admin->id === $booking->user_id
                    || $admin->id === $tenant->owner_id, 403);
                abort_unless($payment->status === 'pending', 409, 'Payment already reviewed.');
                $refund = $payment->payment_type === 'refund';
                $amount = BigDecimal::of($payment->amount);
                abort_unless($payment->currency === ($booking->currency ?? $tenant->currency) && $amount->isPositive(), 409);
                $audit = ['reviewed_by' => $admin->id, 'reviewed_at' => now()->toIso8601String()];

                if ($refund) {
                    abort_unless($reference !== null && $booking->status === 'cancelled', 409, 'Refund must be settled.');
                    $this->assertRefundCovered($booking, $payment);
                } else {
                    abort_unless(in_array($booking->status, ['pending_payment', 'cancelled'], true)
                        && BigDecimal::of($booking->paid_amount)->isZero() && $amount->isEqualTo($booking->deposit_amount)
                        && $amount->isLessThanOrEqualTo($booking->total_price), 409);
                    if ($reference === null) {
                        $payment->update(['status' => 'failed', 'payload' => ($payment->payload ?? []) + $audit + ['rejection_reason' => $reason]]);
                        $this->releaseCheckout($booking, $slot, 'رفض إثبات الدفع.');

                        return $payment;
                    }
                    abort_unless($reference === ($payment->payload['submitted_reference'] ?? null),
                        422, 'Reference does not match the submitted transfer.');

                    if ($this->canConfirm($tenant, $pitch, $slot, $booking)) {
                        $booking->update([
                            'status' => 'confirmed', 'paid_amount' => $payment->amount,
                            'remaining_amount' => (string) BigDecimal::of($booking->total_price)->minus($amount),
                        ]);
                        $slot->markBooked();
                    } else {
                        $this->releaseCheckout($booking, $slot, 'انتهت مهلة التأكيد قبل مراجعة التحويل.');
                        $booking->update(['paid_amount' => $payment->amount]);
                        $booking->payments()->create([
                            'tenant_id' => $tenant->id, 'payment_code' => 'REF-'.Str::ulid(),
                            'amount' => $payment->amount, 'currency' => $payment->currency,
                            'payment_type' => 'refund', 'payment_method' => $payment->payment_method,
                            'status' => 'pending', 'notes' => 'تحويل تم تأكيده بعد إلغاء الحجز أو انتهاء المهلة.',
                        ]);
                    }
                }

                TransferReference::record($reference, $refund ? 'outgoing' : 'incoming');
                $payment->update([
                    'status' => 'completed', 'transaction_id' => $reference, 'paid_at' => now(),
                    'payload' => ($payment->payload ?? []) + $audit,
                ]);

                return $payment;
            }, 3);
        } catch (UniqueConstraintViolationException) {
            abort(409, 'This transaction has already been posted.');
        }
    }

    private function assertRefundCovered(Booking $booking, Payment $refund): void
    {
        // The booking lock serializes approvals. Never pay out a legacy balance
        // without a posted receipt on the same rail, or refund that receipt twice.
        $ledger = $booking->payments()->where('tenant_id', $booking->tenant_id)
            ->where('currency', $refund->currency)->where('payment_method', $refund->payment_method)
            ->where('status', 'completed')->where('paid_at', '<=', now())->lockForUpdate()->get();
        $available = BigDecimal::zero();
        foreach ($ledger as $entry) {
            $available = $entry->payment_type === 'refund'
                ? $available->minus($entry->amount)
                : $available->plus($entry->amount);
        }
        abort_if($available->isLessThan($refund->amount), 409, 'Refund exceeds verified receipts.');
    }

    private function lockBooking(Booking $record): array
    {
        $tenant = Tenant::withTrashed()->lockForUpdate()->findOrFail($record->tenant_id);
        $pitch = Pitch::withTrashed()->where('tenant_id', $tenant->id)->lockForUpdate()->findOrFail($record->pitch_id);
        $slot = PitchSlot::withTrashed()->where('pitch_id', $pitch->id)->lockForUpdate()->findOrFail($record->pitch_slot_id);
        $booking = $slot->bookings()->where('tenant_id', $tenant->id)->where('pitch_id', $pitch->id)
            ->where('booking_type', 'online')->lockForUpdate()->findOrFail($record->id);

        return [$tenant, $pitch->setRelation('tenant', $tenant), $slot, $booking];
    }

    private function authorizePlayer(Booking $booking, User $player): void
    {
        abort_unless($player->status === 'active', 403);
        abort_unless($booking->user_id === $player->id, 404);
    }

    private function canConfirm(Tenant $tenant, Pitch $pitch, PitchSlot $slot, Booking $booking): bool
    {
        return $booking->status === 'pending_payment' && $slot->locked_by_user_id === $booking->user_id
            && $booking->recurring_schedule_id === null && $slot->recurring_schedule_id === null
            && $slot->isLocked() && !$slot->trashed() && !$slot->is_recurring
            && in_array($slot->status, ['available', 'blocked_manual'], true)
            && !$tenant->trashed() && $tenant->isOperational() && !$pitch->trashed() && $pitch->status === 'active'
            && ($pitch->slotGrid($slot->date)[$slot->start_time] ?? null) === $slot->end_time
            && $pitch->slotStartsAt($slot->date, $slot->start_time)->isFuture();
    }

    private function releaseCheckout(Booking $booking, PitchSlot $slot, string $reason): void
    {
        if ($booking->status !== 'pending_payment') {
            return;
        }

        $booking->update([
            'status' => 'cancelled', 'cancelled_at' => now(), 'cancellation_reason' => $reason, 'remaining_amount' => 0,
        ]);
        if ($slot->locked_by_user_id === $booking->user_id) {
            $slot->update(['locked_by_user_id' => null, 'locked_until' => null]);
        }
    }
}
