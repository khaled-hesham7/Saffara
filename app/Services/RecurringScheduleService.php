<?php

namespace App\Services;

use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\RecurringSchedule;
use App\Models\Tenant;
use App\Support\VenueTime;
use Carbon\Carbon;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Exception;
use Illuminate\Support\Facades\DB;

class RecurringScheduleService
{
    public function __construct(private PitchSlotService $slots)
    {
    }

    /**
     * إنشاء حجز دوري أسبوعي ثابت جديد (مفتوح للأبد أو بمدة محددة)
     */
    public function createRecurringSchedule(Tenant $tenant, Pitch $pitch, array $data): RecurringSchedule
    {
        return DB::transaction(function () use ($tenant, $pitch, $data) {
            $pitch = Pitch::whereKey($pitch->id)->lockForUpdate()->firstOrFail();

            $dayOfWeek = (int) $data['day_of_week'];
            $startTime = Carbon::parse($data['start_time'])->format('H:i:s');
            
            // حساب وقت النهاية تلقائياً إن لم يُمرر بالاعتماد على مدة فترة الملعب
            $grid = $pitch->slotGrid(VenueTime::now($pitch->tenant));
            $endTime = $grid[$startTime] ?? null;
            $requestedEnd = empty($data['end_time']) ? $endTime : Carbon::parse($data['end_time'])->format('H:i:s');
            if ($endTime === null || $requestedEnd !== $endTime) {
                throw new Exception('اختار بداية ونهاية فترة واحدة من جدول تشغيل الملعب.');
            }

            // التحقق من عدم وجود حجز ثابت نشط مسبقاً في نفس اليوم ونفس التوقيت لهذا الملعب
            $existingConflict = RecurringSchedule::where('pitch_id', $pitch->id)
                ->where('day_of_week', $dayOfWeek)
                ->where('start_time', $startTime)
                ->where('status', 'active')
                ->exists();

            if ($existingConflict) {
                throw new Exception('يوجد بالفعل حجز ثابت نشط لهذا الملعب في نفس يوم الأسبوع ونفس التوقيت.');
            }

            $startDate = $data['start_date'] ?? VenueTime::now($tenant)->toDateString();

            $endDate = !empty($data['end_date']) 
                ? Carbon::parse($data['end_date'])->toDateString() 
                : null; // null يعني تثبيت مفتوح للأبد حتى يتم تغييره أو إلغاؤه
            if ($endDate !== null && $endDate < $startDate) {
                throw new Exception('تاريخ النهاية يجب أن يكون مساوياً أو لاحقاً لتاريخ البداية.');
            }

            // السعر المعتمد يؤخذ تلقائياً وحصراً من تسعيرة الساعة الرسمية في السيستم
            $agreedPrice = $this->resolveOfficialSlotPrice($pitch, $dayOfWeek, $startTime);

            $schedule = RecurringSchedule::create([
                'tenant_id'      => $tenant->id,
                'pitch_id'       => $pitch->id,
                'user_id'        => $data['user_id'] ?? null,
                'customer_name'  => $data['customer_name'],
                'customer_phone' => $data['customer_phone'],
                'booking_type'   => $data['booking_type'] ?? 'manual',
                'day_of_week'    => $dayOfWeek,
                'start_time'     => $startTime,
                'end_time'       => $endTime,
                'start_date'     => $startDate,
                'end_date'       => $endDate,
                'agreed_price'   => $agreedPrice,
                'status'         => 'active',
                'notes'          => $data['notes'] ?? null,
            ]);

            // تطبيق الحجز فوراً على كل الساعات المستقبلية المتاحة (لـ 8 أسابيع / 60 يوماً)
            $this->applyLockedSchedule($schedule, 8);

            return $schedule;
        }, 3);
    }

    /**
     * تطبيق وتسكين الحجز الثابت على الفترات القادمة في النطاق المحدد
     */
    public function applyScheduleToUpcomingSlots(RecurringSchedule $schedule, int $weeksAhead = 8): int
    {
        try {
            return $this->withLockedSchedule($schedule, fn (RecurringSchedule $locked) => $this->applyLockedSchedule($locked, $weeksAhead));
        } catch (ModelNotFoundException) {
            return 0;
        }
    }

    private function applyLockedSchedule(RecurringSchedule $schedule, int $weeksAhead): int
    {
        if ($schedule->status !== 'active') {
            return 0;
        }

        $appliedCount = 0;
        
        // نبدأ من تاريخ اليوم أو من تاريخ بداية الحجز أيهما أحدث (لمنع التعديل على الماضي)
        $pitch = $schedule->pitch;
        $scheduleStart = VenueTime::date($schedule->start_date->toDateString(), $pitch->tenant);
        $today = VenueTime::now($pitch->tenant)->startOfDay();
        $yesterday = $today->copy()->subDay();
        $cursor = $scheduleStart->gt($yesterday) ? $scheduleStart->copy() : $yesterday;

        $maxEnd = $today->copy()->addWeeks($weeksAhead)->endOfDay();
        if ($schedule->end_date) {
            $scheduleEnd = VenueTime::date($schedule->end_date->toDateString(), $pitch->tenant)->endOfDay();
            if ($scheduleEnd->lt($maxEnd)) {
                $maxEnd = $scheduleEnd;
            }
        }

        // الانتقال لأول يوم قادم يطابق day_of_week
        while ($cursor->dayOfWeek !== $schedule->day_of_week) {
            $cursor->addDay();
        }

        $grid = $pitch->slotGrid($cursor);
        if (($grid[$schedule->start_time] ?? null) !== $schedule->end_time) {
            // Existing off-grid reservations remain intact; do not create more occurrences.
            return 0;
        }

        $skippedDates = DB::table('recurring_schedule_exceptions')
            ->where('recurring_schedule_id', $schedule->id)
            ->whereBetween('date', [$cursor->toDateString(), $maxEnd->toDateString()])
            ->pluck('date')->flip();

        for (; $cursor->lte($maxEnd); $cursor->addWeek()) {
            $date = $cursor->toDateString();
            if ($skippedDates->has($date) || $pitch->slotStartsAt($cursor, $schedule->start_time)->lte(now())) {
                continue;
            }

            $slot = $this->findOrCreateSlot($schedule, $date);
            $appliedCount += (int) $this->slots->reserveForRecurring($slot, $schedule);
        }

        return $appliedCount;
    }

    public function cancelRecurringSchedule(RecurringSchedule $schedule): void
    {
        $this->withLockedSchedule($schedule, function (RecurringSchedule $locked) {
            $this->updateLockedSchedule($locked, ['status' => 'cancelled']);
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

    /**
     * استخراج السعر الرسمي المعتمد في السيستم لهذه الساعة واليوم
     * (يفحص جدول الساعات، ثم قواعد التسعير المثبتة، ثم تسعيرة الملعب الافتراضية)
     */
    public function resolveOfficialSlotPrice(Pitch $pitch, int $dayOfWeek, string $startTime): float
    {
        // 1. فحص ما إذا كانت هناك فترة متولدة مسبقاً في أقرب يوم أسبوع وتوقيت مطابق
        $nextDate = VenueTime::now($pitch->tenant)->startOfDay();
        while ($nextDate->dayOfWeek !== $dayOfWeek) {
            $nextDate->addDay();
        }

        $existingSlot = PitchSlot::where('pitch_id', $pitch->id)
            ->where('date', $nextDate->toDateString())
            ->where('start_time', $startTime)
            ->first();

        if ($existingSlot && (float) $existingSlot->manual_price > 0) {
            return (float) $existingSlot->manual_price;
        }

        // 2. فحص قواعد التسعير المخصصة والمثبتة مسبقاً لهذا الملعب ويوم الأسبوع
        $matchedRule = \App\Models\PitchPricingRule::where('pitch_id', $pitch->id)
            ->where('status', 'active')
            ->where(function ($q) use ($dayOfWeek) {
                $q->whereNull('day_of_week')
                  ->orWhere('day_of_week', $dayOfWeek);
            })
            ->where('start_time', '<=', $startTime)
            ->where('end_time', '>', $startTime)
            ->first();

        if ($matchedRule && (float) $matchedRule->manual_price_per_hour > 0) {
            return (float) $matchedRule->manual_price_per_hour;
        }

        // 3. السعر الافتراضي للملعب (صباحي أو مسائي)
        $openTime = $pitch->opening_time ?? '08:00:00';
        $nightStartTime = $pitch->night_start_at ?? '17:00:00';
        $isNight = $startTime >= $nightStartTime || $startTime < $openTime;

        return (float) ($isNight ? $pitch->manual_night_price : $pitch->manual_day_price);
    }

    /**
     * تعديل بيانات الحجز الثابت وتحديث الفترات المستقبلية التابعة له
     */
    public function updateRecurringSchedule(RecurringSchedule $schedule, array $data): RecurringSchedule
    {
        return $this->withLockedSchedule($schedule, fn (RecurringSchedule $locked) => $this->updateLockedSchedule($locked, $data));
    }

    private function updateLockedSchedule(RecurringSchedule $schedule, array $data): RecurringSchedule
    {
        $schedule->fill($data);
        if ($schedule->end_date?->lt($schedule->start_date)) {
            throw new Exception('تاريخ النهاية يجب أن يكون مساوياً أو لاحقاً لتاريخ البداية.');
        }

        $statusChanged = $schedule->isDirty('status');
        $endDateChanged = $schedule->isDirty('end_date');
        if ($statusChanged && $schedule->status === 'active') {
            $grid = $schedule->pitch->slotGrid(VenueTime::now($schedule->pitch->tenant));
            if (($grid[$schedule->start_time] ?? null) !== $schedule->end_time) {
                throw new Exception('موعد الحجز لا يطابق جدول التشغيل الحالي للملعب.');
            }

            if (RecurringSchedule::where('pitch_id', $schedule->pitch_id)
                ->where('day_of_week', $schedule->day_of_week)
                ->where('start_time', $schedule->start_time)
                ->where('status', 'active')
                ->whereKeyNot($schedule->id)
                ->exists()) {
                throw new Exception('يوجد بالفعل حجز ثابت نشط في نفس التوقيت.');
            }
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

            $futureSlots->update(['recurring_customer_name' => $schedule->customer_name]);
            if ($statusChanged || $endDateChanged) {
                $this->applyLockedSchedule($schedule, 8);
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
            if ($locked->pitch->slotStartsAt($date, $locked->start_time)->lte(now())) {
                throw new Exception('لا يمكن فك أو تعديل فترة بدأت بالفعل.');
            }

            if ($locked->status === 'cancelled' || $date->dayOfWeek !== $locked->day_of_week
                || $dateString < $locked->start_date->toDateString()
                || ($locked->end_date && $dateString > $locked->end_date->toDateString())) {
                throw new Exception('التاريخ المحدد ليس ضمن مواعيد هذا الحجز الثابت.');
            }

            DB::table('recurring_schedule_exceptions')->insertOrIgnore([
                'recurring_schedule_id' => $locked->id,
                'date' => $dateString,
            ]);

            $slot = $this->findOrCreateSlot($locked, $dateString);
            $this->releaseSlots(PitchSlot::whereKey($slot->id)->where('recurring_schedule_id', $locked->id));

            return $slot->refresh();
        });
    }

    private function findOrCreateSlot(RecurringSchedule $schedule, string $date): PitchSlot
    {
        $pitch = $schedule->pitch;
        $day = VenueTime::date($date, $pitch->tenant);
        $start = $schedule->start_time;
        $end = $pitch->slotGrid($day)[$start] ?? null;
        $existing = PitchSlot::where('pitch_id', $pitch->id)
            ->where('date', $date)->where('start_time', $start)->first();
        if ($existing) {
            return $existing;
        }
        if ($end !== $schedule->end_time) {
            throw new Exception('موعد الحجز لا يطابق جدول التشغيل الحالي للملعب.');
        }

        $prices = $this->slots->slotPrices($pitch, $this->slots->pricingRules($pitch, $day->dayOfWeek), $start);

        return $this->slots->gridSlot($pitch, $date, $start, $end, $prices);
    }

    private function releaseSlots(Builder $slots): void
    {
        $slots->whereDoesntHave('booking')->update([
            'status' => 'available',
            'is_recurring' => false,
            'recurring_customer_name' => null,
            'recurring_schedule_id' => null,
            'locked_by_user_id' => null,
            'locked_until' => null,
        ]);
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
