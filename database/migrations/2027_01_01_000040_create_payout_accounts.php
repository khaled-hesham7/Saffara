<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payout_accounts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('submitted_by')->constrained('users')->restrictOnDelete();
            $table->foreignId('replaces_id')->nullable()->unique()->constrained('payout_accounts')->restrictOnDelete();
            $table->char('currency', 3);
            $table->text('details'); // Laravel encrypted array, including the beneficiary's name
            $table->string('status', 16)->default('pending');
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->dateTime('reviewed_at')->nullable();
            $table->string('rejection_reason', 500)->nullable();
            $table->foreignId('archived_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->dateTime('archived_at')->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'archived_at', 'status']);
            $table->index(['status', 'archived_at', 'id']);
        });

        Schema::table('payouts', function (Blueprint $table) {
            // Only requests predating this feature lack a destination. Never backfill by guessing.
            $table->foreignId('payout_account_id')->nullable()->constrained()->restrictOnDelete();
            $table->text('payout_account_snapshot')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('payouts', function (Blueprint $table) {
            $table->dropConstrainedForeignId('payout_account_id');
            $table->dropColumn('payout_account_snapshot');
        });
        Schema::dropIfExists('payout_accounts');
    }
};
