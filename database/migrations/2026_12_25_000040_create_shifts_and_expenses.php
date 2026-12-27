<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('shifts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('staff_id')->constrained('users')->restrictOnDelete();
            $table->foreignId('opened_by_user_id')->constrained('users')->restrictOnDelete();
            $table->foreignId('closed_by_user_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->foreignId('confirmed_by_user_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->string('currency', 10);
            $table->enum('status', ['open', 'closed', 'confirmed']);
            $table->dateTime('opened_at');
            $table->dateTime('closed_at')->nullable();
            $table->dateTime('confirmed_at')->nullable();
            foreach (['collected_cash', 'refunded_cash', 'expected_cash', 'declared_cash', 'received_cash', 'variance'] as $amount) {
                $table->decimal($amount, 15, 3)->nullable();
            }
            $table->string('closing_notes', 500)->nullable();
            $table->string('confirmation_notes', 500)->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'staff_id', 'status']);
            $table->index(['tenant_id', 'opened_at']);
        });

        Schema::table('payments', function (Blueprint $table) {
            $table->foreignId('shift_id')->nullable()->constrained()->restrictOnDelete();
            $table->index(['shift_id', 'status', 'payment_method']);
        });

        Schema::create('expenses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tenant_id')->constrained()->restrictOnDelete();
            $table->foreignId('pitch_id')->nullable()->constrained()->restrictOnDelete();
            $table->foreignId('created_by_user_id')->constrained('users')->restrictOnDelete();
            $table->string('category', 40);
            $table->decimal('amount', 15, 3);
            $table->string('currency', 10);
            $table->string('payment_method', 50)->default('cash');
            $table->dateTime('spent_at');
            $table->string('notes', 500)->nullable();
            $table->enum('status', ['recorded', 'voided'])->default('recorded');
            $table->foreignId('voided_by_user_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->dateTime('voided_at')->nullable();
            $table->string('void_reason', 500)->nullable();
            $table->timestamps();
            $table->index(['tenant_id', 'spent_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('expenses');
        Schema::table('payments', function (Blueprint $table) {
            $table->dropForeign(['shift_id']);
            $table->dropIndex(['shift_id', 'status', 'payment_method']);
            $table->dropColumn('shift_id');
        });
        Schema::dropIfExists('shifts');
    }
};
