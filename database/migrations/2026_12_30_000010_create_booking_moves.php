<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('booking_moves', function (Blueprint $table) {
            $table->id();
            $table->foreignId('booking_id')->constrained()->cascadeOnDelete();
            // An ID boundary rather than timestamps: several writes can share one second.
            $table->unsignedBigInteger('last_payment_id')->nullable();
            $table->index(['booking_id', 'last_payment_id']);
            $table->json('previous');
            $table->json('destination');
            $table->json('actor');
            $table->string('reason')->nullable();
            $table->timestamp('created_at');
        });
        Schema::table('payments', function (Blueprint $table) {
            // A price adjustment is not a refund of a cancelled reservation.
            $table->foreignId('booking_move_id')->nullable()->constrained()->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropConstrainedForeignId('booking_move_id');
        });
        Schema::dropIfExists('booking_moves');
    }
};
