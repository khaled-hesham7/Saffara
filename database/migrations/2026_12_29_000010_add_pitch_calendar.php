<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pitches', function (Blueprint $table) {
            $table->json('weekly_hours')->nullable();
            $table->json('date_exceptions')->nullable();
            $table->date('calendar_revised_on')->nullable();
        });

        Schema::table('pitch_slots', function (Blueprint $table) {
            // Preserve the operating-day boundary for SQL searches and historical reports.
            // Legacy rows without a snapshot continue to use the pitch defaults.
            $table->time('day_opening_time')->nullable();
            $table->time('day_closing_time')->nullable();
        });

        Schema::table('recurring_schedules', function (Blueprint $table) {
            $table->boolean('starts_next_day')->default(false);
        });
        // Before weekday rules existed all agreements used the pitch-wide hours.
        DB::table('recurring_schedules')->whereExists(function ($query) {
            $query->selectRaw('1')->from('pitches as p')->whereColumn('p.id', 'recurring_schedules.pitch_id')
                ->whereRaw("COALESCE(p.closing_time, '02:00:00') <= COALESCE(p.opening_time, '08:00:00')")
                ->whereRaw("recurring_schedules.start_time < COALESCE(p.closing_time, '02:00:00')");
        })->update(['starts_next_day' => true]);
    }

    public function down(): void
    {
        Schema::table('recurring_schedules', function (Blueprint $table) {
            $table->dropColumn('starts_next_day');
        });
        Schema::table('pitch_slots', function (Blueprint $table) {
            $table->dropColumn(['day_opening_time', 'day_closing_time']);
        });
        Schema::table('pitches', function (Blueprint $table) {
            $table->dropColumn(['weekly_hours', 'date_exceptions', 'calendar_revised_on']);
        });
    }
};
