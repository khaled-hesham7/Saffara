<?php

use Database\Seeders\PermissionsSeeder;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('partner_actions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('actor_id')->constrained('users')->restrictOnDelete();
            $table->string('actor_name');
            $table->string('actor_role', 32);
            $table->foreignId('shift_id')->nullable()->constrained()->restrictOnDelete();
            $table->string('action', 80);
            $table->json('targets');
            $table->dateTime('created_at');
            $table->index(['tenant_id', 'id']);
            $table->index(['tenant_id', 'actor_id', 'id']);
            $table->index(['tenant_id', 'shift_id', 'id']);
        });

        app(PermissionsSeeder::class)->run();
    }

    public function down(): void
    {
        Schema::dropIfExists('partner_actions');
    }
};
