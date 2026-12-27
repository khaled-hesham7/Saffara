<?php

use Database\Seeders\PermissionsSeeder;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Use the known state from today onwards; an old updated_at is not evidence of a closure.
        Schema::create('pitch_closures', function (Blueprint $table) {
            $table->id();
            $table->foreignId('pitch_id')->constrained()->cascadeOnDelete();
            $table->dateTime('closed_at');
            $table->dateTime('reopened_at')->nullable();
            $table->index(['pitch_id', 'reopened_at']);
        });
        DB::table('pitch_closures')->insertUsing(
            ['pitch_id', 'closed_at'],
            DB::table('pitches')->whereNull('deleted_at')->where('status', '!=', 'active')
                ->select('id')->selectRaw('? as closed_at', [now()]),
        );

        app(PermissionsSeeder::class)->run();
    }

    public function down(): void
    {
        // Preserve existing role and account grants.
        Schema::dropIfExists('pitch_closures');
    }
};
