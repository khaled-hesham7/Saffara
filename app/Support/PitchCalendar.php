<?php

namespace App\Support;

use App\Models\Pitch;
use App\Models\Tenant;
use Carbon\CarbonImmutable;
use Illuminate\Validation\ValidationException;

/** The HTTP contract uses lists; index them by weekday / operating date for lookup. */
final class PitchCalendar
{
    public static function rules(?Tenant $tenant): array
    {
        $rules = [
            'weekly_hours' => ['sometimes', 'array', 'list', 'max:7'],
            'weekly_hours.*.day_of_week' => ['required', 'numeric', 'integer', 'between:0,6', 'distinct'],
            'date_exceptions' => ['sometimes', 'array', 'list', 'max:366'],
            'date_exceptions.*.date' => ['required', 'date_format:Y-m-d', 'distinct', 'after_or_equal:'.VenueTime::now($tenant)->toDateString()],
        ];
        foreach (['weekly_hours' => 'day_of_week', 'date_exceptions' => 'date'] as $list => $key) {
            $rules["$list.*"] = ['array:'.$key.',closed,opening_time,closing_time'];
            $rules["$list.*.closed"] = ['sometimes', 'boolean'];
            foreach (['opening_time', 'closing_time'] as $field) {
                $rules["$list.*.$field"] = ['nullable', 'date_format:H:i'];
            }
        }

        return $rules;
    }

    public static function normalize(array $data, ?Pitch $current = null): array
    {
        foreach (['weekly_hours' => 'day_of_week', 'date_exceptions' => 'date'] as $list => $key) {
            if (!isset($data[$list])) {
                continue;
            }

            $hours = [];
            foreach ($data[$list] as $i => $row) {
                $id = $key === 'date' ? $row[$key] : (int) $row[$key];
                $closed = (bool) ($row['closed'] ?? false);
                $open = $row['opening_time'] ?? null;
                $close = $row['closing_time'] ?? null;
                if ($closed ? ($open || $close) : (!$open || !$close)) {
                    throw ValidationException::withMessages([
                        "$list.$i" => 'حدّد وقت الفتح والإغلاق معًا أو اختار إجازة من غير مواعيد.',
                    ]);
                }
                $hours[$id] = [$key => $id, 'closed' => $closed, 'opening_time' => $open, 'closing_time' => $close];
            }
            // Yesterday may still have an after-midnight session. It is not part of
            // the editable future list and must not disappear on a replacement.
            if ($list === 'date_exceptions' && $current) {
                $yesterday = VenueTime::now($current->tenant)->subDay()->toDateString();
                if (isset($current->date_exceptions[$yesterday])) {
                    $hours[$yesterday] = $current->date_exceptions[$yesterday];
                }
            }
            ksort($hours);
            $data[$list] = $hours ?: null;
        }

        return $data;
    }

    /** Validate the complete merged calendar, not just fields present in a partial edit. */
    public static function validate(Pitch $pitch): void
    {
        $duration = $pitch->slot_duration_minutes ?? 60;
        if (VenueTime::minutesBetween($pitch->opening_time ?? '08:00', $pitch->closing_time ?? '02:00') < $duration) {
            throw ValidationException::withMessages(['slot_duration_minutes' => 'مدة الحجز أكبر من وقت التشغيل اليومي.']);
        }

        for ($weekday = 0; $weekday < 7; $weekday++) {
            self::validatePair($pitch->weekdayHours($weekday), $pitch->weekdayHours(($weekday + 1) % 7), $duration, 'weekly_hours');
        }
        $today = VenueTime::now($pitch->tenant)->toDateString();
        foreach ($pitch->date_exceptions ?? [] as $date => $rule) {
            // Evaluate local date labels independently of daylight-saving time.
            $day = CarbonImmutable::parse($date, 'UTC');
            if ($date < $today) {
                if ($day->addDay()->toDateString() === $today) {
                    self::validatePair($rule, $pitch->hoursForDate($day->addDay()), 0, 'date_exceptions');
                }
                continue;
            }
            self::validatePair($pitch->hoursForDate($day->subDay()), $rule, 0, 'date_exceptions');
            self::validatePair($rule, $pitch->hoursForDate($day->addDay()), $duration, 'date_exceptions');
        }
    }

    private static function validatePair(array $day, array $next, int $duration, string $field): void
    {
        if ($day['closed']) {
            return;
        }
        $minutes = VenueTime::minutesBetween($day['opening_time'], $day['closing_time']);
        if ($minutes < $duration) {
            throw ValidationException::withMessages([$field => 'وقت التشغيل في كل يوم مفتوح لازم يكفي فترة حجز واحدة على الأقل.']);
        }
        if (!$next['closed'] && VenueTime::minute($day['opening_time']) + $minutes > 1440 + VenueTime::minute($next['opening_time'])) {
            throw ValidationException::withMessages([$field => 'ميعاد الإغلاق بعد منتصف الليل بيتداخل مع فتح اليوم التالي.']);
        }
    }
}
