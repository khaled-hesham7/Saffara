<?php

namespace App\Services\Documents;

/** Present the same values as the occupancy API, including undefined rates (null). */
final class OccupancyTables
{
    private const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

    public function sections(string $metric, array $data): array
    {
        return match ($metric) {
            'summary' => $this->summary($data),
            'peak-times' => $this->peaks($data),
            'heatmap' => $this->heatmap($data['rows']),
            'trends', 'pitches' => $this->breakdown($metric, $data),
            'booking-types' => $this->bookingTypes($data),
            'forecast' => $this->forecast($data),
        };
    }

    private function summary(array $data): array
    {
        $previous = $data['previous'];
        $rows = [];
        foreach ([
            'occupancy_rate' => ['الإشغال %', 'occupancy_points'],
            'booking_count' => ['عدد الحجوزات', 'booking_count_percent'],
            'cancelled_count' => ['عدد الإلغاءات', 'cancelled_count_percent'],
            'booked_hours' => ['الساعات المحجوزة', 'booked_minutes_percent'],
            'free_hours' => ['الساعات المتاحة', 'free_minutes_percent'],
            'capacity_hours' => ['ساعات السعة', 'capacity_minutes_percent'],
            'average_booked_hours' => ['متوسط ساعات الحجز يوميًا', 'average_booked_hours_percent'],
            'operating_days' => ['أيام التشغيل', null],
            'held_hours' => ['ساعات قيد الدفع', null],
            'blocked_hours' => ['الساعات المغلقة', null],
            'total_hours' => ['إجمالي الساعات', null],
        ] as $key => [$label, $change]) {
            $rows[] = [
                $label, $data[$key], $previous[$key], $data['change'][$change] ?? null,
                $change === null ? null : ($change === 'occupancy_points' ? 'نقطة مئوية' : '%'),
            ];
        }

        return [
            [
                'title' => 'مقارنة الإشغال',
                'headers' => ['المؤشر', 'الفترة الحالية', 'الفترة السابقة', 'التغير', 'وحدة التغير'],
                'rows' => $rows,
            ],
            [
                'title' => 'الفترة السابقة',
                'headers' => ['من', 'إلى', 'وقت قطع المقارنة المحلي'],
                'rows' => [[$previous['date_from'], $previous['date_to'], $previous['cutoff_local']]],
            ],
        ];
    }

    private function peaks(array $data): array
    {
        $rows = [];
        foreach ([
            'busiest_weekday' => ['أكثر أيام الأسبوع إشغالًا', 'day_of_week'],
            'quietest_weekday' => ['أقل أيام الأسبوع إشغالًا', 'day_of_week'],
            'busiest_hour' => ['أكثر الساعات إشغالًا', 'hour'],
            'quietest_hour' => ['أقل الساعات إشغالًا', 'hour'],
            'busiest_month' => ['أكثر الشهور حجزًا', 'month'],
            'quietest_month' => ['أقل الشهور حجزًا', 'month'],
            'busiest_date' => ['أكثر التواريخ حجزًا', 'date'],
            'busiest_pitch' => ['أكثر الملاعب حجزًا', 'name'],
        ] as $key => [$label, $field]) {
            $item = $data[$key];
            $value = $item === null ? null : match ($field) {
                'day_of_week' => self::DAYS[$item[$field]],
                'hour' => sprintf('%02d:00', $item[$field]),
                'name' => $item['name'].' #'.$item['pitch_id'],
                default => $item[$field],
            };
            $rows[] = [$label, $value, $item['booked_hours'] ?? null, $item['capacity_hours'] ?? null, $item['occupancy_rate'] ?? null];
        }

        return [
            [
                'title' => 'الذروة والهدوء',
                'headers' => ['المؤشر', 'النتيجة', 'ساعات الحجز', 'ساعات السعة', 'الإشغال %'],
                'rows' => $rows,
            ],
            [
                'title' => 'أيام الأسبوع',
                'headers' => ['اليوم', 'أيام التشغيل', 'ساعات الحجز', 'ساعات السعة', 'متوسط الحجز بالساعة', 'الإشغال %'],
                'rows' => array_map(fn ($day) => [
                    self::DAYS[$day['day_of_week']], $day['operating_days'], $day['booked_hours'],
                    $day['capacity_hours'], $day['average_booked_hours'], $day['occupancy_rate'],
                ], $data['weekdays']),
            ],
        ];
    }

    private function heatmap(array $days): array
    {
        // Put hours on the vertical axis so all seven days fit across a printed page.
        $sections = [];
        foreach ([
            'occupancy_rate' => 'نسبة الإشغال %',
            'booked_minutes' => 'دقائق الحجز',
            'capacity_minutes' => 'دقائق السعة',
        ] as $key => $title) {
            $rows = [];
            for ($hour = 0; $hour < 24; $hour++) {
                $row = [sprintf('%02d:00', $hour)];
                foreach ($days as $day) {
                    $row[] = $day['hours'][$hour][$key];
                }
                $rows[] = $row;
            }
            $sections[] = ['title' => $title, 'headers' => ['الساعة', ...self::DAYS], 'rows' => $rows];
        }

        return $sections;
    }

    private function breakdown(string $metric, array $data): array
    {
        $byPitch = $metric === 'pitches';
        $label = $byPitch ? 'الملعب' : ['day' => 'اليوم', 'month' => 'الشهر', 'year' => 'السنة'][$data['group_by']];
        $rows = $minutes = [];
        foreach ($data['items'] as $item) {
            $name = $byPitch
                ? $item['name'].' #'.$item['pitch_id'].($item['archived'] ? ' (مؤرشف)' : '')
                : $item['date'];
            $rows[] = [
                $name, $item['booking_count'], $item['cancelled_count'], $item['capacity_hours'],
                $item['booked_hours'], $item['free_hours'], $item['occupancy_rate'],
            ];
            $minutes[] = [
                $name, $item['total_minutes'], $item['capacity_minutes'], $item['booked_minutes'],
                $item['free_minutes'], $item['held_minutes'], $item['blocked_minutes'],
            ];
        }

        return [
            [
                'title' => 'الإشغال حسب '.$label,
                'headers' => [$label, 'الحجوزات', 'الإلغاءات', 'ساعات السعة', 'ساعات الحجز', 'ساعات متاحة', 'الإشغال %'],
                'rows' => $rows,
            ],
            [
                'title' => 'توزيع الدقائق',
                'headers' => [$label, 'الإجمالي', 'السعة', 'محجوزة', 'متاحة', 'قيد الدفع', 'مغلقة'],
                'rows' => $minutes,
            ],
        ];
    }

    private function bookingTypes(array $data): array
    {
        $labels = ['manual' => 'يدوي', 'online' => 'أونلاين', 'recurring' => 'أسبوعي ثابت'];
        $rows = [];
        foreach ($data['types'] as $type => $item) {
            $rows[] = [
                $labels[$type] ?? 'غير محدد', $item['booking_count'], $item['booked_minutes'],
                $item['booked_hours'], $item['share_percent'],
            ];
        }
        $rows[] = ['الإجمالي', $data['booking_count'], $data['booked_minutes'], $data['booked_hours'], $data['booked_minutes'] ? 100 : null];
        $weekly = $data['current_weekly'];

        return [
            [
                'title' => 'الحجوزات حسب النوع',
                'headers' => ['النوع', 'الحجوزات', 'الدقائق', 'الساعات', 'حصة الوقت %'],
                'rows' => $rows,
            ],
            [
                'title' => 'التثبيت الأسبوعي الحالي',
                'headers' => ['بتاريخ', 'العملاء', 'المواعيد الثابتة', 'دقائق أسبوعية', 'ساعات أسبوعية'],
                'rows' => [[$weekly['as_of'], $weekly['customer_count'], $weekly['schedule_count'], $weekly['weekly_minutes'], $weekly['weekly_hours']]],
            ],
        ];
    }

    private function forecast(array $data): array
    {
        $slot = $data['next_available_slot'];
        $windows = $hours = [];
        foreach ($data['windows'] as $window) {
            $windows[] = [
                $window['days'], $window['date_from'], $window['date_to'], $window['days_with_slots'],
                $window['booking_count'], $window['capacity_hours'], $window['occupancy_rate'],
            ];
            $hours[] = [
                $window['days'], $window['booked_hours'], $window['recurring_hours'],
                $window['free_hours'], $window['held_hours'], $window['blocked_hours'],
            ];
        }

        $sections = [
            [
                'title' => 'الإشغال المقبل التراكمي',
                'headers' => ['عدد الأيام', 'من', 'إلى', 'أيام بها فترات', 'الحجوزات', 'ساعات السعة', 'الإشغال %'],
                'rows' => $windows,
            ],
            [
                'title' => 'الساعات المقبلة',
                'headers' => ['عدد الأيام', 'محجوزة', 'منها ثابتة', 'متاحة', 'قيد الدفع', 'مغلقة'],
                'rows' => $hours,
            ],
            [
                'title' => 'أقرب فترة متاحة',
                'headers' => ['رقم الملعب', 'يوم التشغيل', 'البداية بالتوقيت المحلي', 'المدة بالدقائق'],
                'rows' => $slot ? [[$slot['pitch_id'], $slot['operating_date'], $slot['starts_at_local'], $slot['duration_minutes']]] : [],
            ],
            [
                'title' => 'الأيام المحجوزة بالكامل',
                'headers' => ['يوم التشغيل'],
                'rows' => array_map(fn ($date) => [$date], $data['fully_booked_dates']),
            ],
        ];
        if ($data['carryover_date']) {
            $sections[] = [
                'title' => 'فترات ممتدة بعد منتصف الليل',
                'headers' => ['يوم التشغيل المشمول في الإجماليات'],
                'rows' => [[$data['carryover_date']]],
            ];
        }

        return $sections;
    }
}
