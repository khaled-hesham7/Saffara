<?php

namespace App\Models;

use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Booking extends Model
{
    use HasFactory, SoftDeletes;

    public const STATUSES = ['pending_payment', 'confirmed', 'completed', 'cancelled', 'no_show'];

    protected $fillable = [
        'booking_code',
        'tenant_id',
        'pitch_id',
        'pitch_slot_id',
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

    protected $casts = [
        'unit_price'        => 'decimal:3',
        'total_price'       => 'decimal:3',
        'deposit_amount'    => 'decimal:3',
        'paid_amount'       => 'decimal:3',
        'remaining_amount'  => 'decimal:3',
        'commission_amount' => 'decimal:3',
        'settles_at'        => 'datetime',
        'cancelled_at'      => 'datetime',
    ];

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

        return $pitch->setRelation('tenant', $tenant)->slotEndsAt($slot->date, $slot->start_time, $slot->end_time)->utc();
    }

    public function scopeWithHistoryDetails(Builder $query): Builder
    {
        return $query->with([
            'tenant' => fn ($tenant) => $tenant->withTrashed(),
            'pitch' => fn ($pitch) => $pitch->withTrashed(),
            'slot' => fn ($slot) => $slot->withTrashed(),
        ]);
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
