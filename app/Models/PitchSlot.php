<?php

namespace App\Models;

use App\Support\VenueTime;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasManyThrough;
use Illuminate\Database\Eloquent\Relations\HasOneThrough;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\SoftDeletes;

class PitchSlot extends Model
{
    use HasFactory, SoftDeletes;

    protected $hidden = ['recurring_phone_key', 'recurring_customer_phone'];

    // Keep DATE columns date-only even on SQLite, which does not truncate timestamps.
    public function setDateAttribute($value): void
    {
        $this->attributes['date'] = $this->asDateTime($value)->toDateString();
    }

    protected $fillable = [
        'pitch_id',
        'date',
        'start_time',
        'end_time',
        'manual_price',
        'online_price',
        'status',
        'is_recurring',
        'recurring_customer_name',
        'recurring_schedule_id',
        'locked_by_user_id',
        'locked_until',
    ];

    protected $casts = [
        'date'         => 'date',
        'manual_price' => 'decimal:3',
        'manual_price_before_recurring' => 'decimal:3',
        'is_price_override' => 'boolean',
        'online_price' => 'decimal:3',
        'is_recurring' => 'boolean',
        'locked_until' => 'datetime',
    ];

    /** Resolve published slots against their own operating day, not a later calendar edit. */
    public function operatingHours(Pitch $pitch): array
    {
        if ($this->day_opening_time === null || $this->day_closing_time === null) {
            return $pitch->hoursForDate($this->date);
        }

        return ['closed' => false, 'opening_time' => $this->day_opening_time, 'closing_time' => $this->day_closing_time];
    }

    public function startsAt(Pitch $pitch): Carbon
    {
        return $pitch->slotStartsAt($this->date, $this->start_time, $this->operatingHours($pitch));
    }

    public function endsAt(Pitch $pitch, ?string $sessionEnd = null): Carbon
    {
        return $pitch->slotEndsAt($this->date, $this->start_time, $sessionEnd ?? $this->end_time, $this->operatingHours($pitch));
    }

    /** Only called after the booking service has locked and checked this period. */
    public function markBooked(?RecurringSchedule $schedule = null): void
    {
        $this->status_before_booking = $this->status;
        if ($schedule) {
            $this->manual_price_before_recurring = $this->manual_price;
            $this->manual_price = $schedule->agreed_price;
            $this->is_recurring = true;
            $this->recurring_customer_name = $schedule->customer_name;
            $this->recurring_customer_phone = $schedule->customer_phone;
            $this->recurring_phone_key = $schedule->customer_phone_key;
            $this->recurring_schedule_id = $schedule->id;
        }
        $this->status = 'booked';
        $this->locked_by_user_id = null;
        $this->locked_until = null;
        $this->save();
    }

    /** الملعب الذي تنتمي إليه هذه الفترة */
    public function pitch(): BelongsTo
    {
        return $this->belongsTo(Pitch::class);
    }

    /**
     * المستخدم الذي قفل هذه الفترة مؤقتاً أثناء عملية الدفع الأونلاين.
     * يُستخدم لمنع تعارض الحجوزات المتزامنة (Race Condition).
     */
    public function lockedByUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'locked_by_user_id');
    }

    /**
     * الحجز النشط المرتبط بهذه الفترة (إن وُجد وغير ملغي).
     */
    public function booking(): HasOneThrough
    {
        return $this->hasOneThrough(Booking::class, BookingSlot::class, 'pitch_slot_id', 'id', 'id', 'booking_id')
            ->where('bookings.status', '!=', 'cancelled')->orderByDesc('bookings.id');
    }

    /**
     * جميع الحجوزات السابقة والحالية المرتبطة بهذه الفترة (سجل تاريخي).
     */
    public function bookings(): HasManyThrough
    {
        return $this->hasManyThrough(Booking::class, BookingSlot::class, 'pitch_slot_id', 'id', 'id', 'booking_id');
    }

    /**
     * جدول الحجز الأسبوعي الثابت الذي ولّد هذه الفترة تلقائياً.
     * يكون null للفترات العادية غير الدورية.
     */
    public function recurringSchedule(): BelongsTo
    {
        return $this->belongsTo(RecurringSchedule::class);
    }

    // =====================
    // Scopes
    // =====================

    /**
     * الفترات المتاحة للحجز عبر التطبيق (أونلاين).
     * تشمل: available, blocked_manual (مفتوحة للأونلاين لكن مقفولة لليدوي).
     * تستثني الفترات المقفولة مؤقتاً أثناء الدفع (locked_until لم تنته بعد).
     */
    public function scopeAvailableOnline(Builder $query): Builder
    {
        return $query->whereIn('status', ['available', 'blocked_manual'])
            ->where(function ($q) {
                $q->whereNull('locked_until')
                    ->orWhere('locked_until', '<=', now());
            });
    }

    /** A partner can take a walk-in or a weekly booking even when online sales are disabled. */
    public function scopeBookableManually(Builder $query): Builder
    {
        return $query->whereIn('status', ['available', 'blocked_online'])
            ->where('is_recurring', false)->whereNull('recurring_schedule_id')
            ->where(fn ($lock) => $lock->whereNull('locked_until')->orWhere('locked_until', '<=', now()))
            ->whereDoesntHave('bookings', fn ($bookings) => $bookings->where('status', '!=', 'cancelled'))
            ->withoutOverlappingReservation();
    }

    public function scopeInOperatingOrder(Builder $query, Pitch $pitch): Builder
    {
        return $query->orderByRaw('CASE WHEN pitch_slots.start_time < COALESCE(pitch_slots.day_opening_time, ?) THEN 1 ELSE 0 END', [$pitch->opening_time ?? '08:00:00'])
            ->orderBy('pitch_slots.start_time');
    }

    public function scopeBookableOnline(Builder $query, ?Tenant $tenant = null, bool $todayOnly = false): Builder
    {
        $sqlite = $this->getConnection()->getDriverName() === 'sqlite';
        $start = $this->slotTimestamp('pitch_slots', 'start_time', $sqlite);
        $end = $this->slotTimestamp('pitch_slots', 'end_time', $sqlite);
        $opening = "COALESCE(pitch_slots.day_opening_time, slot_pitch.opening_time, '08:00:00')";
        $openAt = $sqlite
            ? "datetime(date(pitch_slots.date) || ' ' || $opening)"
            : "TIMESTAMP(DATE(pitch_slots.date), $opening)";
        $fromOpen = $this->elapsedSeconds($openAt, $start, $sqlite);
        $length = $this->elapsedSeconds($start, $end, $sqlite);
        $duration = '(60 * COALESCE(slot_pitch.slot_duration_minutes, 60))';
        $closing = "COALESCE(pitch_slots.day_closing_time, slot_pitch.closing_time, '02:00:00')";
        $window = $sqlite ? $this->elapsedSeconds($opening, $closing, true) : "(TIME_TO_SEC($closing) - TIME_TO_SEC($opening))";

        return $this->afterVenueTime($query->availableOnline(), 'start_time', $tenant, $todayOnly, true)
            ->where('pitch_slots.online_price', '>', 0)
            ->where('pitch_slots.is_recurring', false)
            ->whereNull('pitch_slots.recurring_schedule_id')
            // An expired checkout is not reusable until the previous pending booking
            // has been cancelled by the lock cleanup transaction.
            ->whereDoesntHave('bookings', fn ($bookings) => $bookings->where('status', '!=', 'cancelled'))
            ->whereExists(function ($pitch) use ($fromOpen, $length, $duration, $window) {
                $pitch->selectRaw('1')->from('pitches as slot_pitch')
                    ->whereColumn('slot_pitch.id', 'pitch_slots.pitch_id')
                    ->whereRaw("$fromOpen >= 0 AND ($fromOpen % $duration) = 0 AND $length = $duration")
                    ->whereRaw("$fromOpen + $length <= CASE WHEN $window <= 0 THEN $window + 86400 ELSE $window END");
            })
            ->withoutOverlappingReservation();
    }

    public function scopeUpcoming(Builder $query, ?Tenant $tenant = null): Builder
    {
        return $this->afterVenueTime($query, 'start_time', $tenant);
    }

    public function scopeNotEnded(Builder $query, ?Tenant $tenant = null): Builder
    {
        return $this->afterVenueTime($query, 'end_time', $tenant);
    }

    private function afterVenueTime(Builder $query, string $column, ?Tenant $tenant = null, bool $todayOnly = false, bool $limitWindow = false): Builder
    {
        $sqlite = $this->getConnection()->getDriverName() === 'sqlite';
        $timestamp = $this->slotTimestamp('pitch_slots', $column, $sqlite);
        $oldest = $tenant ? VenueTime::now($tenant)->subDay() : now('UTC')->subDays(2);
        [$clock, $bindings, $zones] = $tenant
            ? ['?', [VenueTime::comparisonClock(now('UTC'), VenueTime::timezone($tenant))], [VenueTime::timezone($tenant)]]
            : VenueTime::localClockExpression();

        return $query->where('pitch_slots.date', '>=', $oldest->toDateString())
            ->whereExists(function ($pitch) use ($timestamp, $tenant, $clock, $bindings, $zones, $todayOnly, $limitWindow, $sqlite) {
                $pitch->selectRaw('1')->from('pitches as slot_pitch')
                    ->whereColumn('slot_pitch.id', 'pitch_slots.pitch_id');
                if (!$tenant) {
                    $pitch->join('tenants as venue_clock', 'venue_clock.id', '=', 'slot_pitch.tenant_id');
                }
                $pitch->whereRaw("$timestamp > ($clock)", $bindings);
                if ($limitWindow) {
                    // Reject legacy slots generated before we skipped local clock changes,
                    // including on shared marketplace searches across multiple time zones.
                    $end = $this->slotTimestamp('pitch_slots', 'end_time', $sqlite);
                    $from = now('UTC')->subDays(3)->getTimestamp();
                    $until = now('UTC')->addDays(VenueTime::BOOKABLE_DAYS + 3)->getTimestamp();
                    foreach ($zones as $zone) {
                        foreach (VenueTime::clockGaps($zone, $from, $until) as [$left, $right]) {
                            $pitch->where(function ($valid) use ($tenant, $zone, $timestamp, $end, $left, $right) {
                                $valid->whereRaw("$end <= ?", [gmdate('Y-m-d H:i:s', $left)])
                                    ->orWhereRaw("$timestamp >= ?", [gmdate('Y-m-d H:i:s', $right)]);
                                if (!$tenant) {
                                    $valid->orWhereRaw('COALESCE(venue_clock.timezone, ?) <> ?', [VenueTime::timezone(), $zone]);
                                }
                            });
                        }
                    }
                }
                if ($todayOnly) {
                    $pitch->whereRaw("DATE(pitch_slots.date) = DATE($clock)", $bindings);
                } elseif ($limitWindow) {
                    $days = VenueTime::BOOKABLE_DAYS;
                    $until = $sqlite ? "date($clock, '+$days days')" : "DATE_ADD(DATE($clock), INTERVAL $days DAY)";
                    $pitch->whereRaw("pitch_slots.date < $until", $bindings);
                }
            });
    }

    public function scopeForWeekday(Builder $query, int $weekday): Builder
    {
        $expression = $this->getConnection()->getDriverName() === 'sqlite'
            ? "CAST(strftime('%w', pitch_slots.date) AS INTEGER)"
            : 'DAYOFWEEK(pitch_slots.date) - 1';

        return $query->whereRaw("$expression = ?", [$weekday]);
    }

    /** Also protects existing reservations created before schedules were aligned to the grid. */
    public function scopeWithoutOverlappingReservation(Builder $query): Builder
    {
        $sqlite = $this->getConnection()->getDriverName() === 'sqlite';
        $start = $this->slotTimestamp('pitch_slots', 'start_time', $sqlite);
        $end = $this->slotTimestamp('pitch_slots', 'end_time', $sqlite);
        $reservedStart = $this->slotTimestamp('reserved', 'start_time', $sqlite);
        $reservedEnd = $this->slotTimestamp('reserved', 'end_time', $sqlite);
        $operatingDate = 'DATE(pitch_slots.date)';
        $previousDate = $sqlite ? "date($operatingDate, '-1 day')" : "DATE_SUB($operatingDate, INTERVAL 1 DAY)";
        $nextDate = $sqlite ? "date($operatingDate, '+1 day')" : "DATE_ADD($operatingDate, INTERVAL 1 DAY)";

        return $query->whereNotExists(function ($reserved) use ($start, $end, $reservedStart, $reservedEnd, $previousDate, $nextDate) {
            $reserved->selectRaw('1')->from('pitch_slots as reserved')
                ->join('pitches as slot_pitch', 'slot_pitch.id', '=', 'reserved.pitch_id')
                ->whereColumn('reserved.pitch_id', 'pitch_slots.pitch_id')
                ->whereColumn('reserved.id', '!=', 'pitch_slots.id')
                ->whereNull('reserved.deleted_at')
                ->where('reserved.status', 'booked')
                ->whereRaw("DATE(reserved.date) BETWEEN $previousDate AND $nextDate")
                ->whereRaw("$reservedStart < $end AND $reservedEnd > $start");
        });
    }

    private function slotTimestamp(string $slot, string $column, bool $sqlite): string
    {
        $opening = "COALESCE($slot.day_opening_time, slot_pitch.opening_time, '08:00:00')";
        $closing = "COALESCE($slot.day_closing_time, slot_pitch.closing_time, '02:00:00')";
        $offset = "(CASE WHEN $closing <= $opening AND $slot.start_time < $closing THEN 1 ELSE 0 END)";
        if ($column === 'end_time') {
            $offset .= " + (CASE WHEN $slot.end_time <= $slot.start_time THEN 1 ELSE 0 END)";
        }

        return $sqlite
            ? "datetime(date($slot.date) || ' ' || $slot.$column, '+' || ($offset) || ' days')"
            : "DATE_ADD(TIMESTAMP(DATE($slot.date), $slot.$column), INTERVAL ($offset) DAY)";
    }

    private function elapsedSeconds(string $start, string $end, bool $sqlite): string
    {
        return $sqlite ? "(unixepoch($end) - unixepoch($start))" : "TIMESTAMPDIFF(SECOND, $start, $end)";
    }

    /**
     * الفترات التي انتهت مدة قفلها المؤقت (للـ Cleanup Cron Job).
     * هذه الفترات يجب إعادة تعيين locked_by_user_id و locked_until لـ null.
     */
    public function scopeExpiredLocks(Builder $query): Builder
    {
        return $query->whereNotNull('locked_until')
            ->where('locked_until', '<=', now());
    }

    /**
     * هل هذه الفترة مقفولة مؤقتاً لعميل أثناء الدفع؟
     */
    public function isLocked(): bool
    {
        return $this->locked_until !== null && $this->locked_until->isFuture();
    }
}
