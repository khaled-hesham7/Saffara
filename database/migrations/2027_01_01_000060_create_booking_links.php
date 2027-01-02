<?php

use Database\Seeders\PermissionsSeeder;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('booking_links', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->cascadeOnDelete();
            $table->foreignId('issued_by')->constrained('users')->restrictOnDelete();
            $table->json('booking_ids'); // Original selection survives expiry, revocation and reissue.
            $table->char('token_hash', 64)->nullable()->unique();
            $table->dateTime('expires_at');
            $table->foreignId('player_id')->nullable()->constrained('users')->nullOnDelete();
            $table->dateTime('accepted_at')->nullable();
            $table->foreignId('revoked_by')->nullable()->constrained('users')->nullOnDelete();
            $table->dateTime('revoked_at')->nullable();
            $table->timestamps();
            $table->index(['player_id', 'revoked_at']);
        });

        Schema::table('bookings', function (Blueprint $table) {
            // One current grant per manual booking. The original creator, user and ledger stay intact.
            $table->foreignId('booking_link_id')->nullable()->constrained()->nullOnDelete();
        });

        app(PermissionsSeeder::class)->run();
    }

    public function down(): void
    {
        Schema::table('bookings', fn (Blueprint $table) => $table->dropConstrainedForeignId('booking_link_id'));
        Schema::dropIfExists('booking_links');
    }
};
