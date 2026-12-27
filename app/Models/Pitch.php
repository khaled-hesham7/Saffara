<?php

namespace App\Models;

use App\Support\VenueTime;
use Carbon\Carbon;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\DB;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\InteractsWithMedia;

class Pitch extends Model implements HasMedia
{
    use HasFactory, InteractsWithMedia, SoftDeletes;

    protected $fillable = [
        'tenant_id',
        'name',
        'description',
        'sport_type',
        'court_size',
        'surface_type',
        'is_indoor',
        'manual_day_price',
        'manual_night_price',
        'online_day_price',
        'online_night_price',
        'night_start_at',
        'opening_time',
        'closing_time',
        'slot_duration_minutes',
        'amenities',
        'status',
    ];

    protected $casts = [
        'is_indoor'             => 'boolean',
        'slot_duration_minutes' => 'integer',
        'manual_day_price'      => 'decimal:3',
        'manual_night_price'    => 'decimal:3',
        'online_day_price'      => 'decimal:3',
        'online_night_price'    => 'decimal:3',
        'amenities'             => 'array',
    ];

    protected static function booted(): void
    {
        // Keep pitch-wide closures separate from blocks and reservations so reopening
        // does not turn historical maintenance into empty, bookable hours.
        static::saved(function (Pitch $pitch) {
            if (!$pitch->isDirty('status')) {
                return;
            }

            $wasOpen = ($pitch->getOriginal('status') ?? 'active') === 'active';
            $open = $pitch->status === 'active';
            if ($wasOpen === $open) {
                return;
            }

            $closures = DB::table('pitch_closures');
            if ($open) {
                $closures->where('pitch_id', $pitch->id)->whereNull('reopened_at')->update(['reopened_at' => now()]);
            } else {
                $closures->insert(['pitch_id' => $pitch->id, 'closed_at' => now()]);
            }
        });
    }

    // =====================
    // Relationships
    // =====================

    /** النادي المالك لهذا الملعب */
    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }

    /** قواعد التسعير الديناميكي لهذا الملعب */
    public function pricingRules(): HasMany
    {
        return $this->hasMany(PitchPricingRule::class);
    }

    /** الفترات الزمنية (slots) الخاصة بهذا الملعب */
    public function slots(): HasMany
    {
        return $this->hasMany(PitchSlot::class);
    }

    /** كل الحجوزات التي تمت على هذا الملعب */
    public function bookings(): HasMany
    {
        return $this->hasMany(Booking::class);
    }

    /** الجداول الأسبوعية الثابتة على هذا الملعب */
    public function recurringSchedules(): HasMany
    {
        return $this->hasMany(RecurringSchedule::class);
    }

    // =====================
    // Scopes
    // =====================

    /** الملاعب النشطة فقط */
    public function scopeActive(Builder $query): Builder
    {
        return $query->where('status', 'active');
    }

    // =====================
    // Media Collections
    // =====================
    public function registerMediaCollections(): void
    {
        $this->addMediaCollection('images');
        $this->addMediaCollection('videos');
    }

    public function slotStartsAt(CarbonInterface $date, string $time): Carbon
    {
        $opening = VenueTime::minute($this->opening_time ?? '08:00');
        $closing = VenueTime::minute($this->closing_time ?? '02:00');
        $day = $closing <= $opening && VenueTime::minute($time) < $closing
            ? $date->copy()->addDay() : $date;

        return Carbon::parse($day->toDateString().' '.$time, VenueTime::timezone($this->tenant));
    }

    public function slotEndsAt(CarbonInterface $date, string $startTime, string $endTime): Carbon
    {
        $start = $this->slotStartsAt($date, $startTime);
        $endDate = $start->copy();
        if (VenueTime::minute($endTime) <= VenueTime::minute($startTime)) {
            $endDate->addDay();
        }

        return Carbon::parse($endDate->toDateString().' '.$endTime, VenueTime::timezone($this->tenant));
    }

    public function hasUpcomingSlots(CarbonInterface $date): bool
    {
        $now = VenueTime::now($this->tenant);

        foreach (array_keys($this->slotGrid($date)) as $time) {
            if ($this->slotStartsAt($date, $time)->gt($now)) {
                return true;
            }
        }

        return false;
    }

    /** Theoretical daily capacity, independent of existing reservations and blocks. */
    public function scheduleSummary(): array
    {
        $minutes = VenueTime::minutesBetween($this->opening_time ?? '08:00', $this->closing_time ?? '02:00');
        $duration = max(1, $this->slot_duration_minutes ?? 60);
        $count = intdiv($minutes, $duration);
        $unused = $minutes % $duration;

        return [
            'operating_minutes' => $minutes,
            'slots_per_day' => $count,
            'window_days' => VenueTime::BOOKABLE_DAYS,
            'slots_per_window' => $count * VenueTime::BOOKABLE_DAYS,
            'unused_minutes' => $unused,
            'warning' => $unused ? "يتبقى {$unused} دقيقة قبل الإغلاق لا تكفي لفترة حجز كاملة." : null,
        ];
    }

    /** @return array<string, string> Operating-day start and end times for complete slots. */
    public function slotGrid(CarbonInterface $date, ?string $openingTime = null, ?string $closingTime = null): array
    {
        // Calendar arithmetic must not skip local midnight or repeat a time label.
        $midnight = $date->copy()->shiftTimezone('UTC')->startOfDay()->getTimestamp();
        $gaps = VenueTime::clockGaps(VenueTime::timezone($this->tenant), $midnight - 86400, $midnight + 3 * 86400);

        return $this->buildSlotGrid($openingTime, $closingTime, $midnight, $gaps);
    }

    /** Weekly templates are independent of a one-off clock change on today's date. */
    public function nominalSlotGrid(): array
    {
        return $this->buildSlotGrid(null, null, 0, []);
    }

    private function buildSlotGrid(?string $openingTime, ?string $closingTime, int $midnight, array $gaps): array
    {
        $opening = $openingTime ?? $this->opening_time ?? '08:00';
        $start = VenueTime::minute($opening);
        $close = $start + VenueTime::minutesBetween($opening, $closingTime ?? $this->closing_time ?? '02:00');
        $duration = max(1, $this->slot_duration_minutes ?? 60);
        $grid = [];
        // Format minute offsets as clock labels; the slot's operating date never changes at midnight.
        for (; $start + $duration <= $close; $start += $duration) {
            foreach ($gaps as [$from, $until]) {
                if ($midnight + $start * 60 < $until && $midnight + ($start + $duration) * 60 > $from) {
                    continue 2;
                }
            }
            $grid[gmdate('H:i:s', $start * 60)] = gmdate('H:i:s', ($start + $duration) * 60);
        }

        return $grid;
    }
}
