<?php

namespace App\Support;

use App\Models\Booking;
use App\Models\RecurringSchedule;

/** A phone groups contacts inside a club. It is never an account identifier or proof of ownership. */
final class CustomerPhone
{
    public static function key(?string $phone, ?string $country): ?string
    {
        $number = strtr((string) $phone, array_combine(
            mb_str_split('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'),
            str_split('01234567890123456789')
        ));
        $number = preg_replace('/[\s().\/-]+/u', '', $number);
        if (!preg_match('/^\+?[0-9]+$/D', $number)) {
            return null;
        }
        if (str_starts_with($number, '00') && strlen($number) >= 9) {
            $number = '+'.substr($number, 2);
        }
        if ($country === 'EG' && preg_match('/^\+?20(1[0125]\d{8})$/D', $number, $match)) {
            return '0'.$match[1];
        }

        return $number;
    }

    public static function capture(Booking|RecurringSchedule $record): void
    {
        if ($record->exists && !$record->isDirty('customer_phone')) {
            return;
        }

        // Preserve the contact at reservation time, never follow future edits to a player profile.
        if (!$record->exists && !$record->customer_phone && $record->user_id && $record->booking_type === 'online') {
            $player = $record->user()->whereNull('tenant_id')->first(['name', 'phone']);
            $record->customer_phone = $player?->phone;
            $record->customer_name ??= $player?->name;
        }
        $key = self::key($record->customer_phone, null);
        if ($key && preg_match('/^\+?201[0125]\d{8}$/D', $key)) {
            $key = self::key($key, $record->tenant()->withTrashed()->first(['country_code', 'currency'])?->countryCode());
        }
        $record->customer_phone_key = $key;
    }
}
