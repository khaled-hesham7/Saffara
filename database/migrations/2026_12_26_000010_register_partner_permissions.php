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
        // Do not erase permission assignments or the pre-existing owner role.
    }
};
