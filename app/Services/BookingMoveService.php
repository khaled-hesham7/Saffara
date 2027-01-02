<?php

namespace App\Services;

use App\Http\Resources\BookingPeriods;
use App\Models\Booking;
use App\Models\BookingMove;
use App\Models\PitchSlot;
use App\Models\User;
use App\Services\Documents\Receipt;
use App\Support\ActionActor;
use App\Support\VenueMarkets;
use Brick\Math\BigDecimal;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class BookingMoveService
{
    public function __construct(
        private PitchSlotService $inventory,
        private OnlinePaymentPolicy $policy,
        private BookingCollectionService $collections,
    ) {}

    /** Keep the booking and ledger IDs. A failed selection rolls the old periods back too. */
    public function move(User $actor, Booking $original, array $data): array
    {
        abort_unless($original->tenant_id === $actor->tenant_id, 404);

        return DB::transaction(function () use ($actor, $original, $data) {
            $tenant = $actor->tenant()->lockForUpdate()->firstOrFail();
            $shift = ShiftService::openShiftId($actor, $tenant->id);
            $actor = $actor->fresh();
            $owner = $actor->hasRole('tenant_owner');
            abort_unless($actor->status === 'active' && ($owner || $actor->can('bookings.move')), 403);
            $ids = array_map('intval', $data['slot_ids']);
            $anchor = PitchSlot::whereHas('pitch', fn ($q) => $q->where('tenant_id', $tenant->id))
                ->findOrFail($ids[0]);
            $pitches = $tenant->pitches()->withTrashed()->whereKey([$original->pitch_id, $anchor->pitch_id])
                ->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $source = $pitches->get($original->pitch_id);
            abort_unless($source && $pitches->has($anchor->pitch_id), 404);
            $source->setRelation('tenant', $tenant);
            $booking = $tenant->bookings()->lockForUpdate()->findOrFail($original->id);
            $currency = $tenant->currency;
            abort_unless($booking->status === 'confirmed' && $booking->pitch_id === $source->id
                && $booking->pitch_slot_id === $original->pitch_slot_id && ($booking->currency ?? $currency) === $currency,
                409, 'الحجز غير مؤكد أو تغيّر. حدّث البيانات أولًا.');

            $periods = $booking->periods()->where('pitch_slots.pitch_id', $source->id)
                ->reorder('pitch_slots.id')->lockForUpdate()->get();
            $first = $periods->find($booking->pitch_slot_id);
            abort_unless($first && $periods->count() === $booking->period_count
                && $booking->items->count() === $booking->period_count
                && $booking->items->first()->pitch_slot_id === $first->id
                && $periods->every(fn ($slot) => $slot->status === 'booked'
                    && $slot->is_recurring === ($booking->recurring_schedule_id !== null)
                    && $slot->recurring_schedule_id === $booking->recurring_schedule_id),
                409, 'بيانات الحجز غير مكتملة.');
            if (!$first->startsAt($source)->isFuture() || $booking->settles_at?->lte(now())) {
                throw ValidationException::withMessages(['booking' => 'لا يمكن نقل حجز بدأت أول فترة منه.']);
            }
            if (count($ids) === $periods->count() && !array_diff($periods->modelKeys(), $ids)) {
                throw ValidationException::withMessages(['slot_ids' => 'اختار موعدًا أو ملعبًا مختلفًا.']);
            }

            $online = $booking->booking_type === 'online';
            if ($booking->recurring_schedule_id) {
                abort_unless($owner || $actor->can('recurring.release_single'), 403);
                // This occurrence becomes standalone. Generation must not reclaim its old date.
                DB::table('recurring_schedule_exceptions')->insertOrIgnore([
                    'recurring_schedule_id' => $booking->recurring_schedule_id, 'date' => $first->date->toDateString(),
                ]);
            }
            $previous = Receipt::bookingSnapshot($booking, $source, $first);
            // Reusing some of the original periods is valid, e.g. 18–20 becomes 19–21.
            $booking->periods()->detach();
            foreach ($periods as $slot) {
                $this->inventory->releaseReservation($slot);
            }
            $selection = BookingSelection::select($anchor, $ids, $online, lock: true);
            abort_unless($selection->pitch->tenant_id === $tenant->id, 404);
            $total = $selection->total();
            $paid = BigDecimal::of($booking->paid_amount);
            $applied = BigDecimal::min($paid, $total);
            $excess = $paid->minus($applied);
            $fee = $online ? $selection->quote($this->policy)['commission_amount'] : '0';
            if (!$online && $paid->isPositive()) {
                $this->collections->restoreMissingReceipt($booking, $currency);
            }
            $ledger = $booking->payments()->where('tenant_id', $tenant->id)->where('currency', $currency)
                ->orderBy('id')->lockForUpdate()->get(['id', 'status', 'payment_method', 'payment_type', 'amount', 'paid_at']);
            $cash = $online ? BigDecimal::of($booking->cashBalance()) : $paid;
            abort_if($cash->isNegative() || $cash->isGreaterThan($paid), 409, 'رصيد التحصيل النقدي غير متطابق.');
            $cashRefund = BigDecimal::min($cash, $excess);
            $transferRefund = $excess->minus($cashRefund);
            if ($online) {
                $this->checkOnlineBalance($ledger, $paid->minus($cash), $transferRefund, $fee);
            }

            $format = fn ($value) => VenueMarkets::format((string) $value, $currency);
            $summary = [
                'currency' => $currency, 'previous_pitch_id' => $source->id,
                'previous_slot_ids' => $previous['periods']['slot_ids'],
                'previous_total' => $format($booking->total_price), 'new_total' => $format($total),
                'price_difference' => $format($total->minus($booking->total_price)),
                'previous_paid' => $format($paid), 'remaining_amount' => $format($total->minus($applied)),
                'refund_due' => $format($excess), 'cash_refund' => $format($cashRefund),
                'online_refund' => $format($transferRefund),
            ];
            if ((isset($data['expected_total']) && !$total->isEqualTo($data['expected_total']))
                || !$excess->isEqualTo($data['refund_excess'] ?? 0)) {
                throw new HttpResponseException(response()->json([
                    'success' => false, 'code' => 'move_price_confirmation_required',
                    'message' => 'راجع سعر الحجز الجديد وأكّد مبلغ الرد بالضبط قبل النقل.', 'data' => $summary,
                ], 409));
            }
            abort_if($excess->isPositive() && !$owner && !$actor->can('bookings.cancel'), 403);

            $cashBalance = $cashRefund->isPositive() ? Receipt::cashRefundBalance($booking, (string) $cashRefund) : null;
            $booking->update($selection->bookingAttributes() + [
                'recurring_schedule_id' => null,
                'total_price' => (string) $total, 'commission_amount' => $fee,
                'paid_amount' => (string) $applied, 'remaining_amount' => (string) $total->minus($applied),
                'deposit_amount' => (string) BigDecimal::min($booking->deposit_amount, $applied),
                'receipt_details' => Receipt::snapshot($selection->pitch, $selection->slots->first(), $previous['receipt_details']['customer_name']),
            ]);
            $selection->attachPeriods($booking);
            foreach ($selection->slots as $slot) {
                $slot->markBooked();
            }
            $move = BookingMove::create([
                'booking_id' => $booking->id, 'last_payment_id' => $ledger->last()?->id,
                'previous' => $previous, 'actor' => ActionActor::snapshot($actor, $shift), 'reason' => $data['reason'] ?? null,
                'destination' => ['pitch_id' => $booking->pitch_id, 'commission_amount' => $fee,
                    'periods' => BookingPeriods::summary($selection->items, $currency)] + $summary,
            ]);
            $refunds = [];
            if ($cashRefund->isPositive()) {
                $refunds[] = $this->refund($move, $booking, 'cash', $summary['cash_refund'], $cashBalance);
            }
            if ($transferRefund->isPositive()) {
                $method = $ledger->first(fn ($p) => $p->status === 'completed' && $p->payment_method !== 'cash'
                    && $p->payment_type !== 'refund')->payment_method;
                $refunds[] = $this->refund($move, $booking, $method, $summary['online_refund']);
            }

            return [$booking->fresh(['items']), ['id' => $move->id, 'refunds' => $refunds] + $summary];
        }, 3);
    }

    /** Cash cannot cover an increased platform commission. Pending refunds are already reserved. */
    private function checkOnlineBalance(iterable $ledger, BigDecimal $online, BigDecimal $refund, string $fee): void
    {
        $held = BigDecimal::zero();
        foreach ($ledger as $payment) {
            if ($payment->payment_method === 'cash') {
                continue;
            }
            if ($payment->payment_type === 'refund' && in_array($payment->status, ['pending', 'completed'], true)) {
                $held = $held->minus($payment->amount);
            } elseif ($payment->status === 'completed' && $payment->paid_at?->lte(now())) {
                $held = $held->plus($payment->amount);
            }
        }
        abort_unless($online->isEqualTo($held) && $held->minus($refund)->isPositive()
            && $held->minus($refund)->isGreaterThanOrEqualTo($fee), 409, 'العربون الإلكتروني المؤكد لا يغطي عمولة الحجز الجديد.');
    }

    private function refund(BookingMove $move, Booking $booking, string $method, string $amount, ?array $balance = null): array
    {
        $cash = $method === 'cash';
        $payment = $booking->payments()->create([
            'booking_move_id' => $move->id, 'tenant_id' => $booking->tenant_id,
            'created_by_user_id' => $move->actor['id'], 'shift_id' => $cash ? $move->actor['shift_id'] : null,
            'payment_type' => 'refund', 'payment_code' => 'REF-'.Str::ulid(), 'payment_method' => $method,
            'currency' => $booking->currency, 'amount' => $amount, 'status' => $cash ? 'completed' : 'pending',
            'notes' => 'رد فرق سعر نقل الحجز', 'paid_at' => $cash ? now() : null,
            'payload' => $cash ? ['receipt_balance' => $balance] : null,
        ]);
        MockBookingGateway::settleRefundIfMock($booking, $payment);

        return $payment->only(['id', 'payment_method', 'status']) + ['amount' => $amount];
    }
}
