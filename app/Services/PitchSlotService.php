<?php

namespace App\Services;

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
    public function generateSlotForDateRange(Pitch $pitch, string $startDate, string $endDate, ?string $openingTime = null, ?string $closingTime = null): int
    {
        $created = 0;
        $lastDay = VenueTime::date($endDate, $pitch->tenant);
        for ($day = VenueTime::date($startDate, $pitch->tenant); $day->lte($lastDay); $day->addDay()) {
            $created += DB::transaction(function () use ($pitch, $day, $openingTime, $closingTime) {
                $locked = Pitch::whereKey($pitch->id)->lockForUpdate()->first();

                return $locked ? $this->generateDay($locked, $day, $openingTime, $closingTime) : 0;
            }, 3);
        }

        return $created;
    }

    private function generateDay(Pitch $pitch, CarbonInterface $day, ?string $openingTime = null, ?string $closingTime = null, bool $upcomingOnly = false): int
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

        $created = 0;
        foreach ($pitch->slotGrid($day, $openingTime, $closingTime) as $start => $end) {
            if ($upcomingOnly && $pitch->slotStartsAt($day, $start)->lte(now())) {
                continue;
            }

            $prices = $this->slotPrices($pitch, $rules, $start, $openingTime);
            $slot = $this->gridSlot($pitch, $date, $start, $end, $prices);
            $created += (int) $slot->wasRecentlyCreated;
            $schedule = $schedules->get($start);

            if ($schedule?->end_time === $end && $pitch->slotStartsAt($day, $start)->gt(now())) {
                $this->reserveForRecurring($slot, $schedule);
            }
        }

        return $created;
    }

    public function reserveForRecurring(PitchSlot $slot, RecurringSchedule $schedule): bool
    {
        if ($slot->recurring_schedule_id === $schedule->id) {
            return true;
        }

        if ($slot->end_time !== $schedule->end_time || $slot->status !== 'available' || $slot->isLocked() || $slot->booking()->exists()
            || !PitchSlot::whereKey($slot->id)->withoutOverlappingReservation()->exists()) {
            return false;
        }

        return PitchSlot::whereKey($slot->id)->where('status', 'available')->availableOnline()->update([
            'status' => 'booked',
            'is_recurring' => true,
            'recurring_customer_name' => $schedule->customer_name,
            'recurring_schedule_id' => $schedule->id,
            'manual_price' => $schedule->agreed_price,
            'online_price' => $schedule->agreed_price,
        ]) > 0;
    }

    public function gridSlot(Pitch $pitch, string $date, string $start, string $end, array $prices): PitchSlot
    {
        $slot = PitchSlot::withTrashed()->firstOrCreate([
            'pitch_id' => $pitch->id,
            'date' => $date,
            'start_time' => $start,
        ], ['end_time' => $end, 'status' => 'available'] + $prices);

        if ($slot->trashed()) {
            $slot->forceFill([
                'end_time' => $end,
                'status' => 'available',
                'is_recurring' => false,
                'recurring_customer_name' => null,
                'recurring_schedule_id' => null,
                'locked_by_user_id' => null,
                'locked_until' => null,
            ] + $prices);
            $slot->restore();
            $slot->wasRecentlyCreated = true;
        }

        return $slot;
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
            $grid = $pitch->slotGrid($today);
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

        $days = $pitch->slots()->with('booking')->where('date', '>=', $yesterday)
            ->orderBy('date')->get()->groupBy(fn (PitchSlot $slot) => $slot->date->toDateString());

        foreach ($days as $date => $slots) {
            $day = VenueTime::date($date, $pitch->tenant);
            $grid = $pitch->slotGrid($day);
            $rules = $this->pricingRules($pitch, $day->dayOfWeek);
            foreach ($slots as $slot) {
                $oldStart = $before->slotStartsAt($day, $slot->start_time);
                $oldEnd = $before->slotEndsAt($day, $slot->start_time, $slot->end_time);
                if ($oldEnd->lte(now())) {
                    continue;
                }

                $newEnd = $grid[$slot->start_time] ?? null;
                $newStart = $pitch->slotStartsAt($day, $slot->start_time);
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
        $opening = $openingTime ?? $pitch->opening_time ?? '08:00:00';
        $night = $start >= ($pitch->night_start_at ?? '17:00:00') || $start < $opening;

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
        // إذا كانت الفترة مقفولة بالفعل لشخص آخر ولم تنتهِ مهلته بعد
        if ($slot->locked_until && $slot->locked_until->isFuture() && $slot->locked_by_user_id !== $user->id) {
            return false;
        }

        // إذا كانت الفترة غير متاحة للحجز (محجوزة أو مقفولة تماماً)
        if (in_array($slot->status, ['booked', 'blocked_all', 'blocked_online'])) {
            return false;
        }

        return $slot->update([
            'locked_by_user_id' => $user->id,
            'locked_until'      => now()->addMinutes($minutes),
        ]);
    }

    /**
     * فك القفل المؤقت عن كل الفترات التي انتهت مهلتها ولم يكتمل دفعها
     */
    public function releaseExpiredLocks(): int
    {
        return PitchSlot::whereNotNull('locked_until')
            ->where('locked_until', '<', now())
            ->update([
                'locked_by_user_id' => null,
                'locked_until'      => null,
            ]);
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

    public function __construct()
    {
        //
    }
}
