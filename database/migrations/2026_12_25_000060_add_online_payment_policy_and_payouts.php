<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A single receipt cannot fund both a subscription and a booking, or
        // serve as proof of both a refund and a venue payout.
        Schema::create('transfer_references', function (Blueprint $table) {
            $table->string('direction', 8);
            $table->string('transaction_id');
            $table->primary(['direction', 'transaction_id']);
        });
        $receipts = DB::table('payments')->whereNotNull('transaction_id')
            ->selectRaw("CASE WHEN payment_type = 'refund' THEN 'outgoing' ELSE 'incoming' END AS direction, transaction_id");
        $subscriptions = DB::table('subscription_payments')->whereNotNull('transaction_id')
            ->selectRaw("'incoming' AS direction, transaction_id");
        DB::table('transfer_references')->insertUsing(['direction', 'transaction_id'], $receipts->union($subscriptions));

        Schema::table('tenants', function (Blueprint $table) {
            $table->string('online_payment_mode', 16)->default('fixed');
            $table->decimal('online_payment_value', 11, 3)->nullable()->default(50);
        });

        Schema::create('payouts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('requested_by')->constrained('users')->restrictOnDelete();
            $table->string('idempotency_key', 100);
            $table->decimal('amount', 14, 3);
            $table->char('currency', 3);
            $table->string('status', 16)->default('pending');
            $table->string('transaction_id', 100)->nullable()->unique();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamp('reviewed_at')->nullable();
            $table->string('rejection_reason', 500)->nullable();
            $table->timestamps();

            $table->unique(['tenant_id', 'idempotency_key']);
            $table->index(['tenant_id', 'currency', 'status']);
            $table->index(['status', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('transfer_references');
        Schema::dropIfExists('payouts');
        Schema::table('tenants', function (Blueprint $table) {
            $table->dropColumn(['online_payment_mode', 'online_payment_value']);
        });
    }
};
