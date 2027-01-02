<?php

namespace App\Http\Requests\Partner;

use App\Services\Analytics\OccupancyPeriod;
use App\Support\VenueTime;
use Closure;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

final class OccupancyRequest extends FormRequest
{
    protected function prepareForValidation(): void
    {
        $metric = $this->route('metric');
        if ($metric === 'forecast') {
            return;
        }

        $default = $metric === 'peak-times' ? 'last_12_months' : 'month';
        $this->mergeIfMissing(['period' => $this->hasAny(['date_from', 'date_to']) ? 'custom' : $default]);
        if ($metric === 'trends') {
            $this->mergeIfMissing(['group_by' => 'day']);
        }
    }

    public function rules(): array
    {
        $forecast = $this->route('metric') === 'forecast';
        $pitch = Rule::exists('pitches', 'id')->where('tenant_id', $this->user()->tenant_id);
        if ($forecast) {
            $pitch->withoutTrashed();
        }
        $rules = [
            'format' => ['sometimes', 'required', 'string', 'in:json,xlsx,pdf'],
            'pitch_id' => ['bail', 'sometimes', 'required', 'integer', 'min:1', $pitch],
            'group_by' => $this->route('metric') === 'trends' ? ['required', 'in:day,month,year'] : ['missing'],
        ];

        if ($forecast) {
            return $rules + ['period' => ['missing'], 'date_from' => ['missing'], 'date_to' => ['missing']];
        }

        $today = VenueTime::now($this->user()->tenant)->toDateString();
        $date = [
            'bail', 'required_if:period,custom', 'missing_unless:period,custom',
            'date_format:Y-m-d', 'after_or_equal:1000-01-01', 'before_or_equal:'.$today,
        ];

        return $rules + [
            'period' => ['required', Rule::in(OccupancyPeriod::PERIODS)],
            'date_from' => $date,
            'date_to' => [...$date, function (string $attribute, string $to, Closure $fail) {
                $from = $this->input('date_from');
                if (is_string($from) && $to < $from) {
                    $fail('تاريخ النهاية يجب ألا يسبق تاريخ البداية.');
                }
            }],
        ];
    }
}
