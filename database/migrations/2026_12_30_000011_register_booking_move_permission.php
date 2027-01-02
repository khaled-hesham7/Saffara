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
        // Keep existing grants, as with the other partner permission migrations.
    }
};
