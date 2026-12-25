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
        // Keep permission assignments made after this migration.
    }
};
