<?php

namespace App\Http\Requests\Partner;

use Illuminate\Foundation\Http\FormRequest;

class FinanceReportRequest extends FormRequest
{
    protected function prepareForValidation(): void
    {
        $this->mergeIfMissing(['period' => $this->hasAny(['date_from', 'date_to']) ? 'custom' : 'today']);
    }

    public function rules(): array
    {
        $date = ['required_if:period,custom', 'prohibited_unless:period,custom', 'date_format:Y-m-d'];

        return [
            'format' => ['sometimes', 'required', 'string', 'in:json,xlsx,pdf'],
            'period' => ['required', 'in:today,yesterday,week,month,custom'],
            'date_from' => $date,
            'date_to' => [...$date, 'after_or_equal:date_from'],
            'pitch_id' => ['sometimes', 'required', 'integer', 'min:1'],
            'staff_id' => ['sometimes', 'required', 'integer', 'min:1'],
            'payment_method' => ['sometimes', 'required', 'string', 'max:50'],
            'booking_type' => ['sometimes', 'required', 'in:manual,online,recurring'],
            'page' => ['sometimes', 'required', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'required', 'integer', 'between:1,50'],
        ];
    }
}
