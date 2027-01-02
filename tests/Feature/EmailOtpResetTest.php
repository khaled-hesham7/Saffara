<?php

namespace Tests\Feature;

use App\Mail\EmailOtpMail;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Laravel\Sanctum\Sanctum;
use RuntimeException;
use Spatie\Permission\Models\Role;
use Tests\Support\VerifiesAccountContact;
use Tests\TestCase;

final class EmailOtpResetTest extends TestCase
{
    use RefreshDatabase, VerifiesAccountContact;

    private const FORGOT = '/api/v1/auth/forgot-password';
    private const RESET = '/api/v1/auth/reset-password';
    private const SEND = '/api/v1/auth/email/send-otp';
    private const VERIFY = '/api/v1/auth/email/verify';
    private const NEW_PASSWORD = 'My-new-password-502';

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now()->startOfSecond());
        $this->fakeContactMail();
    }

    public function test_reset_is_one_use_and_revokes_all_sessions_and_tokens_for_only_this_account(): void
    {
        $user = User::factory()->create()->assignRole(Role::findOrCreate('player', 'web'));
        $other = User::factory()->create();
        $user->createToken('web_session_token');
        $user->createToken('subscription_checkout', ['subscription:checkout']);
        $other->createToken('web_session_token');
        config(['session.driver' => 'database', 'session.connection' => null]);
        foreach ([$user, $other] as $account) {
            DB::table('sessions')->insert([
                'id' => 'browser-'.$account->id, 'user_id' => $account->id, 'payload' => '', 'last_activity' => time(),
            ]);
        }
        $code = $this->requestReset($user);
        $record = DB::table('email_otps')->sole();
        $this->assertSame($user->id, $record->user_id);
        $this->assertSame('reset_password', $record->purpose);
        $this->assertSame(64, strlen($record->code_hash));
        $this->assertNotSame($code, $record->code_hash);
        $this->assertNotSame(hash('sha256', $code), $record->code_hash);
        $body = $this->payload($user, $code);
        $this->postJson(self::RESET, ['password_confirmation' => 'unmatched'] + $body)
            ->assertUnprocessable()->assertJsonValidationErrors('password');
        $this->postJson(self::RESET, $body)->assertOk()->assertJsonMissingPath('token')->assertJsonMissingPath('data.token');
        $this->assertDatabaseCount('email_otps', 0);
        $this->assertSame(0, $user->tokens()->count());
        $this->assertSame(1, $other->tokens()->count());
        $this->assertDatabaseMissing('sessions', ['user_id' => $user->id]);
        $this->assertDatabaseHas('sessions', ['user_id' => $other->id]);
        $this->assertNotSame($user->remember_token, $user->fresh()->remember_token);
        $this->assertTrue(Hash::check(self::NEW_PASSWORD, $user->fresh()->password));
        $this->assertEquals($user->email_verified_at, $user->fresh()->email_verified_at);
        $this->postJson(self::RESET, $body)->assertUnprocessable();
        $this->postJson('/api/v1/auth/login', ['login' => $user->email, 'password' => 'password'])->assertUnauthorized();
        $this->postJson('/api/v1/auth/login', ['login' => $user->phone, 'password' => self::NEW_PASSWORD])
            ->assertOk()->assertJsonPath('data.email_verified', true);
    }

    public function test_forgot_has_one_public_response_and_only_delivers_to_an_active_verified_mailbox(): void
    {
        $user = User::factory()->create();
        $unverified = User::factory()->unverified()->create();
        $banned = User::factory()->create(['status' => 'banned']);
        $inactive = User::factory()->create(['status' => 'inactive']);
        $deleted = User::factory()->create();
        $deleted->delete();
        $expected = $this->postJson(self::FORGOT, ['email' => $user->email])->assertAccepted()->json();
        foreach (['unknown@example.com', $unverified->email, $inactive->email, $banned->email, $deleted->email] as $email) {
            $this->postJson(self::FORGOT, ['email' => $email])->assertAccepted()->assertExactJson($expected);
        }
        Mail::assertSent(EmailOtpMail::class, 1);
        Mail::assertSent(EmailOtpMail::class, fn (EmailOtpMail $mail) => $mail->hasTo($user->email)
            && $mail->purpose === 'reset_password' && $mail->mailer === 'gmail');
        $this->assertDatabaseCount('email_otps', 1);
        $this->postJson(self::FORGOT, ['email' => $user->email])->assertStatus(429);
    }

    public function test_code_cannot_cross_purpose_or_account_and_password_or_status_edits_kill_it(): void
    {
        $user = User::factory()->create();
        $other = User::factory()->create();
        $code = $this->requestReset($user);
        $this->postJson(self::RESET, $this->payload($other, $code))->assertUnprocessable();
        $this->postJson(self::RESET.'?otp='.$code, $this->payload($user, $code))->assertUnprocessable();
        $this->postJson(self::RESET, ['otp' => 123456] + $this->payload($user, $code))->assertUnprocessable();
        $this->assertTrue(Hash::check('password', $other->fresh()->password));
        Sanctum::actingAs($user, ['*']);
        $this->postJson(self::VERIFY, ['otp' => $code])->assertUnprocessable();
        $this->putJson('/api/v1/profile/change-password', [
            'current_password' => 'password', 'password' => 'updated-password', 'password_confirmation' => 'updated-password',
        ])->assertOk();
        $this->assertDatabaseCount('email_otps', 0);
        $this->postJson(self::RESET, $this->payload($user, $code))->assertUnprocessable();
        $again = $this->requestReset($user);
        $user->update(['status' => 'banned']);
        $user->update(['status' => 'active']);
        $this->postJson(self::RESET, $this->payload($user, $again))->assertUnprocessable();
        $unverified = User::factory()->unverified()->create();
        Sanctum::actingAs($unverified, ['*']);
        $this->postJson(self::SEND)->assertAccepted();
        $verification = Mail::sent(EmailOtpMail::class)->last()->code;
        $this->postJson(self::RESET, $this->payload($unverified, $verification))->assertUnprocessable();
        $this->assertTrue(Hash::check('password', $unverified->fresh()->password));
    }

    public function test_reverifying_the_original_address_does_not_revive_an_old_password_reset_code(): void
    {
        $user = User::factory()->create(['email' => 'originaluser@gmail.com'])
            ->assignRole(Role::findOrCreate('player', 'web'));
        $code = $this->requestReset($user);
        foreach (['newuser@gmail.com', $user->email] as $email) {
            Sanctum::actingAs($user->fresh(), ['*']);
            $proof = $this->contactProof($email, $user->phone, 'email_change', $user->id);
            $this->putJson('/api/v1/profile', [
                'email' => $email, 'current_password' => 'password', 'verification_token' => $proof,
            ])->assertOk()->assertJsonPath('data.email_verified', true);
            $this->assertDatabaseMissing('email_otps', ['user_id' => $user->id]);
        }
        $this->assertSame($user->email, $user->fresh()->email);
        $this->postJson(self::RESET, $this->payload($user, $code))->assertUnprocessable();
        $this->assertTrue(Hash::check('password', $user->fresh()->password));
    }

    public function test_cooldown_attempts_resend_expiry_and_hourly_budget_apply_across_requests(): void
    {
        $user = User::factory()->create();
        $email = ['email' => $user->email];
        $code = $this->requestReset($user);
        $this->postJson(self::FORGOT, $email)->assertAccepted();
        Mail::assertSent(EmailOtpMail::class, 1);
        $wrong = $code === '000000' ? '000001' : '000000';
        for ($i = 0; $i < 5; $i++) {
            $this->postJson(self::RESET, $this->payload($user, $wrong))->assertUnprocessable();
        }
        $this->postJson(self::RESET, $this->payload($user, $code))->assertUnprocessable();
        $this->travel(60)->seconds();
        $new = $this->requestReset($user);
        $this->assertNotSame($code, $new);
        $this->postJson(self::RESET, $this->payload($user, $code))->assertUnprocessable();
        $this->travel(5)->minutes();
        $this->postJson(self::RESET, $this->payload($user, $new))->assertUnprocessable();
        for ($i = 0; $i < 4; $i++) {
            $this->travel(61)->seconds();
            $this->postJson(self::FORGOT, $email)->assertAccepted();
        }
        Mail::assertSent(EmailOtpMail::class, 5);
        $this->assertTrue(Hash::check('password', $user->fresh()->password));
    }

    public function test_no_sender_means_no_logged_secret_or_unverified_signup_or_access_token(): void
    {
        config(['mail.mailers.gmail.password' => '', 'mail.default' => 'log']);
        $contact = ['email' => 'registered@gmail.com', 'phone' => '01000009121'];
        $this->postJson('/api/v1/auth/registration/send-otp', $contact + ['purpose' => 'player'])
            ->assertStatus(503)->assertJsonMissingPath('data.challenge_id');
        $this->assertDatabaseCount('registration_otps', 0);
        $this->postJson('/api/v1/auth/register', $contact + ['name' => 'Player', 'password' => 'test-password'])
            ->assertUnprocessable()->assertJsonValidationErrors('verification_token')->assertJsonMissingPath('data.token');
        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('personal_access_tokens', 0);
        Sanctum::actingAs(User::factory()->unverified()->create(), ['*']);
        $this->postJson(self::SEND)->assertStatus(503);
        $this->postJson(self::FORGOT, ['email' => 'unknown@example.com'])->assertStatus(503);
        Mail::assertNothingSent();
        $this->assertDatabaseCount('email_otps', 0);
    }

    public function test_smtp_failure_disables_the_code_without_leaking_the_exception_or_recipient(): void
    {
        $user = User::factory()->unverified()->create();
        Sanctum::actingAs($user, ['*']);
        Log::spy();
        Mail::shouldReceive('mailer')->with('gmail')->once()->andThrow(new RuntimeException('SECRET-DELIVERY-INFO'));
        $this->postJson(self::SEND)->assertStatus(503)->assertDontSee('SECRET-DELIVERY-INFO')->assertDontSee($user->email);
        $this->assertDatabaseCount('email_otps', 0);
        Log::shouldHaveReceived('warning')->once()->with('Email OTP delivery failed', [
            'purpose' => 'verify_email', 'exception_type' => RuntimeException::class,
        ]);
    }

    private function requestReset(User $user): string
    {
        $response = $this->postJson(self::FORGOT, ['email' => $user->email])->assertAccepted();
        $mail = Mail::sent(EmailOtpMail::class)->last();
        $this->assertTrue($mail->hasTo($user->email));
        $this->assertSame('reset_password', $mail->purpose);
        $response->assertJsonMissingPath('data.otp')->assertDontSee($mail->code);

        return $mail->code;
    }

    private function payload(User $user, string $code): array
    {
        return ['email' => $user->email, 'otp' => $code, 'password' => self::NEW_PASSWORD, 'password_confirmation' => self::NEW_PASSWORD];
    }
}
