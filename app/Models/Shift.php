<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Shift extends Model
{
    protected $fillable = [
        'tenant_id', 'staff_id', 'currency', 'status',
        'opened_at', 'opened_by_user_id', 'closed_at', 'closed_by_user_id',
        'confirmed_at', 'confirmed_by_user_id', 'closing_notes', 'confirmation_notes',
        'opening_cash', 'collected_cash', 'refunded_cash', 'drawer_expenses', 'expected_cash',
        'close_type', 'declared_cash', 'received_cash', 'variance',
    ];

    protected $casts = [
        'opened_at' => 'datetime',
        'closed_at' => 'datetime',
        'confirmed_at' => 'datetime',
        'opening_cash' => 'decimal:3',
        'drawer_expenses' => 'decimal:3',
        'collected_cash' => 'decimal:3',
        'refunded_cash' => 'decimal:3',
        'expected_cash' => 'decimal:3',
        'declared_cash' => 'decimal:3',
        'received_cash' => 'decimal:3',
        'variance' => 'decimal:3',
    ];

    public function staff(): BelongsTo
    {
        return $this->belongsTo(User::class, 'staff_id')->withTrashed();
    }

    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    public function expenses(): HasMany
    {
        return $this->hasMany(Expense::class);
    }
}
