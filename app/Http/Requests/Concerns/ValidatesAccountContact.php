<?php

namespace App\Http\Requests\Concerns;

use App\Models\User;
use App\Support\AccountContact;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

trait ValidatesAccountContact
{
    protected function prepareForValidation(): void
    {
        $this->normalizeContact();
    }

    protected function normalizeContact(string $prefix = '', ?User $current = null): void
    {
        foreach (['verification_token', 'password', 'current_password', 'owner_password'] as $secret) {
            if ($this->query->has($secret)) {
                throw ValidationException::withMessages([$secret => 'أرسل البيانات السرية في جسم الطلب فقط.']);
            }
        }
        if ($this->has($prefix.'email')) {
            $email = AccountContact::email($this->input($prefix.'email'));
            // A case-only resubmission must not invalidate a legacy address or its verification.
            if ($current && $email === AccountContact::email($current->email)) {
                $email = $current->email;
            }
            $this->merge([$prefix.'email' => $email]);
        }
        if ($this->has($prefix.'phone')) {
            $this->merge([$prefix.'phone' => AccountContact::phone($this->input($prefix.'phone'))]);
        }
    }

    protected function contactRules(?User $current = null, string $prefix = ''): array
    {
        $optional = $current ? ['sometimes'] : [];
        // A legacy account can resubmit its existing address without changing it.
        $emailRules = $current && $this->input($prefix.'email') === $current->email
            ? ['required', 'string', 'email']
            : AccountContact::gmailRules();

        return [
            $prefix.'email' => [...$optional, ...$emailRules, Rule::unique('users', 'email')->ignore($current?->id)],
            $prefix.'phone' => [...$optional, ...AccountContact::uniquePhoneRules($current)],
            'verification_token' => [...$optional, 'required', 'string', 'regex:/^[a-f0-9]{48}$/D'],
        ];
    }
}
