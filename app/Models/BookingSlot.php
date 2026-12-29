<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\Pivot;

/** Historical time and price, independent of later edits to the pitch calendar. */
class BookingSlot extends Pivot
{
    protected $table = 'booking_slots';

    public $timestamps = false;
}
