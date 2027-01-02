<?php

namespace Tests\Feature;

use App\Mail\EmailOtpMail;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\Support\VerifiesAccountContact;
use Tests\TestCase;

class EmailOtpVerificationTest extends TestCase
{
    use RefreshDatabase, VerifiesAccountContact;

    private const SEND = '/api/v1/auth/email/send-otp';
    private const VERIFY = '/api/v1/auth/email/verify';
    private const PROFILE = '/api/v1/profile';
    private const ME = '/api/v1/auth/me';
    private const FORGOT = '/api/v1/auth/forgot-password';

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now()->startOfSecond());
        $this->fakeContactMail();
    }

    public function test_registration_issues_an_account_token_only_after_a_private_code_has_confirmed_the_gmail_address(): void
    {
        $email = 'newplayer@gmail.com';
        $signup = [
            'name' => 'لاعب جديد', 'email' => $email, 'phone' => '01000009101', 'password' => 'test-password',
        ];
        $this->postJson('/api/v1/auth/register', $signup + ['email_verified' => true, 'email_verified_at' => now()])
            ->assertUnprocessable()->assertJsonValidationErrors('verification_token')->assertJsonMissingPath('data.token');
        $proof = $this->contactProof($email, $signup['phone'], 'player');
        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('personal_access_tokens', 0);
        $mail = Mail::sent(EmailOtpMail::class)->sole();
        $this->assertSame(5, $mail->minutes);
        $registered = $this->postJson('/api/v1/auth/register', $signup + ['verification_token' => $proof])
            ->assertCreated()->assertJsonPath('data.email_verified', true)
            ->assertJsonMissingPath('otp')->assertJsonMissingPath('data.otp')->assertDontSee($proof);
        $player = User::where('email', $email)->sole();
        $this->assertNotNull($player->email_verified_at);
        $this->assertSame($signup['phone'], $player->phone);
        $this->assertSame(1, $player->tokens()->count());

        $this->withToken($registered->json('data.token'));
        $this->getJson(self::ME)->assertOk()->assertJsonPath('data.email_verified', true);
        $this->getJson(self::PROFILE)->assertOk()->assertJsonPath('data.email_verified', true);
        $this->postJson(self::SEND)->assertConflict();
        Mail::assertSent(EmailOtpMail::class, 1);
    }

    public function test_resend_cooldown_and_replacement_are_bound_to_the_account_not_the_session(): void
    {
        $player = $this->player();
        Sanctum::actingAs($player, ['*']);
        $first = $this->sendCode();
        $this->travel(59)->seconds();
        Sanctum::actingAs($player->fresh(), ['*']);
        $this->postJson(self::SEND)->assertStatus(429);
        Mail::assertSent(EmailOtpMail::class, 1);
        $this->travel(1)->second();
        $replacement = $this->sendCode();
        Mail::assertSent(EmailOtpMail::class, 2);
        $this->assertNotSame($first, $replacement);
        $this->postJson(self::VERIFY, ['otp' => $first])->assertUnprocessable();
        $this->assertNull($player->fresh()->email_verified_at);
        $this->postJson(self::VERIFY, ['otp' => $replacement])->assertOk();
        $this->assertNotNull($player->fresh()->email_verified_at);
    }

    public function test_five_failed_checks_exhaust_even_the_right_code_and_a_fresh_code_recovers(): void
    {
        $player = $this->player();
        Sanctum::actingAs($player, ['*']);
        $code = $this->sendCode();
        for ($guess = 1; $guess <= 5; $guess++) {
            $wrong = sprintf('%06d', ((int) $code + $guess) % 1000000);
            $this->postJson(self::VERIFY, ['otp' => $wrong])->assertUnprocessable();
        }
        $this->postJson(self::VERIFY, ['otp' => $code])->assertUnprocessable();
        $this->assertNull($player->fresh()->email_verified_at);
        $this->travel(61)->seconds();
        $fresh = $this->sendCode();
        $this->postJson(self::VERIFY, ['otp' => $fresh])->assertOk();
        $this->assertNotNull($player->fresh()->email_verified_at);
    }

    public function test_a_code_is_private_to_one_account_and_expires_at_five_minutes(): void
    {
        $player = $this->player();
        Sanctum::actingAs($player, ['*']);
        $code = $this->sendCode();
        $other = $this->player();
        Sanctum::actingAs($other, ['*']);
        $this->postJson(self::VERIFY, ['otp' => $code])->assertUnprocessable();
        $this->assertNull($other->fresh()->email_verified_at);
        $this->travel(5)->minutes();
        Sanctum::actingAs($player, ['*']);
        $this->postJson(self::VERIFY, ['otp' => $code])->assertUnprocessable();
        $this->assertNull($player->fresh()->email_verified_at);
    }

    public function test_a_changed_email_needs_the_current_password_and_fresh_proof_before_password_recovery(): void
    {
        $player = User::factory()->create()->assignRole(Role::findOrCreate('player', 'web'));
        Sanctum::actingAs($player, ['*']);
        $original = $player->email;
        $new = ['email' => 'replacement@gmail.com'];
        $this->putJson(self::PROFILE, $new + ['current_password' => 'password'])
            ->assertUnprocessable()->assertJsonValidationErrors('verification_token');
        $this->postJson(self::FORGOT, $new)->assertAccepted();
        Mail::assertNothingSent();
        $proof = $this->contactProof($new['email'], $player->phone, 'email_change', $player->id);
        $change = $new + ['verification_token' => $proof];
        $this->putJson(self::PROFILE, $change)->assertUnprocessable()->assertJsonValidationErrors('current_password');
        $this->putJson(self::PROFILE, $change + ['current_password' => 'not-the-password'])
            ->assertUnprocessable()->assertJsonValidationErrors('current_password');
        $this->assertSame($original, $player->fresh()->email);
        $this->assertNotNull($player->fresh()->email_verified_at);
        $this->putJson(self::PROFILE, $change + ['current_password' => 'password'])
            ->assertOk()->assertJsonPath('data.email_verified', true);
        $this->assertSame($new['email'], $player->fresh()->email);
        $this->assertNotNull($player->fresh()->email_verified_at);
        $this->postJson(self::FORGOT, ['email' => $original])->assertAccepted();
        Mail::assertSent(EmailOtpMail::class, 1);
        $this->travel(61)->seconds();
        $this->postJson(self::FORGOT, $new)->assertAccepted();
        Mail::assertSent(EmailOtpMail::class, fn (EmailOtpMail $mail) => $mail->hasTo($new['email'])
            && $mail->purpose === 'reset_password');
    }

    public function test_a_pending_code_is_cancelled_even_if_the_account_returns_to_its_original_email(): void
    {
        $player = User::factory()->unverified()->create(['email' => 'originalplayer@gmail.com'])
            ->assignRole(Role::findOrCreate('player', 'web'));
        $original = $player->email;
        Sanctum::actingAs($player, ['*']);
        $code = $this->sendCode();
        $this->assertDatabaseHas('email_otps', ['user_id' => $player->id, 'purpose' => 'verify_email']);
        foreach (['newaddress@gmail.com', $original] as $email) {
            $proof = $this->contactProof($email, $player->phone, 'email_change', $player->id);
            $this->putJson(self::PROFILE, [
                'email' => $email, 'current_password' => 'password', 'verification_token' => $proof,
            ])->assertOk()->assertJsonPath('data.email_verified', true);
            $this->assertDatabaseMissing('email_otps', ['user_id' => $player->id]);
            Sanctum::actingAs($player->fresh(), ['*']);
        }
        $this->postJson(self::VERIFY, ['otp' => $code])->assertUnprocessable();
        $this->assertSame($original, $player->fresh()->email);
        $this->assertNotNull($player->fresh()->email_verified_at);
        Mail::assertSent(EmailOtpMail::class, 3);
    }

    public function test_a_club_edit_cannot_carry_over_the_staff_members_verified_address(): void
    {
        $club = Tenant::factory()->create(['status' => 'active', 'phone' => '01000009102']);
        $owner = User::factory()->for($club)->create()->assignRole('tenant_owner');
        $club->update(['owner_id' => $owner->id]);
        $staff = User::factory()->for($club)->create()->assignRole('tenant_staff');
        Sanctum::actingAs($owner, ['*']);
        $email = 'newstaff@gmail.com';
        $this->patchJson('/api/v1/partner/staff/'.$staff->id, ['email' => $email])
            ->assertUnprocessable()->assertJsonValidationErrors('verification_token');
        $this->assertSame($staff->email, $staff->fresh()->email);
        $this->assertEquals($staff->email_verified_at, $staff->fresh()->email_verified_at);
        Mail::assertNothingSent();
        $this->travel(2)->seconds();
        $proof = $this->contactProof($email, $staff->phone, 'email_change', $staff->id);
        $this->patchJson('/api/v1/partner/staff/'.$staff->id, [
            'email' => $email, 'verification_token' => $proof,
        ])->assertOk();
        $this->assertSame($email, $staff->fresh()->email);
        $this->assertNotNull($staff->fresh()->email_verified_at);
        $this->assertTrue($staff->fresh()->email_verified_at->gt($staff->email_verified_at));
        $this->assertEquals($owner->email_verified_at, $owner->fresh()->email_verified_at);
    }

    public function test_anonymous_checkout_and_disabled_accounts_cannot_request_or_confirm_a_code(): void
    {
        $this->postJson(self::SEND)->assertUnauthorized();
        $this->postJson(self::VERIFY, ['otp' => '123456'])->assertUnauthorized();
        $player = $this->player();
        Sanctum::actingAs($player, ['subscription:checkout']);
        $this->postJson(self::SEND)->assertForbidden();
        $this->postJson(self::VERIFY, ['otp' => '123456'])->assertForbidden();
        foreach (['inactive', 'banned'] as $status) {
            $player->update(['status' => $status]);
            Sanctum::actingAs($player->fresh(), ['*']);
            $this->postJson(self::SEND)->assertForbidden();
            $this->postJson(self::VERIFY, ['otp' => '123456'])->assertForbidden();
        }
        Mail::assertNothingSent();
    }

    private function player(): User
    {
        return User::factory()->unverified()->create()->assignRole(Role::findOrCreate('player', 'web'));
    }

    private function sendCode(): string
    {
        $this->postJson(self::SEND)->assertAccepted()->assertJsonMissingPath('data.otp')->assertJsonMissingPath('otp');

        return Mail::sent(EmailOtpMail::class)->last()->code;
    }
}
