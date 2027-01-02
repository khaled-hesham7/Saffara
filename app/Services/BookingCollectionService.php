<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\RecurringSchedule;
use App\Models\User;
use App\Services\Documents\Receipt;
use App\Support\VenueMarkets;
use App\Support\VenueTime;
use Brick\Math\BigDecimal;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class BookingCollectionService
{
    /** One receipt per match, all or nothing if a week was released or already paid. */
    public function collect(User $actor, Booking|RecurringSchedule $target, array $items, string $key, ?string $notes): array
    {
        $tenant = $actor->tenant;
        abort_unless((int) $target->tenant_id === (int) $tenant->id, 404);
        $currency = $tenant->currency;
        $items = collect($items)->map(fn ($item) => [
            'date' => $item['date'] ?? null,
            'amount' => VenueMarkets::format($item['amount'], $currency),
        ])->sortBy('date')->values()->all();
        $request = [
            'type' => $target instanceof Booking ? 'booking' : 'recurring',
            'id' => $target->id, 'actor' => $actor->id, 'items' => $items, 'notes' => $notes,
        ];
        $keys = array_map(fn ($n) => $key.':'.$n, array_keys($items));

        return DB::transaction(function () use ($actor, $target, $tenant, $items, $keys, $request, $notes, $currency) {
            // Serialize requests for a key even when two operators selected different pitches.
            $tenant->newQuery()->whereKey($tenant->id)->lockForUpdate()->firstOrFail();
            $previous = Payment::where('tenant_id', $tenant->id)->whereIn('collection_key', $keys)
                ->orderBy('id')->lockForUpdate()->get();
            if ($previous->isNotEmpty()) {
                abort_unless($previous->count() === count($items)
                    && ($previous->first()->payload['collection'] ?? null) == $request, 409, 'Collection key already used.');

                return [$previous, false];
            }

            $pitch = Pitch::withTrashed()->where('tenant_id', $tenant->id)->lockForUpdate()->findOrFail($target->pitch_id);
            $payments = new Collection();
            $shift = ShiftService::openShiftId($actor, $tenant->id);
            foreach ($items as $i => $item) {
                if ($target instanceof RecurringSchedule) {
                    $booking = $this->occurrence($target, $pitch, $item['date'], $currency);
                } else {
                    $booking = $pitch->bookings()->where('tenant_id', $tenant->id)->lockForUpdate()->findOrFail($target->id);
                }
                abort_unless(in_array($booking->status, ['confirmed', 'completed'], true)
                    && ($booking->currency ?? $currency) === $currency, 409, 'Booking not eligible for collection.');

                $amount = BigDecimal::of($item['amount']);
                $paid = BigDecimal::of($booking->paid_amount)->plus($amount);
                if (!$amount->isPositive() || $paid->isGreaterThan($booking->total_price)
                    || $amount->isGreaterThan($booking->remaining_amount)) {
                    throw ValidationException::withMessages(['amount' => 'المبلغ أكبر من المتبقي على الحجز أو غير صالح.']);
                }

                $first = BigDecimal::of($booking->paid_amount)->isZero();
                if (!$first && $booking->booking_type === 'manual') {
                    $this->restoreMissingReceipt($booking, $currency);
                }
                $balance = BigDecimal::of($booking->total_price)->minus($paid);
                $booking->update([
                    'paid_amount' => (string) $paid,
                    'remaining_amount' => (string) $balance,
                    'deposit_amount' => $first && $booking->booking_type === 'manual' ? (string) $amount : $booking->deposit_amount,
                ]);
                $payments->push($booking->payments()->create([
                    'tenant_id' => $tenant->id, 'created_by_user_id' => $actor->id, 'shift_id' => $shift,
                    'collection_key' => $keys[$i], 'payment_code' => 'CASH-'.Str::ulid(),
                    'payment_type' => $first ? ($balance->isZero() ? 'full' : 'deposit') : 'remaining',
                    'amount' => (string) $amount, 'currency' => $currency, 'payment_method' => 'cash',
                    'status' => 'completed', 'paid_at' => now(), 'notes' => $notes,
                    'payload' => ['receipt_balance' => Receipt::postedBalance($booking)] + ($i === 0 ? ['collection' => $request] : []),
                ]));
            }

            return [$payments, true];
        }, 3);
    }

    /** The booking is locked. Older imports may have a paid balance but no (or only partial) receipts. */
    public function restoreMissingReceipt(Booking $booking, string $currency): void
    {
        $recorded = $booking->payments()->where('tenant_id', $booking->tenant_id)->where('currency', $currency)
            ->where('status', 'completed')
            ->where(fn ($q) => $q->where('payment_type', '!=', 'refund')->orWhereNotNull('booking_move_id'))
            ->lockForUpdate()->get(['amount', 'payment_type'])
            ->reduce(fn (BigDecimal $sum, Payment $payment) => $payment->payment_type === 'refund'
                ? $sum->minus($payment->amount) : $sum->plus($payment->amount), BigDecimal::zero());
        $missing = BigDecimal::of($booking->paid_amount)->minus($recorded);
        if (!$missing->isPositive()) {
            return;
        }

        // Follow the ledger migration: never attribute past cash to today's collector or shift.
        $booking->payments()->create([
            'tenant_id' => $booking->tenant_id, 'payment_code' => 'LEGACY-MANUAL-'.Str::ulid(),
            'payment_type' => $recorded->isZero() ? 'deposit' : 'remaining',
            'amount' => (string) $missing, 'currency' => $currency, 'payment_method' => 'cash',
            'status' => 'completed', 'paid_at' => $booking->created_at,
            'notes' => $booking->created_at
                ? 'تحصيل يدوي سابق؛ تاريخ التحصيل تقديري من وقت إنشاء الحجز.'
                : 'تحصيل يدوي سابق؛ تاريخ التحصيل غير معروف.',
        ]);
    }

    private function occurrence(RecurringSchedule $schedule, Pitch $pitch, string $date, string $currency): Booking
    {
        $schedule = $pitch->recurringSchedules()->where('tenant_id', $pitch->tenant_id)
            ->where('booking_type', 'manual')->lockForUpdate()->findOrFail($schedule->id);
        $slot = $pitch->slots()->where('date', $date)->where('recurring_schedule_id', $schedule->id)
            ->where('is_recurring', true)->where('status', 'booked')->lockForUpdate()->first();

        if (!$slot || $date > VenueTime::lastBookableDate($pitch->tenant)->toDateString()) {
            throw ValidationException::withMessages(['items' => "لا توجد فترة ثابتة محجوزة في $date."]);
        }
        $booking = $slot->bookings()->where('status', '!=', 'cancelled')->lockForUpdate()->first();
        if ($booking) {
            abort_unless((int) $booking->recurring_schedule_id === (int) $schedule->id
                && (int) $booking->tenant_id === (int) $pitch->tenant_id, 409);

            return $booking;
        }

        $customer = $slot->recurring_customer_name ?? $schedule->customer_name;

        return Booking::create([
            // The first collector materializes the booking, but did not necessarily reserve it.
            'created_by_actor' => $schedule->created_by_actor,
            'settles_at' => $slot->endsAt($pitch)->utc(),
            'receipt_details' => Receipt::snapshot($pitch, $slot, $customer),
            'pitch_slot_id' => $slot->id,
            'tenant_id' => $pitch->tenant_id, 'pitch_id' => $pitch->id, 'recurring_schedule_id' => $schedule->id,
            'booking_code' => 'WEEK-'.Str::random(14), 'booking_type' => 'manual', 'status' => 'confirmed',
            'user_id' => $schedule->user_id, 'customer_name' => $customer,
            'customer_phone' => $slot->recurring_customer_phone ?? $schedule->customer_phone, 'currency' => $currency,
            'unit_price' => $slot->manual_price, 'total_price' => $slot->manual_price,
            'paid_amount' => 0, 'remaining_amount' => $slot->manual_price, 'commission_amount' => 0,
        ]);
    }
}
