<?php

namespace App\Http\Requests\Profile;

use App\Http\Requests\Concerns\ValidatesAccountContact;
use App\Support\AccountContact;
use Illuminate\Foundation\Http\FormRequest;

class UpdateProfileRequest extends FormRequest
{
    use ValidatesAccountContact;

    protected function prepareForValidation(): void
    {
        $this->normalizeContact(current: $this->user());
    }

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'name'  => ['sometimes', 'required', 'string', 'max:100'],
            ...$this->contactRules($this->user()),
            'current_password' => ['sometimes', 'string'],
        ];
    }

    public function messages(): array
    {
        return [
            'name.required'  => 'الاسم مطلوب.',
            'phone.required' => 'رقم الهاتف مطلوب.',
            ...AccountContact::messages(),
            'email.required' => 'البريد الإلكتروني مطلوب.',
            'email.email'    => 'صيغة البريد الإلكتروني غير صحيحة.',
            'email.unique'   => 'البريد الإلكتروني مسجل بالفعل بحساب آخر.',
        ];
    }
}

