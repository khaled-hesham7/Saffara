<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('shifts', function (Blueprint $table) {
            $table->decimal('opening_cash', 15, 3)->default(0);
            $table->decimal('drawer_expenses', 15, 3)->default(0);
            $table->string('close_type', 32)->nullable();
        });

        Schema::table('expenses', function (Blueprint $table) {
            // Null means external funds, including historical expenses of unknown origin.
            $table->foreignId('shift_id')->nullable()->constrained()->restrictOnDelete();
            $table->index(['shift_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::table('expenses', function (Blueprint $table) {
            $table->dropForeign(['shift_id']);
            $table->dropIndex(['shift_id', 'status']);
            $table->dropColumn('shift_id');
        });

        Schema::table('shifts', function (Blueprint $table) {
            $table->dropColumn(['opening_cash', 'drawer_expenses', 'close_type']);
        });
    }
};
