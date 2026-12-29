<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\Pitch;
use App\Models\PitchPricingRule;
use App\Models\PitchSlot;
use App\Models\RecurringSchedule;
use App\Models\User;
use App\Support\VenueTime;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class PitchSlotService
{
    /** Fill missing inventory only. A healthy pitch needs just one new day at rollover. */
    public function syncBookingWindow(Pitch $pitch): int
    {
        return DB::transaction(function () use ($pitch) {
            $pitch = Pitch::active()->whereKey($pitch->id)->lockForUpdate()->first();
            if (!$pitch) {
                return 0;
            }

            $today = VenueTime::now($pitch->tenant)->startOfDay();
            $last = VenueTime::lastBookableDate($pitch->tenant);
            $grid = $pitch->nominalSlotGrid();
            $counts = $pitch->slots()->whereBetween('date', [$today->toDateString(), $last->toDateString()])
                ->whereIn('start_time', array_keys($grid))
                ->selectRaw('date, count(*) as total')->groupBy('date')->toBase()->pluck('total', 'date');

            $created = 0;
            for ($day = $today; $day->lte($last); $day->addDay()->startOfDay()) {
                if ($counts->get($day->toDateString(), 0) < count($grid)) {
                    $created += $this->generateDay($pitch, $day);
                }
            }

            return $created;
        }, 3);
    }

    private function generateDay(Pitch $pitch, CarbonInterface $day, bool $upcomingOnly = false): int
    {
        $date = $day->toDateString();
        $rules = $this->pricingRules($pitch, $day->dayOfWeek);
        $schedules = $pitch->recurringSchedules()->where('day_of_week', $day->dayOfWeek)
            ->where('status', 'active')->where('start_date', '<=', $date)
            ->where(fn ($query) => $query->whereNull('end_date')->orWhere('end_date', '>=', $date))
            ->whereNotExists(function ($query) use ($date) {
                $query->selectRaw('1')->from('recurring_schedule_exceptions')
                    ->whereColumn('recurring_schedule_id', 'recurring_schedules.id')
                    ->where('date', $date);
            })->get()->keyBy('start_time');

        // Insert the ordinary hours in one batch under the pitch lock. Never overwrite
        // a price override, block, checkout lock or booking on an existing hour.
        $existing = $pitch->slots()->withTrashed()->where('date', $date)->get()->keyBy('start_time');
        $rows = [];
        $now = now();
        // Rebuilding a partially elapsed day must not invent historical slots. If
        // the previous grid has a session in progress, let it finish first.
        $upcomingOnly = $upcomingOnly || ($day->isSameDay(VenueTime::now($pitch->tenant)) && $existing->isNotEmpty());
        $resumeAt = $now;
        if ($upcomingOnly && $day->lte($now)) {
            foreach ($existing as $slot) {
                if (!$slot->trashed() && $pitch->slotStartsAt($day, $slot->start_time)->lte($now)) {
                    $end = $pitch->slotEndsAt($day, $slot->start_time, $slot->end_time);
                    if ($end->gt($resumeAt)) {
                        $resumeAt = $end;
                    }
                }
            }
        }
        $restored = 0;
        $grid = $pitch->slotGrid($day);
        foreach ($grid as $start => $end) {
            $slot = $existing->get($start);
            if ($slot && !$slot->trashed()) {
                continue;
            }
            if ($upcomingOnly && $day->lte($now)) {
                $startsAt = $pitch->slotStartsAt($day, $start);
                if ($startsAt->lte($now) || $startsAt->lt($resumeAt)) {
                    continue;
                }
            }
            $prices = $this->slotPrices($pitch, $rules, $start);
            if ($slot) {
                $slot->forceFill([
                    'end_time' => $end, 'status' => 'available', 'is_recurring' => false,
                    'status_before_booking' => null, 'manual_price_before_recurring' => null, 'is_price_override' => false,
                    'recurring_customer_name' => null, 'recurring_schedule_id' => null,
                    'locked_by_user_id' => null, 'locked_until' => null,
                ] + $prices)->restore();
                $restored++;
            } else {
                $rows[] = [
                    'pitch_id' => $pitch->id, 'date' => $date, 'start_time' => $start, 'end_time' => $end,
                    'status' => 'available', 'created_at' => $now, 'updated_at' => $now,
                ] + $prices;
            }
        }
        foreach (array_chunk($rows, 100) as $batch) {
            PitchSlot::insert($batch);
        }
        foreach ($schedules as $schedule) {
            if (($grid[$schedule->start_time] ?? null) === $schedule->end_time
                && $pitch->slotStartsAt($day, $schedule->start_time)->gt($now)) {
                $slot = $pitch->slots()->where('date', $date)->where('start_time', $schedule->start_time)->lockForUpdate()->first();
                if ($slot) {
                    $this->reserveForRecurring($slot, $schedule);
                }
            }
        }

        return count($rows) + $restored;
    }

    public function reserveForRecurring(PitchSlot $slot, RecurringSchedule $schedule): bool
    {
        if ($schedule->booking_type !== 'manual') {
            return false;
        }

        if ($slot->recurring_schedule_id === $schedule->id) {
            return true;
        }

        if ($slot->end_time !== $schedule->end_time || !PitchSlot::whereKey($slot->id)->bookableManually()->exists()) {
            return false;
        }

        $slot->markBooked($schedule);

        return true;
    }

    /** The caller locks the period and clears any individual booking before release. */
    public function releaseReservation(PitchSlot $slot): void
    {
        if ($slot->is_recurring) {
            // Old holds predate the snapshot. Use the published weekday tariff rather
            // than selling a released period at a previous customer's agreed rate.
            $price = $slot->manual_price_before_recurring;
            if ($price === null) {
                $pitch = $slot->pitch()->withTrashed()->firstOrFail();
                $rules = $this->pricingRules($pitch, $slot->date->dayOfWeek);
                $price = $this->slotPrices($pitch, $rules, $slot->start_time)['manual_price'];
            }
            $slot->manual_price = $price;
        }
        $slot->forceFill([
            'status' => $slot->status_before_booking ?? ($slot->status === 'booked' ? 'available' : $slot->status),
            'status_before_booking' => null,
            'manual_price_before_recurring' => null,
            'is_recurring' => false,
            'recurring_customer_name' => null,
            'recurring_schedule_id' => null,
            'locked_by_user_id' => null,
            'locked_until' => null,
        ])->save();
    }

    /**
     * Reconcile already generated dates without moving a reservation or silently removing a block.
     * The caller holds the pitch lock and runs this inside the pitch update transaction.
     */
    public function reconcilePitchUpdate(Pitch $before, Pitch $pitch, bool $gridChanged): void
    {
        $today = VenueTime::now($pitch->tenant)->startOfDay();
        $yesterday = $today->copy()->subDay()->toDateString();
        if ($gridChanged) {
            $grid = $pitch->nominalSlotGrid();
            $incompatibleSchedule = $pitch->recurringSchedules()->where('status', 'active')
                ->where(fn ($query) => $query->whereNull('end_date')->orWhere('end_date', '>=', $yesterday))
                ->get()->contains(fn (RecurringSchedule $schedule) => ($grid[$schedule->start_time] ?? null) !== $schedule->end_time
                    || !$before->slotStartsAt($today, $schedule->start_time)->equalTo($pitch->slotStartsAt($today, $schedule->start_time)));
            if ($incompatibleSchedule) {
                throw ValidationException::withMessages([
                    'opening_time' => 'التغيير يتعارض مع حجز أسبوعي قائم. أوقف الحجز المتعارض قبل تعديل جدول الملعب.',
                ]);
            }
        }

        // Bound memory by one day even on pitches with very short booking periods.
        $dates = $pitch->slots()->whereBetween('date', [$yesterday, VenueTime::lastBookableDate($pitch->tenant)->toDateString()])
            ->distinct()->orderBy('date')->toBase()->pluck('date');

        foreach ($dates as $date) {
            $slots = $pitch->slots()->with('booking')->where('date', $date)->get();
            $day = VenueTime::date($date, $pitch->tenant);
            $grid = $pitch->slotGrid($day);
            $rules = $this->pricingRules($pitch, $day->dayOfWeek);
            foreach ($slots as $slot) {
                $oldStart = $before->slotStartsAt($day, $slot->start_time);
                $oldEnd = $before->slotEndsAt($day, $slot->start_time, $slot->end_time);
                $newEnd = $grid[$slot->start_time] ?? null;
                $newStart = $pitch->slotStartsAt($day, $slot->start_time);
                if ($gridChanged && $newEnd && $oldStart->isFuture() !== $newStart->isFuture()) {
                    throw ValidationException::withMessages([
                        'opening_time' => 'تعديل مواعيد التشغيل ينقل فترة بين الماضي والمستقبل. اختار توقيتًا لا يتعارض مع الفترات الحالية.',
                    ]);
                }
                if ($oldEnd->lte(now())) {
                    continue;
                }

                $moved = !$oldStart->equalTo($newStart) || $newEnd !== $slot->end_time;
                $protected = $slot->status !== 'available' || $slot->isLocked() || $slot->booking !== null;
                if ($gridChanged && $moved && $protected) {
                    throw ValidationException::withMessages([
                        'opening_time' => 'لا يمكن تغيير فترة جارية أو محجوزة أو مغلقة ضمن جدول الملعب.',
                    ]);
                }
                if ($protected || $oldStart->lte(now())) {
                    continue;
                }
                if ($gridChanged && $newEnd === null) {
                    $slot->delete();
                    continue;
                }

                if ($slot->is_price_override) {
                    if ($gridChanged) {
                        $slot->update(['end_time' => $newEnd]);
                    }
                    continue;
                }
                $previousPrices = $this->slotPrices($before, $rules, $slot->start_time);
                $newPrices = $this->slotPrices($pitch, $rules, $slot->start_time);
                $changes = $gridChanged ? ['end_time' => $newEnd] : [];
                foreach ($newPrices as $key => $price) {
                    if ((float) $slot->{$key} === (float) $previousPrices[$key]) {
                        $changes[$key] = $price;
                    }
                }
                $slot->update($changes);
            }

            if ($gridChanged) {
                $this->generateDay($pitch, $day, upcomingOnly: true);
            }
        }
    }

    public function pricingRules(Pitch $pitch, int $weekday): Collection
    {
        return PitchPricingRule::where('pitch_id', $pitch->id)->where('status', 'active')
            ->where(fn ($query) => $query->whereNull('day_of_week')->orWhere('day_of_week', $weekday))
            ->orderByRaw('CASE WHEN day_of_week IS NULL THEN 1 ELSE 0 END')
            ->latest('id')->get();
    }

    public function slotPrices(Pitch $pitch, Collection $rules, string $start, ?string $openingTime = null): array
    {
        $rule = $rules->first(function (PitchPricingRule $rule) use ($start) {
            return $rule->end_time <= $rule->start_time
                ? $start >= $rule->start_time || $start < $rule->end_time
                : $start >= $rule->start_time && $start < $rule->end_time;
        });
        $opening = VenueTime::minute($openingTime ?? $pitch->opening_time ?? '08:00');
        $closing = VenueTime::minute($pitch->closing_time ?? '02:00');
        $nightStart = VenueTime::minute($pitch->night_start_at ?? '17:00');
        $minute = VenueTime::minute($start);
        // Compare both labels on the same operating day. For 18:00–06:00 with
        // night pricing at 01:00, 18:00 and 00:00 are still daytime periods.
        if ($closing <= $opening) {
            if ($nightStart < $opening && $nightStart <= $closing) {
                $nightStart += 1440;
            }
            if ($minute < $opening) {
                $minute += 1440;
            }
        }
        $night = $minute >= $nightStart;

        return [
            'manual_price' => $rule?->manual_price_per_hour ?? ($night ? $pitch->manual_night_price : $pitch->manual_day_price) ?? 200,
            'online_price' => $rule?->online_price_per_hour ?? ($night ? $pitch->online_night_price : $pitch->online_day_price) ?? 180,
        ];
    }

    /**
     * قفل الفترة الزمنية مؤقتاً لعميل محدد أثناء عملية الدفع أونلاين (منع التضارب Race Condition)
     */
    public function lockSlotForCheckout(PitchSlot $slot, User $user, int $minutes = 5): bool
    {
        return DB::transaction(function () use ($slot, $user, $minutes) {
            $pitch = Pitch::active()->whereKey($slot->pitch_id)->lockForUpdate()->first();
            if (!$pitch?->tenant?->isOperational() || $minutes < 1) {
                return false;
            }

            $current = $pitch->slots()->whereKey($slot->id)->lockForUpdate()->first();
            if (!$current || !$pitch->slots()->whereKey($slot->id)->bookableOnline($pitch->tenant)->exists()) {
                return false;
            }

            return $current->update([
                'locked_by_user_id' => $user->id,
                'locked_until' => now()->addMinutes($minutes),
            ]);
        }, 3);
    }

    /**
     * فك القفل المؤقت عن كل الفترات التي انتهت مهلتها ولم يكتمل دفعها
     */
    public function releaseExpiredLocks(): int
    {
        // Process each checkout once. A single expired period invalidates the whole hold.
        $pending = Booking::where('booking_type', 'online')->where('status', 'pending_payment')
            ->where('paid_amount', 0)
            ->whereDoesntHave('payments', fn ($query) => $query->where('status', 'completed'));
        $expired = (clone $pending)->whereHas('periods', fn ($slots) => $slots->withTrashed()->expiredLocks());
        $released = 0;
        foreach ($expired->lazyById() as $candidate) {
            $released += DB::transaction(function () use ($candidate, $pending) {
                $pitch = Pitch::withTrashed()->where('tenant_id', $candidate->tenant_id)
                    ->whereKey($candidate->pitch_id)->lockForUpdate()->first();
                if (!$pitch) {
                    return 0;
                }
                $slots = $candidate->periods()->withTrashed()->where('pitch_slots.pitch_id', $pitch->id)
                    ->reorder('pitch_slots.id')->lockForUpdate()->get();
                // A proof submission may have renewed the entire hold since the scan.
                if (!$slots->contains(fn (PitchSlot $slot) => $slot->locked_until?->lte(now()))) {
                    return 0;
                }
                $booking = (clone $pending)->lockForUpdate()->find($candidate->id);

                return $booking ? $this->releaseCheckout($booking, $slots, 'انتهت مهلة الدفع.') : 0;
            }, 3);
        }

        // Standalone locks and legacy confirmed bookings have no pending checkout.
        // Do not clear a newly expired group here: the next run must cancel it atomically.
        return $released + PitchSlot::withTrashed()->expiredLocks()
            ->whereDoesntHave('bookings', fn ($query) => $query->where('status', 'pending_payment'))
            ->update(['locked_by_user_id' => null, 'locked_until' => null]);
    }

    /** Both expiry and payment review hold the pitch, all periods and the booking for update. */
    public function releaseCheckout(Booking $booking, Collection $slots, string $reason): int
    {
        // A late decision on a cancelled transfer must never unlock a newer booking,
        // even if the same player has rebooked one of the same periods.
        if ($booking->status !== 'pending_payment') {
            return 0;
        }

        $booking->update([
            'status' => 'cancelled', 'cancelled_at' => now(), 'cancellation_reason' => $reason, 'remaining_amount' => 0,
        ]);
        $owned = PitchSlot::withTrashed()->where('pitch_id', $booking->pitch_id)->whereKey($slots->pluck('id')->all())
            ->where('locked_by_user_id', $booking->user_id)
            ->whereDoesntHave('bookings', fn ($query) => $query->where('status', '!=', 'cancelled'));
        // Older checkouts marked a period booked before a payment was confirmed.
        if ($slots->contains('status', 'booked')) {
            (clone $owned)->where('status', 'booked')->where('is_recurring', false)->update(['status' => 'available']);
        }

        return $owned->update(['locked_by_user_id' => null, 'locked_until' => null]);
    }

    /**
     * تحديث حالة فترة محددة (مثل حظر صيانة أو فتح)
     */
    public function updateSlotStatus(PitchSlot $slot, string $newStatus): bool
    {
        $allowedStatuses = ['available', 'booked', 'blocked_all', 'blocked_online', 'blocked_manual'];

        if (!in_array($newStatus, $allowedStatuses)) {
            return false;
        }

        return $slot->update(['status' => $newStatus]);
    }
}
