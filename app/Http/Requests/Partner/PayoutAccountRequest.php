<?php

namespace App\Http\Requests\Partner;

use Closure;
use Illuminate\Foundation\Http\FormRequest;

class PayoutAccountRequest extends FormRequest
{
    protected function prepareForValidation(): void
    {
        if (is_string($this->input('iban'))) {
            $this->merge(['iban' => strtoupper(str_replace(' ', '', $this->input('iban')))]);
        }
        if (is_string($this->input('phone'))) {
            $this->merge(['phone' => str_replace([' ', '-'], '', $this->input('phone'))]);
        }
    }

    public function rules(): array
    {
        $method = $this->input('method');
        $bank = $method === 'bank_transfer';

        return [
            'method' => ['required', 'string', 'in:instapay,vodafone_cash,bank_transfer'],
            'beneficiary_name' => ['required', 'string', 'max:150'],
            'phone' => $method === 'vodafone_cash'
                ? ['required', 'string', 'regex:/^(?:0|\+20)1[0125]\d{8}$/D'] : ['missing'],
            'instapay_address' => $method === 'instapay'
                ? ['required', 'string', 'regex:/^[a-z0-9][a-z0-9._-]{0,63}@instapay$/iD'] : ['missing'],
            'bank_name' => $bank ? ['required', 'string', 'max:150'] : ['missing'],
            'account_number' => $bank
                ? ['required_without:iban', 'missing_with:iban', 'string', 'regex:/^(?=.*[0-9])[A-Za-z0-9][A-Za-z0-9-]{3,38}[A-Za-z0-9]$/D'] : ['missing'],
            'iban' => $bank
                ? ['bail', 'required_without:account_number', 'missing_with:account_number', 'string',
                    'regex:/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/D', $this->validateIban(...)] : ['missing'],
            'status' => ['missing'],
            'tenant_id' => ['missing'],
            'reviewed_by' => ['missing'],
        ];
    }

    // Check the IBAN check digits without converting the whole account to a PHP integer.
    private function validateIban(string $attribute, string $value, Closure $fail): void
    {
        $remainder = 0;
        foreach (str_split(substr($value, 4).substr($value, 0, 4)) as $char) {
            $remainder = ord($char) >= 65
                ? ($remainder * 100 + ord($char) - 55) % 97
                : ($remainder * 10 + (int) $char) % 97;
        }
        if ($remainder !== 1) {
            $fail('راجع رقم الآيبان؛ أرقام التحقق غير متطابقة.');
        }
    }
}
