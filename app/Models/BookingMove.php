<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class BookingMove extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['booking_id', 'last_payment_id', 'previous', 'destination', 'actor', 'reason'];

    protected $casts = [
        'previous' => 'array',
        'destination' => 'array',
        'actor' => 'array',
    ];
}
