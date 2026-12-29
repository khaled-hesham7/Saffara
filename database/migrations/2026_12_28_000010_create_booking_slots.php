<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('bookings', function (Blueprint $table) {
            $table->unsignedSmallInteger('period_count')->default(1);
        });
        Schema::create('booking_slots', function (Blueprint $table) {
            $table->foreignId('booking_id')->constrained()->cascadeOnDelete();
            $table->foreignId('pitch_slot_id')->constrained()->restrictOnDelete();
            $table->unsignedSmallInteger('position');
            $table->date('slot_date');
            $table->time('slot_start');
            $table->time('slot_end');
            $table->decimal('price', 9, 3);
            $table->primary(['booking_id', 'pitch_slot_id']);
            $table->unique(['booking_id', 'position']);
            $table->index(['pitch_slot_id', 'booking_id']);
        });

        // Retain the original booking IDs, payment references and historical cancellations.
        DB::table('booking_slots')->insertUsing(
            ['booking_id', 'pitch_slot_id', 'position', 'slot_date', 'slot_start', 'slot_end', 'price'],
            DB::table('bookings as b')->join('pitch_slots as s', 's.id', '=', 'b.pitch_slot_id')
                ->selectRaw('b.id, s.id, 0, s.date, s.start_time, s.end_time, b.unit_price')
        );
    }

    public function down(): void
    {
        if (DB::table('bookings')->where('period_count', '>', 1)->exists()) {
            throw new RuntimeException('Cannot discard the periods of multi-slot bookings.');
        }
        Schema::dropIfExists('booking_slots');
        Schema::table('bookings', fn (Blueprint $table) => $table->dropColumn('period_count'));
    }
};
