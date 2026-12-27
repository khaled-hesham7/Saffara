<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        // SQLite retains the time portion Eloquent used to append to DATE fields.
        if (DB::connection()->getDriverName() !== 'sqlite') {
            return;
        }

        DB::table('pitch_slots')->where('date', 'like', '% 00:00:00')
            ->update(['date' => DB::raw('date(date)')]);
        DB::table('recurring_schedules')->update([
            'start_date' => DB::raw('date(start_date)'),
            'end_date' => DB::raw('date(end_date)'),
        ]);
    }

    public function down(): void
    {
        // Date-only values are valid before and after this correction.
    }
};
