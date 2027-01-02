<?php

namespace App\Services;

use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\RecurringSchedule;
use App\Models\Tenant;
use App\Models\User;
use App\Support\ActionActor;
use App\Support\VenueTime;
use Carbon\Carbon;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Exception;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class RecurringScheduleService
{
    public function __construct(private PitchSlotService $slots)
    {
    }

    /**
     * إنشاء حجز دوري أسبوعي ثابت جديد (مفتوح للأبد أو بمدة محددة)
     */
    public function createRecurringSchedule(Tenant $tenant, Pitch $pitch, array $data, ?User $actor = null): RecurringSchedule
    {
        return DB::transaction(function () use ($tenant, $pitch, $data, $actor) {
            $pitch = $tenant->pitches()->whereKey($pitch->id)->lockForUpdate()->firstOrFail();

            $dayOfWeek = (int) $data['day_of_week'];
            $startTime = Carbon::parse($data['start_time'])->format('H:i:s');

            // حساب وقت النهاية تلقائياً إن لم يُمرر بالاعتماد على مدة فترة الملعب
            $grid = $pitch->nominalSlotGrid($dayOfWeek);
            $endTime = $grid[$startTime] ?? null;
            $requestedEnd = empty($data['end_time']) ? $endTime : Carbon::parse($data['end_time'])->format('H:i:s');
            if ($endTime === null || $requestedEnd !== $endTime) {
                throw new Exception('اختار بداية ونهاية فترة واحدة من جدول تشغيل الملعب.');
            }

            $startDate = $data['start_date'] ?? VenueTime::now($tenant)->toDateString();
            $endDate = $data['end_date'] ?? null;
            if ($endDate !== null && $endDate < $startDate) {
                throw new Exception('تاريخ النهاية يجب أن يكون مساوياً أو لاحقاً لتاريخ البداية.');
            }

            $schedule = new RecurringSchedule([
                'tenant_id'      => $tenant->id,
                'pitch_id'       => $pitch->id,
                'user_id'        => null,
                'customer_name'  => $data['customer_name'],
                'customer_phone' => $data['customer_phone'],
                'booking_type'   => 'manual',
                'day_of_week'    => $dayOfWeek,
                'start_time'     => $startTime,
                'end_time'       => $endTime,
                'start_date'     => $startDate,
                'end_date'       => $endDate,
                'status'         => 'active',
                'notes'          => $data['notes'] ?? null,
            ]);

            $schedule->created_by_actor = $this->actorSnapshot($actor, $tenant->id);
            $schedule->starts_next_day = Pitch::startsNextDay($pitch->weekdayHours($dayOfWeek), $startTime);
            $schedule->setRelation('pitch', $pitch);
            $this->assertNoConflict($schedule);
            $schedule->agreed_price = $this->resolveOfficialSlotPrice($schedule);
            $schedule->save();
            $this->applyLockedSchedule($schedule, requireOccurrence: true);

            return $schedule;
        }, 3);
    }

    /** An overnight period can still belong to yesterday's operating date. */
    private function firstUpcomingDate(RecurringSchedule $schedule): Carbon
    {
        $pitch = $schedule->pitch;
        $start = max($schedule->start_date->toDateString(), VenueTime::now($pitch->tenant)->subDay()->toDateString());
        $date = VenueTime::date($start, $pitch->tenant);
        $date->addDays(($schedule->day_of_week - $date->dayOfWeek + 7) % 7);

        return $pitch->slotStartsAt($date, $schedule->start_time)->lte(now()) ? $date->addWeek() : $date;
    }

    /** The caller holds the pitch lock. Compare actual weekdays, including dates beyond the published window. */
    private function assertNoConflict(RecurringSchedule $schedule): void
    {
        $first = $this->firstUpcomingDate($schedule);
        $end = $schedule->end_date;
        if ($end && $first->toDateString() > $end->toDateString()) {
            throw new Exception('لا يوجد موعد قادم في يوم الأسبوع المحدد خلال مدة التثبيت.');
        }

        $last = $end?->copy()->subDays(($end->dayOfWeek - $schedule->day_of_week + 7) % 7);
        $conflict = $schedule->pitch->recurringSchedules()
            ->where('status', 'active')
            ->where('day_of_week', $schedule->day_of_week)
            ->where('start_time', $schedule->start_time)
            ->when($schedule->exists, fn ($query) => $query->whereKeyNot($schedule->id))
            ->when($last, fn ($query) => $query->where('start_date', '<=', $last->toDateString()))
            ->where(fn ($query) => $query->whereNull('end_date')->orWhere('end_date', '>=', $first->toDateString()))
            ->exists();

        if ($conflict) {
            throw new Exception('يوجد بالفعل حجز ثابت نشط لهذا الملعب في نفس الموعد خلال المدة المحددة.');
        }
    }

    /**
     * تطبيق وتسكين الحجز الثابت على الفترات القادمة في النطاق المحدد
     */
    public function applyScheduleToUpcomingSlots(RecurringSchedule $schedule, ?int $weeksAhead = null): int
    {
        try {
            return $this->withLockedSchedule($schedule, fn (RecurringSchedule $locked) => $this->applyLockedSchedule($locked, $weeksAhead));
        } catch (ModelNotFoundException) {
            return 0;
        }
    }

    private function applyLockedSchedule(RecurringSchedule $schedule, ?int $weeksAhead = null, bool $requireOccurrence = false): int
    {
        if ($schedule->status !== 'active') {
            return 0;
        }

        $pitch = $schedule->pitch;
        $cursor = $this->firstUpcomingDate($schedule);
        $maxEnd = VenueTime::lastBookableDate($pitch->tenant)->endOfDay();
        if ($weeksAhead !== null && $weeksAhead >= 0 && $weeksAhead * 7 < VenueTime::BOOKABLE_DAYS) {
            $maxEnd = VenueTime::now($pitch->tenant)->addWeeks($weeksAhead)->endOfDay();
        }
        if ($schedule->end_date) {
            $scheduleEnd = VenueTime::date($schedule->end_date->toDateString(), $pitch->tenant)->endOfDay();
            if ($scheduleEnd->lt($maxEnd)) {
                $maxEnd = $scheduleEnd;
            }
        }

        if ($cursor->gt($maxEnd)) {
            // A future agreement may begin beyond the 60 days; it must not generate inventory.
            return 0;
        }

        $skippedDates = DB::table('recurring_schedule_exceptions')
            ->where('recurring_schedule_id', $schedule->id)
            ->whereBetween('date', [$cursor->toDateString(), $maxEnd->toDateString()])
            ->pluck('date')->flip();

        $appliedCount = 0;
        for (; $cursor->lte($maxEnd); $cursor->addWeek()) {
            $date = $cursor->toDateString();
            if ($skippedDates->has($date) || !$pitch->sameWeeklyStart($cursor, $schedule->start_time)
                || ($pitch->slotGrid($cursor)[$schedule->start_time] ?? null) !== $schedule->end_time) {
                continue;
            }

            $slot = $pitch->slots()->where('date', $date)->where('start_time', $schedule->start_time)->lockForUpdate()->first();
            if ($slot) {
                $appliedCount += (int) $this->slots->reserveForRecurring($slot, $schedule);
            }
        }

        if ($requireOccurrence && !$appliedCount) {
            throw new Exception('لا توجد فترة متاحة للتثبيت اليدوي في المواعيد المحددة داخل الستين يومًا.');
        }

        return $appliedCount;
    }

    private function actorSnapshot(?User $actor, int $tenantId): array
    {
        if (!$actor) {
            return ActionActor::system();
        }

        abort_unless((int) $actor->tenant_id === $tenantId, 403);

        return ActionActor::snapshot($actor, ShiftService::openShiftId($actor, $tenantId));
    }

    public function cancelRecurringSchedule(RecurringSchedule $schedule, ?User $actor = null): void
    {
        $this->withLockedSchedule($schedule, function (RecurringSchedule $locked) use ($actor) {
            $this->updateLockedSchedule($locked, ['status' => 'cancelled'], $actor);
            $locked->delete();
        });
    }

    public function togglePauseRecurringSchedule(RecurringSchedule $schedule): string
    {
        return $this->withLockedSchedule($schedule, function (RecurringSchedule $locked) {
            if ($locked->status === 'cancelled') {
                throw new Exception('لا يمكن إيقاف أو استئناف حجز ملغي.');
            }

            $status = $locked->status === 'active' ? 'paused' : 'active';

            return $this->updateLockedSchedule($locked, ['status' => $status])->status;
        });
    }

    /** Never take a price from an earlier week, a past slot or someone else's reservation. */
    private function resolveOfficialSlotPrice(RecurringSchedule $schedule): float
    {
        $pitch = $schedule->pitch;
        $from = $this->firstUpcomingDate($schedule)->toDateString();
        $until = VenueTime::lastBookableDate($pitch->tenant)->toDateString();
        $slots = $pitch->slots()
            ->whereBetween('date', [$from, min($until, $schedule->end_date?->toDateString() ?? $until)])
            ->forWeekday($schedule->day_of_week)
            ->where('start_time', $schedule->start_time)->where('end_time', $schedule->end_time)
            ->bookableManually()->where('is_price_override', false)->get();
        $rates = $slots->filter(fn (PitchSlot $slot) =>
            $pitch->sameWeeklyStart($slot->date, $schedule->start_time)
            && ($pitch->slotGrid($slot->date)[$schedule->start_time] ?? null) === $schedule->end_time
        )->pluck('manual_price')->uniqueStrict();
        if ($rates->count() === 1) {
            return (float) $rates->first();
        }

        // Legacy slots didn't mark one-day overrides. If their prices disagree,
        // use the weekday tariff instead of copying an arbitrary week's price.
        $rules = $this->slots->pricingRules($pitch, $schedule->day_of_week);

        return (float) $this->slots->slotPrices($pitch, $rules, $schedule->start_time, $pitch->weekdayHours($schedule->day_of_week))['manual_price'];
    }

    /**
     * تعديل بيانات الحجز الثابت وتحديث الفترات المستقبلية التابعة له
     */
    public function updateRecurringSchedule(RecurringSchedule $schedule, array $data, ?User $actor = null): RecurringSchedule
    {
        return $this->withLockedSchedule($schedule, fn (RecurringSchedule $locked) => $this->updateLockedSchedule($locked, $data, $actor));
    }

    private function updateLockedSchedule(RecurringSchedule $schedule, array $data, ?User $actor = null): RecurringSchedule
    {
        if ($schedule->status === 'cancelled' && ($data['status'] ?? 'cancelled') !== 'cancelled') {
            throw new Exception('لا يمكن إعادة تشغيل حجز ثابت ملغي.');
        }

        $previousEnd = $schedule->end_date;
        $schedule->fill($data);
        if ($schedule->end_date?->lt($schedule->start_date)) {
            throw new Exception('تاريخ النهاية يجب أن يكون مساوياً أو لاحقاً لتاريخ البداية.');
        }

        $statusChanged = $schedule->isDirty('status');
        if ($statusChanged && $schedule->status === 'cancelled') {
            $schedule->cancelled_by_actor = $this->actorSnapshot($actor, $schedule->tenant_id);
        }
        $endDateChanged = $schedule->isDirty('end_date');
        $extending = $endDateChanged && $previousEnd && (!$schedule->end_date || $schedule->end_date->gt($previousEnd));
        if (($statusChanged || $extending) && $schedule->status === 'active') {
            $grid = $schedule->pitch->nominalSlotGrid($schedule->day_of_week);
            $hours = $schedule->pitch->weekdayHours($schedule->day_of_week);
            if (($grid[$schedule->start_time] ?? null) !== $schedule->end_time
                || Pitch::startsNextDay($hours, $schedule->start_time) !== $schedule->starts_next_day) {
                throw new Exception('موعد الحجز لا يطابق جدول التشغيل الحالي للملعب.');
            }

            $this->assertNoConflict($schedule);
        }
        $schedule->save();

        $futureSlots = $schedule->slots()->upcoming($schedule->pitch->tenant);
        if ($schedule->status !== 'active') {
            $this->releaseSlots($futureSlots->getQuery());
        } else {
            if ($schedule->end_date) {
                $afterEnd = clone $futureSlots;
                $this->releaseSlots($afterEnd->where('date', '>', $schedule->end_date->toDateString())->getQuery());
            }

            // A contact change affects future unpaid occurrences only, never a receipt or a past visit.
            $futureSlots->whereDoesntHave('booking')->update([
                'recurring_customer_name' => $schedule->customer_name,
                'recurring_customer_phone' => $schedule->customer_phone,
                'recurring_phone_key' => $schedule->customer_phone_key,
            ]);
            if ($statusChanged || $endDateChanged) {
                $this->applyLockedSchedule($schedule, requireOccurrence: $statusChanged || $extending);
            }
        }

        return $schedule;
    }

    /**
     * Exclude one occurrence without changing the weekly schedule.
     */
    public function releaseRecurringByDate(RecurringSchedule $schedule, string $dateString): PitchSlot
    {
        return $this->withLockedSchedule($schedule, function (RecurringSchedule $locked) use ($dateString) {
            $date = VenueTime::date($dateString, $locked->pitch->tenant);
            if ($date->gt(VenueTime::lastBookableDate($locked->pitch->tenant))) {
                throw new Exception('التاريخ خارج نطاق الستين يومًا المتاحة.');
            }
            if ($locked->status === 'cancelled' || $date->dayOfWeek !== $locked->day_of_week
                || $dateString < $locked->start_date->toDateString()
                || ($locked->end_date && $dateString > $locked->end_date->toDateString())) {
                throw new Exception('التاريخ المحدد ليس ضمن مواعيد هذا الحجز الثابت.');
            }

            $slot = $locked->slots()->where('pitch_id', $locked->pitch_id)
                ->where('date', $dateString)->where('start_time', $locked->start_time)
                ->lockForUpdate()->first();
            if (!$slot) {
                throw new Exception('لا توجد فترة مجدولة لهذا التاريخ.');
            }
            if ($slot->startsAt($locked->pitch)->lte(now())) {
                throw new Exception('لا يمكن فك أو تعديل فترة بدأت بالفعل.');
            }

            $this->releaseSlots(PitchSlot::whereKey($slot->id)->where('recurring_schedule_id', $locked->id));
            DB::table('recurring_schedule_exceptions')->insertOrIgnore([
                'recurring_schedule_id' => $locked->id,
                'date' => $dateString,
            ]);

            return $slot->refresh();
        });
    }

    private function releaseSlots(Builder $slots): void
    {
        // Collection and schedule changes both hold the pitch lock. Reject the whole
        // change rather than detaching a paid week or leaving a hidden reservation.
        $reserved = (clone $slots)->whereHas('bookings', fn ($bookings) => $bookings->where('status', '!=', 'cancelled'))
            ->orderBy('date')->first(['date']);
        if ($reserved) {
            throw ValidationException::withMessages([
                'booking' => "ألغِ حجز يوم {$reserved->date->toDateString()} أولًا وحدد رد المبلغ المدفوع أو الاحتفاظ به.",
            ]);
        }

        foreach ($slots->lockForUpdate()->get() as $slot) {
            $this->slots->releaseReservation($slot);
        }
    }

    private function withLockedSchedule(RecurringSchedule $schedule, Closure $operation): mixed
    {
        return DB::transaction(function () use ($schedule, $operation) {
            $pitch = Pitch::whereKey($schedule->pitch_id)->lockForUpdate()->firstOrFail();
            $locked = RecurringSchedule::whereKey($schedule->id)->lockForUpdate()->firstOrFail();

            return $operation($locked->setRelation('pitch', $pitch));
        }, 3);
    }
}
