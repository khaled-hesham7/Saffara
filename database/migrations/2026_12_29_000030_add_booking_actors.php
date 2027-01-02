<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A receipt identifies the collector, not necessarily the booking creator.
        // Leave historical actors unknown rather than guessing from the payment ledger.
        foreach (['bookings', 'recurring_schedules'] as $table) {
            Schema::table($table, function (Blueprint $table) {
                $table->json('created_by_actor')->nullable();
                $table->json('cancelled_by_actor')->nullable();
            });
        }
    }

    public function down(): void
    {
        foreach (['bookings', 'recurring_schedules'] as $table) {
            Schema::table($table, function (Blueprint $table) {
                $table->dropColumn(['created_by_actor', 'cancelled_by_actor']);
            });
        }
    }
};
