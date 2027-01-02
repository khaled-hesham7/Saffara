<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class BookingLink extends Model
{
    public const PERMISSION = 'bookings.link_player';

    protected $fillable = ['tenant_id', 'issued_by', 'booking_ids', 'token_hash', 'expires_at'];

    protected $hidden = ['token_hash', 'player_id'];

    protected $casts = [
        'booking_ids' => 'array',
        'expires_at' => 'datetime',
        'accepted_at' => 'datetime',
        'revoked_at' => 'datetime',
    ];

    public function status(): string
    {
        return match (true) {
            $this->revoked_at !== null => 'revoked',
            $this->accepted_at !== null => 'linked',
            now()->gte($this->expires_at) => 'expired',
            default => 'pending',
        };
    }

    /** Safe for the club: no token, account ID, name or current player contact details. */
    public function summary(): array
    {
        return [
            'id' => $this->id,
            'status' => $this->status(),
            'expires_at' => $this->expires_at->toIso8601String(),
            'accepted_at' => $this->accepted_at?->toIso8601String(),
            'revoked_at' => $this->revoked_at?->toIso8601String(),
        ];
    }
}
