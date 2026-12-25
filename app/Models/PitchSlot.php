<?php

namespace App\Models;

use App\Support\VenueTime;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\SoftDeletes;

class PitchSlot extends Model
{
    use HasFactory, SoftDeletes;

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
        'online_price' => 'decimal:3',
        'is_recurring' => 'boolean',
        'locked_until' => 'datetime',
    ];

    // =====================
    // Relationships
    // =====================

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
    public function booking(): HasOne
    {
        return $this->hasOne(Booking::class, 'pitch_slot_id')
            ->where('status', '!=', 'cancelled')
            ->latestOfMany();
    }

    /**
     * جميع الحجوزات السابقة والحالية المرتبطة بهذه الفترة (سجل تاريخي).
     */
    public function bookings()
    {
        return $this->hasMany(Booking::class, 'pitch_slot_id');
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
                    ->orWhere('locked_until', '<', now());
            });
    }

    public function scopeBookableOnline(Builder $query, ?Tenant $tenant = null, bool $todayOnly = false): Builder
    {
        $sqlite = $this->getConnection()->getDriverName() === 'sqlite';
        $start = $this->slotTimestamp('pitch_slots', 'start_time', $sqlite);
        $end = $this->slotTimestamp('pitch_slots', 'end_time', $sqlite);
        $opening = "COALESCE(slot_pitch.opening_time, '08:00:00')";
        $openAt = $sqlite
            ? "datetime(date(pitch_slots.date) || ' ' || $opening)"
            : "TIMESTAMP(DATE(pitch_slots.date), $opening)";
        $fromOpen = $this->elapsedSeconds($openAt, $start, $sqlite);
        $length = $this->elapsedSeconds($start, $end, $sqlite);
        $duration = '(60 * COALESCE(slot_pitch.slot_duration_minutes, 60))';
        $closing = "COALESCE(slot_pitch.closing_time, '02:00:00')";
        $window = $sqlite ? $this->elapsedSeconds($opening, $closing, true) : "(TIME_TO_SEC($closing) - TIME_TO_SEC($opening))";

        return $this->afterVenueTime($query->availableOnline(), 'start_time', $tenant, $todayOnly)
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

    private function afterVenueTime(Builder $query, string $column, ?Tenant $tenant = null, bool $todayOnly = false): Builder
    {
        $sqlite = $this->getConnection()->getDriverName() === 'sqlite';
        $timestamp = $this->slotTimestamp('pitch_slots', $column, $sqlite);
        $oldest = $tenant ? VenueTime::now($tenant)->subDay() : now('UTC')->subDays(2);
        [$clock, $bindings] = $tenant
            ? ['?', [VenueTime::now($tenant)->toDateTimeString()]]
            : VenueTime::localClockExpression();

        return $query->where('pitch_slots.date', '>=', $oldest->toDateString())
            ->whereExists(function ($pitch) use ($timestamp, $tenant, $clock, $bindings, $todayOnly) {
                $pitch->selectRaw('1')->from('pitches as slot_pitch')
                    ->whereColumn('slot_pitch.id', 'pitch_slots.pitch_id');
                if (!$tenant) {
                    $pitch->join('tenants as venue_clock', 'venue_clock.id', '=', 'slot_pitch.tenant_id');
                }
                $pitch->whereRaw("$timestamp > ($clock)", $bindings);
                if ($todayOnly) {
                    $pitch->whereRaw("DATE(pitch_slots.date) = DATE($clock)", $bindings);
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
        $opening = "COALESCE(slot_pitch.opening_time, '08:00:00')";
        $closing = "COALESCE(slot_pitch.closing_time, '02:00:00')";
        $offset = "(CASE WHEN $closing <= $opening AND $slot.start_time < $opening THEN 1 ELSE 0 END)";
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
            ->where('locked_until', '<', now());
    }

    /**
     * هل هذه الفترة مقفولة مؤقتاً لعميل أثناء الدفع؟
     */
    public function isLocked(): bool
    {
        return $this->locked_until !== null && $this->locked_until->isFuture();
    }
}
