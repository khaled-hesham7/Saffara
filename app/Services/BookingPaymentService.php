<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\BookingMove;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use App\Services\Documents\Receipt;
use Brick\Math\BigDecimal;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class BookingPaymentService
{
    public function __construct(private BookingService $bookings, private PitchSlotService $inventory)
    {
    }

    public static function paymentMethods(): array
    {
        $methods = ['instapay', 'bank_transfer', 'vodafone_cash'];
        if (MockBookingGateway::enabled()) {
            $methods[] = MockBookingGateway::METHOD;
        }

        return $methods;
    }

    /** Real transfers remain unverified claims. Only the test gateway posts synchronously. */
    public function submit(Booking $booking, User $player, string $method, ?string $reference = null): Payment
    {
        $mock = $method === MockBookingGateway::METHOD;
        abort_unless(in_array($method, self::paymentMethods(), true), 422, 'Unsupported payment method.');
        abort_unless($mock ? $reference === null : filled($reference), 422, 'Invalid payment reference.');

        return DB::transaction(function () use ($booking, $player, $method, $reference, $mock) {
            [$tenant, $pitch, $slots, $booking] = $this->lockBooking($booking);
            $this->authorizePlayer($booking, $player);
            $existing = $booking->payments()->where('payment_type', '!=', 'refund')
                ->where('payment_method', '!=', 'cash')->lockForUpdate()->first();
            if ($existing) {
                $sameRequest = $mock
                    ? $existing->status === 'completed' && $booking->status === 'confirmed'
                    : ($existing->payload['submitted_reference'] ?? null) === $reference;
                abort_unless($existing->payment_method === $method && $sameRequest, 409, 'Payment already submitted.');

                return $existing;
            }

            abort_unless($this->canConfirm($tenant, $pitch, $slots, $booking), 409, 'Checkout expired or unavailable.');
            $amount = BigDecimal::of($booking->deposit_amount);
            abort_unless($amount->isPositive() && $amount->isLessThanOrEqualTo($booking->total_price), 409);
            $attributes = [
                'tenant_id' => $tenant->id, 'payment_code' => ($mock ? 'MOCK-' : 'WEB-').Str::ulid(),
                'amount' => (string) $amount, 'currency' => $booking->currency,
                'payment_type' => $amount->isEqualTo($booking->total_price) ? 'full' : 'deposit',
                'payment_method' => $method,
            ];
            if ($mock) {
                abort_unless($booking->currency === $tenant->currency && BigDecimal::of($booking->paid_amount)->isZero()
                    && $amount->isGreaterThanOrEqualTo($booking->commission_amount), 409, 'Invalid checkout balance.');
                $this->confirmBooking($booking, $slots, $amount);

                return $booking->payments()->create($attributes + MockBookingGateway::settlement(Receipt::balance($booking), $player->id));
            }

            // Allow time for one manual review. Retrying the request never renews the hold.
            $first = $slots->get($booking->pitch_slot_id);
            $start = $first->startsAt($pitch);
            PitchSlot::whereKey($slots->modelKeys())->update(['locked_until' => now()->addMinutes(30)->min($start->utc())]);

            return $booking->payments()->create($attributes + [
                'status' => 'pending',
                'payload' => ['submitted_reference' => $reference, 'submitted_by' => $player->id],
            ]);
        }, 3);
    }

    public function cancel(Booking $booking, User $player, string $reason): Booking
    {
        return DB::transaction(function () use ($booking, $player, $reason) {
            [, $pitch, $slots, $booking] = $this->lockBooking($booking);
            $this->authorizePlayer($booking, $player);
            $first = $slots->get($booking->pitch_slot_id);
            abort_unless($first && in_array($booking->status, ['pending_payment', 'confirmed'], true)
                && $first->startsAt($pitch)->isFuture(), 409, 'Booking cannot be cancelled.');
            abort_if((float) $booking->cashBalance() > 0,
                409, 'Contact the venue to return cash.');

            if ($booking->status === 'pending_payment') {
                $this->inventory->releaseCheckout($booking, $slots, $reason, $player);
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
                [$tenant, $pitch, $slots, $booking] = $this->lockBooking($claim->booking()->firstOrFail());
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
                    $adjustment = $payment->booking_move_id !== null && BookingMove::whereKey($payment->booking_move_id)
                        ->where('booking_id', $booking->id)->exists();
                    abort_unless($reference !== null && ($booking->status === 'cancelled' || $adjustment),
                        409, 'Refund must be settled.');
                    $this->assertRefundCovered($booking, $payment);
                    $audit['receipt_balance'] = Receipt::postedBalance($booking, $payment);
                    if ($adjustment) {
                        $audit['receipt_booking'] = Receipt::bookingSnapshot($booking, $pitch, $slots->get($booking->pitch_slot_id));
                    }
                } else {
                    abort_unless(in_array($booking->status, ['pending_payment', 'cancelled'], true)
                        && BigDecimal::of($booking->paid_amount)->isZero() && $amount->isEqualTo($booking->deposit_amount)
                        && $amount->isLessThanOrEqualTo($booking->total_price), 409);
                    if ($reference === null) {
                        $payment->update(['status' => 'failed', 'payload' => ($payment->payload ?? []) + $audit + ['rejection_reason' => $reason]]);
                        $this->inventory->releaseCheckout($booking, $slots, 'رفض إثبات الدفع.', $admin);

                        return $payment;
                    }
                    abort_unless($reference === ($payment->payload['submitted_reference'] ?? null),
                        422, 'Reference does not match the submitted transfer.');

                    if ($this->canConfirm($tenant, $pitch, $slots, $booking)) {
                        $this->confirmBooking($booking, $slots, $amount);
                    } else {
                        $this->inventory->releaseCheckout($booking, $slots, 'انتهت مهلة التأكيد قبل مراجعة التحويل.');
                        $booking->update(['paid_amount' => $payment->amount]);
                        $booking->payments()->create([
                            'tenant_id' => $tenant->id, 'payment_code' => 'REF-'.Str::ulid(),
                            'amount' => $payment->amount, 'currency' => $payment->currency,
                            'payment_type' => 'refund', 'payment_method' => $payment->payment_method,
                            'status' => 'pending', 'notes' => 'تحويل تم تأكيده بعد إلغاء الحجز أو انتهاء المهلة.',
                        ]);
                    }
                    // A late transfer and a normal confirmation followed by a cancellation
                    // can have exactly the same timestamp, but very different balances.
                    $audit['receipt_balance'] = Receipt::balance($booking);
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

    private function confirmBooking(Booking $booking, Collection $slots, BigDecimal $amount): void
    {
        $booking->update([
            'status' => 'confirmed', 'paid_amount' => (string) $amount,
            'remaining_amount' => (string) BigDecimal::of($booking->total_price)->minus($amount),
        ]);
        foreach ($slots as $slot) {
            $slot->markBooked();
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
        // Lock in ID order, not play order. The primary ID is the first period in play order.
        $slots = $record->periods()->withTrashed()->where('pitch_slots.pitch_id', $pitch->id)
            ->reorder('pitch_slots.id')->lockForUpdate()->get()->keyBy('id');
        $booking = Booking::where('tenant_id', $tenant->id)->where('pitch_id', $pitch->id)
            ->where('booking_type', 'online')->lockForUpdate()->findOrFail($record->id);

        return [$tenant, $pitch->setRelation('tenant', $tenant), $slots, $booking];
    }

    private function authorizePlayer(Booking $booking, User $player): void
    {
        abort_unless($player->status === 'active', 403);
        abort_unless($booking->user_id === $player->id, 404);
    }

    private function canConfirm(Tenant $tenant, Pitch $pitch, Collection $slots, Booking $booking): bool
    {
        $first = $slots->get($booking->pitch_slot_id);
        if (!$first || $slots->count() !== $booking->period_count || $booking->status !== 'pending_payment'
            || $booking->recurring_schedule_id !== null || $tenant->trashed() || !$tenant->isOperational()
            || $pitch->trashed() || $pitch->status !== 'active') {
            return false;
        }

        $grid = $pitch->slotGrid($first->date);

        return $slots->every(fn (PitchSlot $slot) => $slot->locked_by_user_id === $booking->user_id
            && $slot->recurring_schedule_id === null && $slot->isLocked() && !$slot->trashed() && !$slot->is_recurring
            && in_array($slot->status, ['available', 'blocked_manual'], true)
            && $slot->date->isSameDay($first->date)
            && $slot->date->toDateString() === $slot->pivot->slot_date
            && $slot->start_time === $slot->pivot->slot_start && $slot->end_time === $slot->pivot->slot_end
            && ($grid[$slot->start_time] ?? null) === $slot->end_time
            && $slot->startsAt($pitch)->isFuture());
    }
}
