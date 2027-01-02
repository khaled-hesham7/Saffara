<?php

namespace Tests\Support;

use App\Mail\EmailOtpMail;
use Illuminate\Support\Facades\Mail;

trait VerifiesAccountContact
{
    private function fakeContactMail(): void
    {
        Mail::fake();
        config([
            'mail.mailers.gmail.username' => 'sender@example.com',
            'mail.mailers.gmail.password' => 'test-only',
        ]);
    }

    private function contactProof(string $email, string $phone, string $purpose, ?int $scopeId = null): string
    {
        $contact = compact('email', 'phone', 'purpose') + match ($purpose) {
            'tenant_staff' => ['tenant_id' => $scopeId],
            'email_change' => ['user_id' => $scopeId],
            default => [],
        };
        $challenge = $this->postJson('/api/v1/auth/registration/send-otp', $contact)
            ->assertAccepted()->assertJsonMissingPath('otp')->assertJsonMissingPath('data.otp')
            ->assertJsonMissingPath('data.verification_token')->json('data.challenge_id');
        $this->assertNotEmpty($challenge);
        $mail = Mail::sent(EmailOtpMail::class)->last();
        $this->assertNotNull($mail);
        $this->assertSame('gmail', $mail->mailer);
        $this->assertSame($purpose, $mail->purpose);
        $this->assertTrue($mail->hasTo(strtolower(trim($email))));
        $this->assertMatchesRegularExpression('/^\d{6}$/D', $mail->code);

        $proof = $this->postJson('/api/v1/auth/registration/verify-otp', [
            'challenge_id' => $challenge, 'otp' => $mail->code,
        ])->assertOk()->assertJsonMissingPath('data.token')->json('data.verification_token');
        $this->assertNotEmpty($proof);

        return $proof;
    }
}
