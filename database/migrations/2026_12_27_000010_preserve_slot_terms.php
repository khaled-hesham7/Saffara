<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pitch_slots', function (Blueprint $table) {
            // A reservation temporarily replaces the channel restrictions and, for
            // weekly bookings, the ordinary price. Keep them on the slot itself.
            $table->string('status_before_booking', 20)->nullable();
            $table->decimal('manual_price_before_recurring', 9, 3)->nullable();
            $table->boolean('is_price_override')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('pitch_slots', function (Blueprint $table) {
            $table->dropColumn(['status_before_booking', 'manual_price_before_recurring', 'is_price_override']);
        });
    }
};
