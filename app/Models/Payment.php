<?php

namespace App\Models;

use App\Support\ActionActor;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class Payment extends Model
{
    use HasFactory, SoftDeletes;

    protected $fillable = [
        'shift_id',
        'collection_key',
        'tenant_id',
        'booking_id',
        'booking_move_id',
        'created_by_user_id',
        'payment_code',
        'payment_type',
        'payment_method',
        'transaction_id',
        'amount',
        'currency',
        'status',
        'notes',
        'paid_at',
        'payload',
    ];

    protected $hidden = ['recorded_by_actor'];

    protected $casts = [
        'amount'  => 'decimal:3',
        'paid_at' => 'datetime',
        'payload' => 'array',
        'recorded_by_actor' => 'array',
    ];

    protected static function booted(): void
    {
        static::saving(function (Payment $payment) {
            if (!$payment->isDirty('status') || $payment->status !== 'completed' || $payment->recorded_by_actor !== null) {
                return;
            }

            // A transfer refund may be requested by a player or employee, but only
            // the platform reviewer actually posts it. Never assign it to a cash shift.
            $cash = $payment->payment_method === 'cash';
            $id = $cash ? $payment->created_by_user_id : ($payment->payload['reviewed_by'] ?? null);
            if (!$id) {
                return; // Includes reconstructed payments for legacy balances.
            }
            $actor = User::whereKey($id)->when($cash, fn ($q) => $q->where('tenant_id', $payment->tenant_id))->first();
            if ($actor?->hasRole($cash ? ['tenant_owner', 'tenant_staff'] : 'super_admin')) {
                $payment->recorded_by_actor = ActionActor::snapshot($actor, $cash ? $payment->shift_id : null);
            }
        });
    }

    public function refundKind(): ?string
    {
        return self::refundKindFor($this->payment_type, $this->booking_move_id);
    }

    public static function refundKindFor(string $type, ?int $moveId): ?string
    {
        if ($type !== 'refund') {
            return null;
        }

        return $moveId ? 'price_difference' : 'cancellation';
    }

    // =====================
    // Relationships
    // =====================

    /** الحجز المرتبط بهذه الدفعة */
    public function booking(): BelongsTo
    {
        return $this->belongsTo(Booking::class);
    }

    /** النادي المرتبط بهذه الدفعة (للتقارير المالية السريعة بدون join) */
    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }

    /**
     * الموظف/المسؤول الذي سجّل هذه الدفعة يدوياً في اللوحة.
     * يكون null للمدفوعات الأونلاين التي تُسجَّل تلقائياً عبر webhook.
     */
    public function createdByUser(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_user_id');
    }
}
