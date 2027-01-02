<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\Pitch;
use App\Models\PitchPricingRule;
use App\Models\PitchSlot;
use App\Models\RecurringSchedule;
use App\Models\User;
use App\Support\ActionActor;
use App\Support\PitchCalendar;
use App\Support\VenueTime;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class PitchSlotService
{
    /** Check only the last open day on a routine scheduler tick, not the entire inventory. */
    public function needsRollover(Pitch $pitch): bool
    {
        $this->validateSchedule($pitch);
        $today = VenueTime::now($pitch->tenant)->startOfDay();
        $last = $today->copy()->addDays(VenueTime::BOOKABLE_DAYS - 1)->startOfDay();
        for ($day = $last; $day->gte($today); $day->subDay()->startOfDay()) {
            $grid = $pitch->slotGrid($day);
            if ($grid) {
                // MAX(date) can be a partial day or even a stray row beyond the window.
                $starts = $pitch->slots()->where('date', $day->toDateString())->toBase()->pluck('start_time');

                return array_diff_key($grid, array_flip($starts->all())) !== [];
            }
        }

        return false;
    }

    private function validateSchedule(Pitch $pitch): void
    {
        // The legacy grid falls back to one minute for zero. Do not create 86,400
        // rows for a corrupt duration or report an impossible schedule as complete.
        $duration = $pitch->slot_duration_minutes ?? 60;
        if ($duration < 1 || $duration > 1440) {
            throw ValidationException::withMessages(['slot_duration_minutes' => 'مدة الحجز من دقيقة إلى ١٤٤٠ دقيقة.']);
        }
        PitchCalendar::validate($pitch);
    }

    /** Fill missing inventory only. A healthy pitch needs just one new day at rollover. */
    public function syncBookingWindow(Pitch $pitch, bool $upcomingOnly = false): int
    {
        return DB::transaction(function () use ($pitch, $upcomingOnly) {
            $pitch = Pitch::active()->whereKey($pitch->id)->lockForUpdate()->first();
            if (!$pitch?->tenant?->isOperational()) {
                return 0;
            }

            $this->validateSchedule($pitch);
            $today = VenueTime::now($pitch->tenant)->startOfDay();
            $last = $today->copy()->addDays(VenueTime::BOOKABLE_DAYS - 1)->startOfDay();
            // A legacy off-grid row can mask a missing period if we compare only counts.
            // Read just the indexed labels, then hydrate one incomplete day at a time.
            $starts = [];
            $inventory = $pitch->slots()->whereBetween('date', [$today->toDateString(), $last->toDateString()])
                ->select('date', 'start_time')->toBase()->cursor();
            foreach ($inventory as $slot) {
                $starts[$slot->date][$slot->start_time] = true;
            }

            $created = 0;
            for ($day = $today; $day->lte($last); $day->addDay()->startOfDay()) {
                $grid = $pitch->slotGrid($day);
                if (array_diff_key($grid, $starts[$day->toDateString()] ?? [])) {
                    $created += $this->generateDay($pitch, $day, $upcomingOnly, $grid);
                }
            }

            return $created;
        }, 3);
    }

    private function generateDay(Pitch $pitch, CarbonInterface $day, bool $upcomingOnly = false, ?array $grid = null): int
    {
        $date = $day->toDateString();
        $hours = $pitch->hoursForDate($day);
        if ($hours['closed']) {
            return 0;
        }
        $snapshot = $this->hourSnapshot($hours);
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
        $upcomingOnly = $upcomingOnly || $pitch->calendar_revised_on === $date
            || ($day->isSameDay(VenueTime::now($pitch->tenant)) && $existing->isNotEmpty());
        $resumeAt = $now;
        if ($upcomingOnly && $day->lte($now)) {
            foreach ($existing as $slot) {
                if (!$slot->trashed() && $slot->startsAt($pitch)->lte($now)) {
                    $end = $slot->endsAt($pitch);
                    if ($end->gt($resumeAt)) {
                        $resumeAt = $end;
                    }
                }
            }
        }
        $restored = 0;
        $grid ??= $pitch->slotGrid($day);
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
            $prices = $this->slotPrices($pitch, $rules, $start, $hours);
            if ($slot) {
                // Old imports can contain retired slots that still have a reservation.
                // Never silently put one back on sale or discard a live lock.
                if ($slot->status !== 'available' || $slot->is_recurring || $slot->isLocked() || $slot->booking()->exists()) {
                    throw ValidationException::withMessages([
                        "pitch_slots.{$slot->id}" => 'الفترة المحذوفة مرتبطة بحجز أو حظر قائم. راجعها قبل إعادة فتحها.',
                    ]);
                }
                $slot->forceFill([
                    'end_time' => $end, 'status' => 'available', 'is_recurring' => false,
                    'status_before_booking' => null, 'manual_price_before_recurring' => null, 'is_price_override' => false,
                    'recurring_customer_name' => null, 'recurring_schedule_id' => null,
                    'recurring_customer_phone' => null, 'recurring_phone_key' => null,
                    'locked_by_user_id' => null, 'locked_until' => null,
                ] + $prices + $snapshot)->restore();
                $restored++;
            } else {
                $rows[] = [
                    'pitch_id' => $pitch->id, 'date' => $date, 'start_time' => $start, 'end_time' => $end,
                    'status' => 'available', 'created_at' => $now, 'updated_at' => $now,
                ] + $prices + $snapshot;
            }
        }
        // Stay below 999 bind parameters even on older SQLite builds.
        foreach (array_chunk($rows, 80) as $batch) {
            PitchSlot::insert($batch);
        }
        foreach ($schedules as $schedule) {
            if (($grid[$schedule->start_time] ?? null) === $schedule->end_time
                && $pitch->sameWeeklyStart($day, $schedule->start_time)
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
                $price = $this->slotPrices($pitch, $rules, $slot->start_time, $pitch->hoursForDate($slot->date))['manual_price'];
            }
            $slot->manual_price = $price;
        }
        $slot->forceFill([
            'status' => $slot->status_before_booking ?? ($slot->status === 'booked' ? 'available' : $slot->status),
            'status_before_booking' => null,
            'manual_price_before_recurring' => null,
            'is_recurring' => false,
            'recurring_customer_name' => null,
            'recurring_customer_phone' => null,
            'recurring_phone_key' => null,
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
            $incompatibleSchedule = $pitch->recurringSchedules()->where('status', 'active')
                ->where(fn ($query) => $query->whereNull('end_date')->orWhere('end_date', '>=', $yesterday))
                ->get()->contains(function (RecurringSchedule $schedule) use ($before, $pitch) {
                    $weekday = $schedule->day_of_week;
                    $start = $schedule->start_time;
                    $grid = $pitch->nominalSlotGrid($weekday);

                    return ($grid[$start] ?? null) !== $schedule->end_time
                        || Pitch::startsNextDay($before->weekdayHours($weekday), $start)
                            !== Pitch::startsNextDay($pitch->weekdayHours($weekday), $start);
                });
            if ($incompatibleSchedule) {
                throw ValidationException::withMessages([
                    'opening_time' => 'التغيير يتعارض مع حجز أسبوعي قائم. أوقف الحجز المتعارض قبل تعديل جدول الملعب.',
                ]);
            }
        }

        // Bound memory by one day even on pitches with very short booking periods.
        $dates = $pitch->slots()->whereBetween('date', [$yesterday, VenueTime::lastBookableDate($pitch->tenant)->toDateString()])
            ->distinct()->orderBy('date')->toBase()->pluck('date');

        $termsChanged = $pitch->wasChanged(['manual_day_price', 'manual_night_price', 'online_day_price',
            'online_night_price', 'night_start_at', 'slot_duration_minutes']);
        foreach ($dates as $date) {
            $day = VenueTime::date($date, $pitch->tenant);
            $oldHours = $before->hoursForDate($day);
            $hours = $pitch->hoursForDate($day);
            if (!$termsChanged && $oldHours === $hours) {
                continue;
            }
            $slots = $pitch->slots()->with('booking')->where('date', $date)->get();
            $grid = $pitch->slotGrid($day);
            $rules = $this->pricingRules($pitch, $day->dayOfWeek);
            $snapshot = $hours['closed'] ? [] : $this->hourSnapshot($hours);
            foreach ($slots as $slot) {
                $oldStart = $slot->startsAt($before);
                $oldEnd = $slot->endsAt($before);
                $newEnd = $grid[$slot->start_time] ?? null;
                $newStart = $pitch->slotStartsAt($day, $slot->start_time);
                if ($gridChanged && $newEnd && $oldStart->isFuture() !== $newStart->isFuture()) {
                    throw ValidationException::withMessages([
                        'opening_time' => 'تعديل مواعيد التشغيل ينقل فترة بين الماضي والمستقبل. اختار توقيتًا لا يتعارض مع الفترات الحالية.',
                    ]);
                }
                if ($gridChanged && $slot->day_opening_time === null && !$oldHours['closed']) {
                    $slot->forceFill($this->hourSnapshot($oldHours))->save();
                }
                if ($oldEnd->lte(now())) {
                    continue;
                }

                $moved = !$oldStart->equalTo($newStart) || $newEnd !== $slot->end_time;
                $protected = $slot->status !== 'available' || $slot->isLocked() || $slot->booking !== null;
                if ($gridChanged && $moved && $protected) {
                    throw ValidationException::withMessages([
                        'opening_time' => "توجد فترة محجوزة أو مغلقة أو قيد الدفع يوم {$date} الساعة {$slot->start_time}. عالج التعارض أولًا.",
                    ]);
                }
                // A change of closing time can leave a reservation in its original
                // place. Keep the new operating hours, not a stale attendance cutoff.
                // Never move the deadline of a session that has already started.
                if ($protected && $gridChanged && $oldStart->isFuture()) {
                    $slot->forceFill($snapshot)->save();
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
                        $slot->forceFill(['end_time' => $newEnd] + $snapshot)->save();
                    }
                    continue;
                }
                $previousPrices = $this->slotPrices($before, $rules, $slot->start_time, $oldHours);
                $newPrices = $this->slotPrices($pitch, $rules, $slot->start_time, $hours);
                $changes = $gridChanged ? ['end_time' => $newEnd] + $snapshot : [];
                foreach ($newPrices as $key => $price) {
                    if ((float) $slot->{$key} === (float) $previousPrices[$key]) {
                        $changes[$key] = $price;
                    }
                }
                $slot->forceFill($changes)->save();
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

    private function hourSnapshot(array $hours): array
    {
        return [
            'day_opening_time' => $hours['opening_time'].':00',
            'day_closing_time' => $hours['closing_time'].':00',
        ];
    }

    public function slotPrices(Pitch $pitch, Collection $rules, string $start, ?array $hours = null): array
    {
        $rule = $rules->first(function (PitchPricingRule $rule) use ($start) {
            return $rule->end_time <= $rule->start_time
                ? $start >= $rule->start_time || $start < $rule->end_time
                : $start >= $rule->start_time && $start < $rule->end_time;
        });
        $opening = VenueTime::minute($hours['opening_time'] ?? $pitch->opening_time ?? '08:00');
        $closing = VenueTime::minute($hours['closing_time'] ?? $pitch->closing_time ?? '02:00');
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
    public function releaseCheckout(Booking $booking, Collection $slots, string $reason, ?User $actor = null): int
    {
        // A late decision on a cancelled transfer must never unlock a newer booking,
        // even if the same player has rebooked one of the same periods.
        if ($booking->status !== 'pending_payment') {
            return 0;
        }

        $booking->update([
            'status' => 'cancelled', 'cancelled_at' => now(), 'cancellation_reason' => $reason, 'remaining_amount' => 0,
            'cancelled_by_actor' => $actor ? ActionActor::snapshot($actor, null) : ActionActor::system(),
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
