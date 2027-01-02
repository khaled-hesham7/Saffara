<?php

namespace App\Models;

use App\Support\CustomerPhone;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Booking extends Model
{
    use HasFactory, SoftDeletes;

    public const STATUSES = ['pending_payment', 'confirmed', 'completed', 'cancelled', 'no_show'];

    protected $fillable = [
        'booking_code',
        'receipt_details',
        'created_by_actor',
        'cancelled_by_actor',
        'tenant_id',
        'pitch_id',
        'pitch_slot_id',
        'period_count',
        'user_id',
        'recurring_schedule_id',
        'customer_name',
        'customer_phone',
        'notes',
        'currency',
        'booking_type',
        'unit_price',
        'total_price',
        'deposit_amount',
        'paid_amount',
        'remaining_amount',
        'commission_amount',
        'settles_at',
        'status',
        'cancellation_reason',
        'cancelled_at',
    ];

    protected $hidden = ['receipt_details', 'created_by_actor', 'cancelled_by_actor', 'has_refund', 'customer_phone_key', 'booking_link_id', 'bookingLink'];

    protected $casts = [
        'receipt_details'   => 'array',
        'created_by_actor'  => 'array',
        'cancelled_by_actor' => 'array',
        'period_count'      => 'integer',
        'unit_price'        => 'decimal:3',
        'total_price'       => 'decimal:3',
        'deposit_amount'    => 'decimal:3',
        'paid_amount'       => 'decimal:3',
        'remaining_amount'  => 'decimal:3',
        'commission_amount' => 'decimal:3',
        'settles_at'        => 'datetime',
        'cancelled_at'      => 'datetime',
    ];

    protected static function booted(): void
    {
        static::saving(CustomerPhone::capture(...));

        // Single-period bookings also come from recurring collections, imports and seeders.
        static::created(function (Booking $booking) {
            if (($booking->period_count ?? 1) === 1) {
                $slot = $booking->slot()->withTrashed()->firstOrFail();
                $booking->periods()->attach($booking->pitch_slot_id, [
                    'position' => 0,
                    'slot_date' => $slot->date->toDateString(),
                    'slot_start' => $slot->start_time,
                    'slot_end' => $slot->end_time,
                    'price' => $booking->unit_price,
                ]);
            }
        });
    }

    public function periods(): BelongsToMany
    {
        return $this->belongsToMany(PitchSlot::class, 'booking_slots')
            ->withPivot(['position', 'slot_date', 'slot_start', 'slot_end', 'price'])->orderByPivot('position');
    }

    public function items(): HasMany
    {
        return $this->hasMany(BookingSlot::class)->orderBy('position');
    }

    /** Older imports may lack a snapshot. Never move an existing settlement when a pitch changes its hours. */
    public function settlementTime(Tenant $tenant): ?CarbonInterface
    {
        if ($this->settles_at !== null) {
            return $this->settles_at;
        }

        $slot = $this->slot;
        $pitch = $this->pitch;
        if (!$pitch || !$slot || $pitch->tenant_id !== $tenant->id || $slot->pitch_id !== $pitch->id) {
            return null;
        }

        // Legacy walk-ins may have no end snapshot. A continuous session spans at
        // most one operating day; only its final period decides the end date.
        $end = $this->period_count > 1 ? $this->items->last()?->slot_end : null;

        return $slot->endsAt($pitch->setRelation('tenant', $tenant), $end)->utc();
    }

    public function scopeWithRefundFlag(Builder $query): Builder
    {
        return $query->withExists([
            'refundEntries as has_refund' => fn ($refunds) => $refunds->whereColumn('payments.tenant_id', 'bookings.tenant_id'),
        ]);
    }

    /** The end of play and the pitch's closing time are different deadlines. */
    public function scopeWithAttendanceTimes(Builder $query): Builder
    {
        return $query->afterQuery(function ($bookings) {
            $unpaid = $bookings->whereNotIn('status', ['cancelled', 'pending_payment'])
                ->filter(fn (Booking $booking) => $booking->paid_amount < $booking->total_price);
            $unpaid->loadMissing([
                'pitch' => fn ($pitch) => $pitch->withTrashed(),
                'slot' => fn ($slot) => $slot->withTrashed(),
            ]);
            $unpaid->whereNull('settles_at')->where('period_count', '>', 1)->loadMissing('items');
        });
    }

    public function scopeWithHistoryDetails(Builder $query): Builder
    {
        return $query->withRefundFlag()->with([
            'items',
            'tenant' => fn ($tenant) => $tenant->withTrashed(),
            'pitch' => fn ($pitch) => $pitch->withTrashed(),
            'slot' => fn ($slot) => $slot->withTrashed(),
        ]);
    }

    public function bookingLink(): BelongsTo
    {
        return $this->belongsTo(BookingLink::class);
    }

    /** A phone match is never a read grant. Keep the OR inside all booking/receipt filters. */
    public function scopeVisibleToPlayer(Builder $query, User $player): Builder
    {
        return $query->where(fn (Builder $scope) => $scope
            ->where('bookings.user_id', $player->id)
            ->orWhere(fn (Builder $manual) => $manual
                ->where('bookings.booking_type', 'manual')->whereNull('bookings.user_id')
                ->whereHas('bookingLink', fn (Builder $links) => $links
                    ->whereColumn('booking_links.tenant_id', 'bookings.tenant_id')
                    ->where('player_id', $player->id)->whereNotNull('accepted_at')->whereNull('revoked_at'))));
    }

    public function refundEntries(): HasMany
    {
        // Only cancellation refunds determine whether a cancellation retained money.
        return $this->payments()->where('payment_type', 'refund')->whereNull('booking_move_id')
            ->whereIn('status', ['pending', 'completed']);
    }

    /** Cash still allocated to an online booking, excluding prior price adjustments. */
    public function cashBalance(): string
    {
        return (string) $this->payments()->where('tenant_id', $this->tenant_id)->where('currency', $this->currency ?? $this->tenant->currency)
            ->where('status', 'completed')->where('payment_method', 'cash')
            ->selectRaw("COALESCE(SUM(CASE WHEN payment_type = 'refund' THEN -amount ELSE amount END), 0) AS balance")
            ->value('balance');
    }

    // =====================
    // Relationships
    // =====================

    /** النادي الذي تم الحجز فيه */
    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }

    /** الملعب المحجوز */
    public function pitch(): BelongsTo
    {
        return $this->belongsTo(Pitch::class);
    }

    /** الفترة الزمنية (slot) المحجوزة */
    public function slot(): BelongsTo
    {
        return $this->belongsTo(PitchSlot::class, 'pitch_slot_id');
    }

    /**
     * المستخدم (اللاعب) الذي قام بالحجز أونلاين.
     * يكون null للحجوزات اليدوية التي سجّلها الكابتن بدون حساب.
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * الجدول الأسبوعي الثابت الذي ولّد هذا الحجز تلقائياً.
     * يكون null للحجوزات العادية الفردية.
     */
    public function recurringSchedule(): BelongsTo
    {
        return $this->belongsTo(RecurringSchedule::class);
    }

    /** كل الدفعات المرتبطة بهذا الحجز (عربون، دفعة كاملة، باقي، استرداد) */
    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }
}
