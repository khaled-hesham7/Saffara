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
        $day = $date->toDateString();
        // Compare wall-clock times before assigning the local timezone.
        $start = Carbon::parse("$day $time", 'UTC');
        $opening = Carbon::parse($day.' '.($this->opening_time ?? '08:00:00'), 'UTC');
        $closing = Carbon::parse($day.' '.($this->closing_time ?? '02:00:00'), 'UTC');

        if ($closing->lte($opening) && $start->lt($opening)) {
            $start->addDay();
        }

        return Carbon::parse($start->toDateTimeString(), VenueTime::timezone($this->tenant));
    }

    public function slotEndsAt(CarbonInterface $date, string $startTime, string $endTime): Carbon
    {
        $start = $this->slotStartsAt($date, $startTime);
        $endDate = $start->copy();
        if (Carbon::parse($endTime, 'UTC')->lte(Carbon::parse($startTime, 'UTC'))) {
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

    /** @return array<string, string> Operating-day start and end times for complete slots. */
    public function slotGrid(CarbonInterface $date, ?string $openingTime = null, ?string $closingTime = null): array
    {
        $day = $date->toDateString();
        $start = Carbon::parse($day.' '.($openingTime ?? $this->opening_time ?? '08:00:00'), 'UTC');
        $close = Carbon::parse($day.' '.($closingTime ?? $this->closing_time ?? '02:00:00'), 'UTC');
        if ($close->lte($start)) {
            $close->addDay();
        }

        $duration = max(1, (int) ($this->slot_duration_minutes ?? 60));
        $grid = [];
        for ($end = $start->copy()->addMinutes($duration); $end->lte($close); $end->addMinutes($duration)) {
            $grid[$start->format('H:i:s')] = $end->format('H:i:s');
            $start->addMinutes($duration);
        }

        return $grid;
    }
}
