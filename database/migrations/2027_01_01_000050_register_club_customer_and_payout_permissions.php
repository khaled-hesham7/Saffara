<?php

use Database\Seeders\PermissionsSeeder;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    public function up(): void
    {
        app(PermissionsSeeder::class)->run();
    }

    public function down(): void
    {
        // Leave delegated grants intact on rollback like earlier permission migrations.
    }
};
