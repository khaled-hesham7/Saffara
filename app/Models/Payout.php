<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Payout extends Model
{
    protected $fillable = [
        'tenant_id', 'requested_by', 'idempotency_key', 'amount', 'currency', 'status',
        'reviewed_by', 'reviewed_at', 'transaction_id', 'rejection_reason',
    ];

    protected $casts = [
        'amount' => 'decimal:3',
        'reviewed_at' => 'datetime',
    ];

    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }
}
