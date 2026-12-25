<?php

namespace App\Http\Requests\Partner;

use App\Support\VenueMarkets;
use Illuminate\Foundation\Http\FormRequest;

class UpdateSlotPriceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $amount = VenueMarkets::amountRule($this->user()?->tenant?->currency ?? 'EGP');

        return [
            'manual_price'    => ['required', 'numeric', 'min:0', 'max:999999.999', $amount],
            'online_price'    => ['nullable', 'numeric', 'min:0', 'max:999999.999', $amount],
            'apply_to_future' => ['nullable', 'boolean'],
        ];
    }

    public function messages(): array
    {
        return [
            'manual_price.required' => 'السعر اليدوي مطلوب.',
            'manual_price.numeric'  => 'السعر اليدوي يجب أن يكون رقماً.',
            'manual_price.min'      => 'السعر اليدوي لا يمكن أن يكون سالباً.',
            'online_price.numeric'  => 'السعر الأونلاين يجب أن يكون رقماً.',
            'online_price.min'      => 'السعر الأونلاين لا يمكن أن يكون سالباً.',
        ];
    }
}
