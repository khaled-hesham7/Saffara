<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('recurring_schedule_exceptions', function (Blueprint $table) {
            $table->foreignId('recurring_schedule_id')->constrained()->cascadeOnDelete();
            $table->date('date');
            $table->primary(['recurring_schedule_id', 'date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('recurring_schedule_exceptions');
    }
};
