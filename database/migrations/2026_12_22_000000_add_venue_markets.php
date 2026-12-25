<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tenants', function (Blueprint $table) {
            $table->char('country_code', 2)->nullable();
            $table->string('timezone', 64)->nullable();
        });

        Schema::table('bookings', function (Blueprint $table) {
            $table->string('currency', 3)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('bookings', fn (Blueprint $table) => $table->dropColumn('currency'));
        Schema::table('tenants', fn (Blueprint $table) => $table->dropColumn(['country_code', 'timezone']));
    }
};
