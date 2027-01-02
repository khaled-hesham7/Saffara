<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\InteractsWithMedia;
use Spatie\Sluggable\HasSlug;
use Spatie\Sluggable\SlugOptions;

class Tenant extends Model implements HasMedia
{
    use HasFactory, InteractsWithMedia, SoftDeletes, HasSlug;

    public function getSlugOptions(): SlugOptions
    {
        return SlugOptions::create()
            ->generateSlugsFrom('name')
            ->saveSlugsTo('slug');
    }

    protected $fillable = [
        'owner_id',
        'name',
        'slug',
        'company_name',
        'description',
        'amenities',
        'city',
        'phone',
        'address',
        'latitude',
        'longitude',
        'preferred_plan',
        'status',
        'rejection_reason',
        'subscription_price',
        'subscription_billing_period',
        'subscription_period_days',
        'subscription_starts_at',
        'subscription_expires_at',
        'commission_type',
        'commission_rate',
        'online_payment_mode',
        'online_payment_value',
        'cancellation_deadline_hours',
        'currency',
        'country_code',
        'timezone',
    ];

    protected $casts = [
        'subscription_price'          => 'decimal:3',
        'subscription_period_days'    => 'integer',
        'commission_rate'             => 'decimal:3',
        'online_payment_value'        => 'decimal:3',
        'subscription_starts_at'      => 'datetime',
        'subscription_expires_at'     => 'datetime',
        'latitude'                    => 'float',
        'longitude'                   => 'float',
        'amenities'                   => 'array',
        'cancellation_deadline_hours' => 'integer',
    ];

    public function hasExpiredSubscription(): bool
    {
        return (float) $this->subscription_price > 0
            && $this->subscription_expires_at !== null
            && $this->subscription_expires_at->lte(now());
    }

    public function countryCode(): ?string
    {
        return $this->country_code ?? ($this->currency === 'EGP' ? 'EG' : null);
    }

    public function isOperational(): bool
    {
        return $this->status === 'active' && !$this->hasExpiredSubscription();
    }

    public function scopeOperational(Builder $query): Builder
    {
        return $query->where('tenants.status', 'active')
            ->where(function (Builder $query) {
                $query->where('tenants.subscription_price', '<=', 0)
                    ->orWhereNull('tenants.subscription_expires_at')
                    ->orWhere('tenants.subscription_expires_at', '>', now());
            });
    }

    // =====================
    // Relationships
    // =====================

    /** المالك/صاحب النادي (owner_id → users) */
    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_id');
    }

    /** كل المستخدمين المنتسبين لهذا النادي (موظفون + مالك) */
    public function users(): HasMany
    {
        return $this->hasMany(User::class);
    }

    /** الملاعب الخاصة بهذا النادي */
    public function pitches(): HasMany
    {
        return $this->hasMany(Pitch::class);
    }

    /** كل الحجوزات التي تمت في هذا النادي */
    public function bookings(): HasMany
    {
        return $this->hasMany(Booking::class);
    }

    /** كل المدفوعات الخاصة بحجوزات هذا النادي */
    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    /** الجداول الأسبوعية الثابتة في هذا النادي */
    public function recurringSchedules(): HasMany
    {
        return $this->hasMany(RecurringSchedule::class);
    }

    /** فواتير ومدفوعات الاشتراك المدفوعة من هذا النادي */
    public function subscriptionPayments(): HasMany
    {
        return $this->hasMany(SubscriptionPayment::class);
    }

    public function payouts(): HasMany
    {
        return $this->hasMany(Payout::class);
    }

    // =====================
    // Media Collections
    // =====================
    public function registerMediaCollections(): void
    {
        $this->addMediaCollection('logo')->singleFile();
        $this->addMediaCollection('images');
    }
}
