<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (in_array(DB::getDriverName(), ['mysql', 'mariadb'], true)) {
            // Two prepaid custom terms can already cross the 2038 TIMESTAMP limit.
            // Payment period boundaries themselves are DATE columns, not TIMESTAMP.
            Schema::table('tenants', function (Blueprint $table) {
                $table->dateTime('subscription_expires_at')->nullable()->change();
            });
        }
    }

    public function down(): void
    {
        if (in_array(DB::getDriverName(), ['mysql', 'mariadb'], true)) {
            if (DB::table('tenants')->whereNotBetween('subscription_expires_at', [
                '1970-01-01 00:00:01', '2038-01-19 03:14:07',
            ])->exists()) {
                throw new RuntimeException('A prepaid subscription exceeds the TIMESTAMP range. Keep the DATETIME column.');
            }

            Schema::table('tenants', function (Blueprint $table) {
                $table->timestamp('subscription_expires_at')->nullable()->change();
            });
        }
    }
};
