<?php

use App\Support\CustomerPhone;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('pitch_slots', function (Blueprint $table) {
            $table->string('recurring_customer_phone', 20)->nullable();
            $table->string('recurring_phone_key', 20)->nullable();
            $table->index(['pitch_id', 'recurring_phone_key']);
        });
        foreach (['bookings', 'recurring_schedules'] as $tableName) {
            Schema::table($tableName, function (Blueprint $table) {
                $table->string('customer_phone_key', 20)->nullable();
                $table->index(['tenant_id', 'customer_phone_key']);
            });

            // Old online reservations had only a user ID. Use the last known player
            // contact once; later account edits must not rewrite historical visits.
            DB::table($tableName.' as r')
                ->join('tenants as t', 't.id', '=', 'r.tenant_id')
                ->leftJoin('users as u', fn ($join) => $join->on('u.id', '=', 'r.user_id')
                    ->whereNull('u.tenant_id')->whereNull('u.deleted_at')->where('r.booking_type', 'online'))
                ->select(['r.id', 'r.pitch_id', 'r.customer_phone', 'r.customer_name', 't.country_code', 't.currency',
                    'u.phone as player_phone', 'u.name as player_name'])
                ->chunkById(500, function ($rows) use ($tableName) {
                    foreach ($rows as $row) {
                        $phone = $row->customer_phone ?: $row->player_phone;
                        $country = $row->country_code ?? ($row->currency === 'EGP' ? 'EG' : null);
                        $key = CustomerPhone::key($phone, $country);
                        if (!$key) {
                            continue;
                        }
                        DB::table($tableName)->where('id', $row->id)->update([
                            'customer_phone_key' => $key, 'customer_phone' => $phone,
                            'customer_name' => $row->customer_name ?? $row->player_name,
                        ]);
                        if ($tableName === 'recurring_schedules') {
                            DB::table('pitch_slots')->where('pitch_id', $row->pitch_id)
                                ->where('recurring_schedule_id', $row->id)->where('is_recurring', true)
                                ->update(['recurring_customer_phone' => $phone, 'recurring_phone_key' => $key]);
                        }
                    }
                }, 'r.id', 'id');
        }
    }

    public function down(): void
    {
        foreach (['bookings', 'recurring_schedules'] as $tableName) {
            Schema::table($tableName, function (Blueprint $table) {
                $table->dropIndex(['tenant_id', 'customer_phone_key']);
                $table->dropColumn('customer_phone_key');
            });
        }
        Schema::table('pitch_slots', function (Blueprint $table) {
            $table->dropIndex(['pitch_id', 'recurring_phone_key']);
            $table->dropColumn(['recurring_customer_phone', 'recurring_phone_key']);
        });
    }
};
