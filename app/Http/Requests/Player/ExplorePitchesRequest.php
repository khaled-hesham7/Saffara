<?php

namespace App\Http\Requests\Player;

use App\Support\VenueMarkets;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ExplorePitchesRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * مزامنة المتغيرات بين صيغة filter[...] والصيغة المباشرة لدعم Spatie QueryBuilder بسلاسة
     */
    protected function prepareForValidation(): void
    {
        // 1. إذا أرسل العميل معايير داخل مصفوفة filter[...]، نسحبها أيضاً للـ root لتمرير التحقق
        if ($this->has('filter') && is_array($this->input('filter'))) {
            $filter = $this->input('filter');
            $merged = [];
            foreach ($filter as $key => $value) {
                if (!$this->has($key)) {
                    $merged[$key] = $value;
                }
            }
            if (!empty($merged)) {
                $this->merge($merged);
            }
        }

        // 2. إذا أرسل العميل معايير مباشرة (Flat Query Params)، ندمجها داخل filter ليراها Spatie QueryBuilder
        $filterKeys = [
            'search', 'city', 'sport_type', 'court_size', 'surface_type',
            'is_indoor', 'max_price', 'date', 'time', 'time_from', 'time_to',
            'max_distance', 'country_code', 'currency',
        ];

        $currentFilters = $this->input('filter', []);
        $newFilters = is_array($currentFilters) ? $currentFilters : [];

        foreach ($filterKeys as $key) {
            if ($this->has($key)) {
                $value = $this->input($key);
                if (is_string($value) && in_array($key, ['country_code', 'currency'], true)) {
                    $value = strtoupper($value);
                    $this->merge([$key => $value]);
                }
                $newFilters[$key] = $value;
            }
        }

        if (!empty($newFilters)) {
            $this->merge(['filter' => $newFilters]);
        }
    }

    public function rules(): array
    {
        return [
            // إحداثيات الموقع (GPS)
            'latitude'     => ['nullable', 'numeric', 'between:-90,90'],
            'longitude'    => ['nullable', 'numeric', 'between:-180,180'],
            'max_distance' => ['nullable', 'numeric', 'min:1', 'max:200'], // بالكيلومتر

            // فلتر الميعاد والتوقيت
            'date'         => ['nullable', 'date_format:Y-m-d', 'after_or_equal:'.now('UTC')->subDays(2)->toDateString()],
            'time'         => ['nullable', 'date_format:H:i'],
            'time_from'    => ['nullable', 'required_with:time_to', 'date_format:H:i'],
            'time_to'      => ['nullable', 'required_with:time_from', 'date_format:H:i', 'different:time_from'],

            // فلاتر الملعب والرياضة
            'sport_type'   => ['nullable', 'string', 'max:50'],
            'court_size'   => ['nullable', 'string', 'max:50'],
            'surface_type' => ['nullable', 'string', 'max:50'],
            'is_indoor'    => ['nullable', 'boolean'],
            'city'         => ['nullable', 'string', 'max:100'],
            'country_code' => ['nullable', 'string', Rule::in(array_keys(VenueMarkets::all()))],
            'currency'     => ['nullable', 'string', 'regex:/^[A-Z]{3}$/'],
            'max_price'    => ['nullable', 'numeric', 'min:0'],
            'search'       => ['nullable', 'string', 'max:100'],

            // الترتيب والتنقل
            'sort'         => ['nullable', 'string'],
            'per_page'     => ['nullable', 'integer', 'min:1', 'max:50'],
        ];
    }

    public function messages(): array
    {
        return [
            'latitude.between'           => 'إحداثيات خط العرض (latitude) غير صحيحة.',
            'longitude.between'          => 'إحداثيات خط الطول (longitude) غير صحيحة.',
            'date.date_format'           => 'صيغة التاريخ يجب أن تكون YYYY-MM-DD.',
            'date.after_or_equal'        => 'تاريخ البحث خارج نطاق المواعيد المتاحة.',
            'time.date_format'           => 'صيغة الوقت يجب أن تكون HH:mm (مثال: 20:00).',
            'time_from.date_format'      => 'صيغة وقت البداية يجب أن تكون HH:mm.',
            'time_to.date_format'        => 'صيغة وقت النهاية يجب أن تكون HH:mm.',
            'time_to.different'          => 'وقت نهاية النطاق الزمني يجب أن يختلف عن وقت البداية.',
            'max_distance.numeric'       => 'أقصى مسافة يجب أن تكون رقماً بالكيلومتر.',
            'max_price.numeric'          => 'أقصى سعر يجب أن يكون رقماً.',
        ];
    }
}
