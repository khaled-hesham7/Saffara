<?php

use App\Models\Booking;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Spatie\Permission\Models\Permission;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('bookings', function (Blueprint $table) {
            $table->dateTime('settles_at')->nullable();
        });
        // At this point neither booking_slots nor the later payment adjustment
        // columns exist. The backfill only needs the original single period.
        $online = Booking::withTrashed()->where('booking_type', 'online')->with([
            'tenant' => fn ($query) => $query->withTrashed(),
            'pitch' => fn ($query) => $query->withTrashed(),
            'slot' => fn ($query) => $query->withTrashed(),
        ]);
        foreach ($online->lazyById(200) as $booking) {
            if ($booking->tenant && $end = $booking->settlementTime($booking->tenant)) {
                DB::table('bookings')->where('id', $booking->id)->update(['settles_at' => $end]);
            }
        }

        Schema::table('payments', function (Blueprint $table) {
            $table->string('collection_key', 100)->nullable();
            $table->unique(['tenant_id', 'collection_key']);
            $table->index(['tenant_id', 'status', 'paid_at']);
        });
        Permission::findOrCreate('bookings.collect', 'web');

        // Older walk-ins only recorded paid_amount. Use the original timestamp,
        // never today's date, and mark the estimate explicitly in the journal.
        DB::table('bookings')->select('bookings.*')
            ->selectSub(DB::table('tenants')->select('currency')->whereColumn('id', 'bookings.tenant_id'), 'venue_currency')
            ->whereNull('deleted_at')->where('booking_type', 'manual')
            ->where('paid_amount', '>', 0)->whereNotNull('created_at')
            ->whereNotExists(function ($query) {
                $query->selectRaw('1')->from('payments')->whereColumn('booking_id', 'bookings.id')
                    ->where('payment_type', '!=', 'refund');
            })->chunkById(200, function ($bookings) {
                $rows = [];
                foreach ($bookings as $booking) {
                    $rows[] = [
                        'tenant_id' => $booking->tenant_id,
                        'booking_id' => $booking->id,
                        'payment_code' => 'LEGACY-MANUAL-'.$booking->id,
                        'currency' => $booking->currency ?? $booking->venue_currency,
                        'amount' => $booking->paid_amount,
                        'payment_type' => $booking->paid_amount >= $booking->total_price ? 'full' : 'deposit',
                        'payment_method' => 'cash',
                        'status' => 'completed',
                        'paid_at' => $booking->created_at,
                        'notes' => 'تحصيل يدوي سابق؛ تاريخ التحصيل تقديري من وقت إنشاء الحجز.',
                        'created_at' => now(),
                        'updated_at' => now(),
                    ];
                }
                DB::table('payments')->insert($rows);
            });
    }

    public function down(): void
    {
        Schema::table('bookings', fn (Blueprint $table) => $table->dropColumn('settles_at'));
        // Preserve historical receipts and permissions when downgrading.
        Schema::table('payments', function (Blueprint $table) {
            $table->dropUnique(['tenant_id', 'collection_key']);
            $table->dropIndex(['tenant_id', 'status', 'paid_at']);
            $table->dropColumn('collection_key');
        });
    }
};
