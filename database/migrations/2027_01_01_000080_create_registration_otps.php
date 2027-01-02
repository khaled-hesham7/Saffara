<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // No user or club exists yet. Do not persist form data or a provisional password.
        Schema::create('registration_otps', function (Blueprint $table) {
            $table->char('mailbox_key', 64)->primary();
            $table->char('challenge_id', 40)->unique();
            $table->char('contact_hash', 64);
            $table->char('code_hash', 64)->nullable();
            $table->char('proof_hash', 64)->nullable()->unique();
            $table->unsignedTinyInteger('attempts')->default(0);
            $table->dateTime('sent_at');
            $table->dateTime('expires_at')->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('registration_otps');
    }
};
