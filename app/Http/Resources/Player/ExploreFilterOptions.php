<?php

namespace App\Http\Resources\Player;

final class ExploreFilterOptions
{
    private const FIELDS = ['city', 'sport_type', 'court_size', 'surface_type', 'is_indoor', 'country_code', 'currency'];

    /** Keep only distinct menu values in memory, never the full set of venues or slots. */
    public static function fromRows(iterable $rows): array
    {
        $options = array_fill_keys(self::FIELDS, []);
        foreach ($rows as $row) {
            // Same legacy market fallback as Tenant::countryCode().
            $row->country_code ??= $row->currency === 'EGP' ? 'EG' : null;
            foreach (self::FIELDS as $field) {
                $value = trim((string) $row->{$field});
                if ($value === '') {
                    continue;
                }
                $options[$field][$value] = $field === 'is_indoor' ? (int) $value : $value;
            }
        }

        foreach ($options as $field => $values) {
            sort($values, SORT_NATURAL | SORT_FLAG_CASE);
            $options[$field] = array_map(fn ($value) => [
                'value' => $value,
                'label' => self::label($field, $value),
            ], $values);
        }

        return $options;
    }

    private static function label(string $field, string|int $value): string
    {
        if ($field === 'is_indoor') {
            return $value === 1 ? 'مغطى' : 'مفتوح';
        }

        // Display translations only: new sports and surfaces need no catalog entry.
        return match ($field.':'.strtolower($value)) {
            'sport_type:football' => 'كرة القدم',
            'sport_type:padel' => 'بادل',
            'sport_type:tennis' => 'تنس',
            'sport_type:basketball' => 'كرة السلة',
            'sport_type:volleyball' => 'الكرة الطائرة',
            'court_size:standard' => 'قياسي',
            'surface_type:artificial grass', 'surface_type:artificial_turf' => 'نجيل صناعي',
            'surface_type:acrylic' => 'أكريليك',
            default => (string) $value,
        };
    }
}
