<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Str;

/** A change creates a new reviewable version, not an edit to a previously approved destination. */
final class PayoutAccount extends Model
{
    protected $fillable = [
        'tenant_id', 'submitted_by', 'replaces_id', 'currency', 'details', 'status',
        'reviewed_by', 'reviewed_at', 'rejection_reason', 'archived_at', 'archived_by',
    ];

    protected $hidden = ['details'];

    protected $casts = [
        'details' => 'encrypted:array',
        'reviewed_at' => 'datetime',
        'archived_at' => 'datetime',
    ];

    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Tenant::class);
    }

    public function scopeCurrent(Builder $query): Builder
    {
        return $query->whereNull('archived_at');
    }

    /** Listings and wallet-only grants must never reveal full bank details. */
    public static function masked(array $details): array
    {
        $identifier = match ($details['method']) {
            'instapay' => Str::before($details['instapay_address'], '@'),
            'vodafone_cash' => $details['phone'],
            'bank_transfer' => $details['iban'] ?? $details['account_number'],
        };

        $visible = strlen($identifier) > 6 ? 4 : max(0, strlen($identifier) - 2);

        return [
            'method' => $details['method'],
            'destination_hint' => '****'.($visible ? substr($identifier, -$visible) : ''),
        ];
    }
}
