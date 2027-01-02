<?php

namespace App\Support;

use App\Models\User;
use Closure;

final class AccountContact
{
    public static function email(mixed $value): mixed
    {
        return is_string($value) ? strtolower(trim($value)) : $value;
    }

    /** Collapse Gmail aliases for throttling only, never for delivery or ownership checks. */
    public static function gmailMailbox(string $email): string
    {
        $local = explode('@', self::email($email), 2)[0];

        return str_replace('.', '', explode('+', $local, 2)[0]).'@gmail.com';
    }

    public static function gmailRules(): array
    {
        return [
            'bail', 'required', 'string', 'max:255', 'email',
            'regex:/\A[a-z0-9][a-z0-9._+-]*@gmail\.com\z/i',
        ];
    }

    public static function phone(mixed $value): mixed
    {
        // Do not cast numbers to strings: an initial zero may have been lost.
        return is_string($value) ? (CustomerPhone::key($value, 'EG') ?? $value) : $value;
    }

    public static function phoneRules(): array
    {
        return [
            'bail', 'required', 'string',
            'regex:/\A(?:\+[1-9][0-9]{6,14}|(?!00)[0-9]{7,15})\z/',
            'not_regex:/\A\+?([0-9])\1+\z/',
        ];
    }

    public static function uniquePhoneRules(?User $current = null): array
    {
        return [...self::phoneRules(), static function (string $attribute, string $value, Closure $fail) use ($current) {
            // Existing accounts may still store an international prefix instead of the local number.
            $variants = [$value];
            if (preg_match('/^01[0125]\d{8}$/D', $value)) {
                $international = '20'.substr($value, 1);
                array_push($variants, '+'.$international, '00'.$international, $international);
            } elseif (str_starts_with($value, '+')) {
                $variants[] = '00'.substr($value, 1);
            }
            if (User::withTrashed()->whereIn('phone', $variants)
                ->when($current, fn ($query) => $query->whereKeyNot($current->id))->exists()) {
                $fail('رقم الهاتف مسجل بالفعل بحساب آخر.');
            }
        }];
    }

    public static function messages(string $prefix = ''): array
    {
        return [
            $prefix.'email.regex' => 'استخدم بريد Gmail ينتهي بـ @gmail.com.',
            $prefix.'phone.regex' => 'أدخل رقم هاتف صحيحًا.',
            $prefix.'phone.not_regex' => 'أدخل رقم هاتف صحيحًا.',
            'verification_token.required' => 'أكد بريد Gmail بالكود قبل إنشاء الحساب.',
        ];
    }
}
