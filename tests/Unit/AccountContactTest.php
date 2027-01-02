<?php

namespace Tests\Unit;

use App\Support\AccountContact;
use Illuminate\Support\Facades\Validator;
use Tests\TestCase;

final class AccountContactTest extends TestCase
{
    public function test_only_exact_gmail_domains_are_allowed_and_aliases_are_preserved_for_delivery(): void
    {
        $address = AccountContact::email('  First.Last+Club@GMAIL.COM ');
        $this->assertSame('first.last+club@gmail.com', $address);
        $this->assertTrue(Validator::make(['email' => $address], ['email' => AccountContact::gmailRules()])->passes());
        $this->assertSame('firstlast@gmail.com', AccountContact::gmailMailbox($address));
        $this->assertSame('firstlast@gmail.com', AccountContact::gmailMailbox('First.Last@gmail.com'));

        foreach ([null, false, [], 111, '', '@gmail.com', 'a@@gmail.com', 'a..b@gmail.com',
            'a b@gmail.com', 'a@googlemail.com', 'a@mygmail.com', 'a@sub.gmail.com',
            'a@gmail.com.fake', 'a@gmail.com@other.org', 'a@gmail.com,other@gmail.com',
            str_repeat('a', 250).'@gmail.com'] as $value) {
            $this->assertTrue(Validator::make(
                ['email' => AccountContact::email($value)], ['email' => AccountContact::gmailRules()]
            )->fails(), 'Unexpectedly accepted: '.json_encode($value));
        }
    }

    public function test_normalized_phones_match_contact_lookup_and_preserve_international_numbers(): void
    {
        foreach ([
            ['٠١٠ ١٢٣٤ ٥٦٧٨', '01012345678'],
            ['(+20) 101-234-5678', '01012345678'],
            ['۰۰۲۰۱۰۱۲۳۴۵۶۷۸', '01012345678'],
            ['+971 50 123 4567', '+971501234567'],
            ['0044 7700 900123', '+447700900123'],
            ['1234567', '1234567'],
            ['+123456789012345', '+123456789012345'],
        ] as [$raw, $phone]) {
            $normalized = AccountContact::phone($raw);
            $this->assertSame($phone, $normalized);
            $this->assertTrue(Validator::make(
                ['phone' => $normalized], ['phone' => AccountContact::phoneRules()]
            )->passes());
        }
    }

    public function test_invalid_or_non_string_phone_input_cannot_turn_into_a_valid_contact(): void
    {
        foreach ([null, [], false, 1012345678, '', 'phone', '01012345678x', '++201012345678',
            '123456', '00123456', '+01234567', '1234567890123456', '+1234567890123456',
            '1111111', '٠٠٠٠٠٠٠٠٠٠٠', '+999999999'] as $value) {
            $this->assertTrue(Validator::make(
                ['phone' => AccountContact::phone($value)], ['phone' => AccountContact::phoneRules()]
            )->fails(), 'Unexpectedly accepted: '.json_encode($value));
        }
    }
}
