<?php

namespace App\Http\Requests\Auth;

use App\Http\Requests\Concerns\ValidatesAccountContact;
use App\Support\AccountContact;
use App\Support\VenueMarkets;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class TenantRegisterRequest extends FormRequest
{
    use ValidatesAccountContact;

    protected function prepareForValidation(): void
    {
        $this->normalizeContact('owner_');
        $this->merge(['phone' => AccountContact::phone($this->input('phone'))]);
        if (is_string($this->input('country_code'))) {
            $this->merge(['country_code' => strtoupper($this->input('country_code'))]);
        }
    }

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $markets = VenueMarkets::all();
        $country = $this->input('country_code') ?? 'EG';
        $timezones = is_string($country) && isset($markets[$country]) ? VenueMarkets::timezones($country) : [];

        return [
            // Owner Details
            'owner_name'     => ['required', 'string', 'max:255'],
            ...$this->contactRules(prefix: 'owner_'),
            'owner_password' => ['required', 'string', 'min:8'],

            // Venue Details
            'name'           => ['required', 'string', 'max:255'],
            'company_name'   => ['nullable', 'string', 'max:255'],
            'city'           => ['required', 'string', 'max:100'],
            'address'        => ['required', 'string'],
            'phone'          => AccountContact::phoneRules(),
            'description'    => ['nullable', 'string'],
            'latitude'       => ['nullable', 'numeric', 'between:-90,90'],
            'longitude'      => ['nullable', 'numeric', 'between:-180,180'],
            'country_code'   => ['nullable', 'string', Rule::in(array_keys($markets))],
            'timezone'       => ['nullable', 'string', Rule::in($timezones)],

            // Logo or Preview Image
            'logo'           => ['nullable', 'image', 'mimes:jpeg,png,jpg,webp', 'max:5120'],

            // Preferred Plan Choice
            'preferred_plan' => ['nullable', 'string', 'in:subscription_only,commission_only,hybrid'],
        ];
    }

    public function messages(): array
    {
        return [
            'owner_name.required'     => 'The owner name is required.',
            'owner_phone.required'    => 'The owner phone number is required.',
            ...AccountContact::messages('owner_'),
            'owner_email.required'    => 'The owner email address is required.',
            'owner_email.unique'      => 'The owner email address has already been taken.',
            'owner_password.required' => 'The owner password is required.',
            'name.required'           => 'The venue name is required.',
            'city.required'           => 'The city is required.',
            'address.required'        => 'The venue address is required.',
            'phone.required'          => 'The venue contact phone is required.',
            'logo.image'              => 'The logo file must be a valid image.',
            'logo.max'                => 'The logo image size must not exceed 5MB.',
        ];
    }
}
