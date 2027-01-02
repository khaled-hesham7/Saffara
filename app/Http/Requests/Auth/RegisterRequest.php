<?php

namespace App\Http\Requests\Auth;

use App\Http\Requests\Concerns\ValidatesAccountContact;
use App\Support\AccountContact;
use Illuminate\Foundation\Http\FormRequest;

class RegisterRequest extends FormRequest
{
    use ValidatesAccountContact;

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'name'     => ['required', 'string', 'max:255'],
            ...$this->contactRules(),
            'password' => ['required', 'string', 'min:8'],
        ];
    }

    public function messages(): array
    {
        return [
            'name.required'     => 'The name field is required.',
            'phone.required'    => 'The phone number field is required.',
            ...AccountContact::messages(),
            'email.required'    => 'The email address field is required.',
            'email.email'       => 'Please provide a valid email address.',
            'email.unique'      => 'The email address has already been taken.',
            'password.required' => 'The password field is required.',
            'password.min'      => 'The password must be at least 8 characters.',
        ];
    }
}
