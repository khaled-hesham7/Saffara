<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const COLUMNS = [
        'tenants' => ['subscription_price' => [10, 0], 'commission_rate' => [8, 0]],
        'pitches' => [
            'manual_day_price' => [8, 150], 'manual_night_price' => [8, 250],
            'online_day_price' => [8, 140], 'online_night_price' => [8, 230],
        ],
        'pitch_pricing_rules' => [
            'manual_price_per_hour' => [8, null], 'online_price_per_hour' => [8, null], 'min_deposit_amount' => [8, 50],
        ],
        'pitch_slots' => ['manual_price' => [8, null], 'online_price' => [8, null]],
        'bookings' => [
            'unit_price' => [8, null], 'total_price' => [10, null], 'deposit_amount' => [10, 0],
            'paid_amount' => [10, 0], 'remaining_amount' => [10, 0], 'commission_amount' => [10, 0],
        ],
        'recurring_schedules' => ['agreed_price' => [10, null]],
        'payments' => ['amount' => [10, null]],
        'subscription_payments' => ['amount' => [10, null]],
    ];

    public function up(): void
    {
        $this->setScale(3);
    }

    public function down(): void
    {
        foreach (self::COLUMNS as $table => $columns) {
            foreach (array_keys($columns) as $column) {
                if (DB::table($table)->whereRaw("$column <> ROUND($column, 2)")->exists()) {
                    throw new RuntimeException('Cannot roll back without losing monetary precision.');
                }
            }
        }

        $this->setScale(2);
    }

    private function setScale(int $scale): void
    {
        foreach (self::COLUMNS as $name => $columns) {
            Schema::table($name, function (Blueprint $table) use ($columns, $scale) {
                foreach ($columns as $column => [$precision, $default]) {
                    $definition = $table->decimal($column, $precision + $scale - 2, $scale);
                    if ($default !== null) {
                        $definition->default($default);
                    }
                    $definition->change();
                }
            });
        }
    }
};
