<?php

namespace Tests\Feature;

use App\Mail\EmailOtpMail;
use App\Models\Tenant;
use App\Models\User;
use App\Services\RegistrationOtpService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Laravel\Sanctum\Sanctum;
use RuntimeException;
use Tests\Support\VerifiesAccountContact;
use Tests\TestCase;

final class RegistrationOtpTest extends TestCase
{
    use RefreshDatabase, VerifiesAccountContact;

    private const SEND = '/api/v1/auth/registration/send-otp';
    private const VERIFY = '/api/v1/auth/registration/verify-otp';
    private const PLAYER = '/api/v1/auth/register';
    private const CLUB = '/api/v1/auth/tenant/register';
    private const STAFF = '/api/v1/partner/staff';
    private const CONTACT = ['email' => 'example.player@gmail.com', 'phone' => '01012345678'];
    private const SIGNUP = self::CONTACT + ['name' => 'Player', 'password' => 'secret-test'];

    protected function setUp(): void
    {
        parent::setUp();
        $this->fakeContactMail();
    }

    public function test_preflight_requires_gmail_phone_and_the_right_scope_before_sending(): void
    {
        $this->postJson(self::SEND)->assertUnprocessable()->assertJsonValidationErrors(['purpose', 'email', 'phone']);
        $this->postJson(self::SEND, ['email' => 'fake@gmail.com.example', 'phone' => '00000000', 'purpose' => 'player'])
            ->assertUnprocessable()->assertJsonValidationErrors(['email', 'phone']);
        $this->postJson(self::SEND, self::CONTACT + ['purpose' => 'tenant_staff'])
            ->assertUnprocessable()->assertJsonValidationErrors('tenant_id');
        $this->postJson(self::SEND, self::CONTACT + ['purpose' => 'email_change'])
            ->assertUnprocessable()->assertJsonValidationErrors('user_id');
        $this->postJson(self::SEND, self::CONTACT + ['purpose' => 'player', 'tenant_id' => 1])
            ->assertUnprocessable()->assertJsonValidationErrors('tenant_id');
        $this->postJson(self::SEND, self::CONTACT + ['purpose' => 'super_admin'])
            ->assertUnprocessable()->assertJsonValidationErrors('purpose');
        Mail::assertNothingSent();
        $this->assertDatabaseCount('registration_otps', 0);
    }

    public function test_direct_creation_cannot_bypass_gmail_or_required_phones_for_any_role(): void
    {
        $bad = ['email' => 'new@outlook.com', 'phone' => ''] + self::SIGNUP;
        $this->postJson(self::PLAYER, $bad)->assertUnprocessable()
            ->assertJsonValidationErrors(['email', 'phone', 'verification_token']);
        $this->postJson(self::CLUB, ['owner_email' => 'owner@example.org'])->assertUnprocessable()
            ->assertJsonValidationErrors(['owner_email', 'owner_phone', 'phone', 'verification_token']);
        $this->assertDatabaseCount('tenants', 0);
        $this->assertDatabaseCount('users', 0);
        $club = $this->clubWithOwner();
        Sanctum::actingAs($club->owner);
        $this->postJson(self::STAFF, $bad)->assertUnprocessable()
            ->assertJsonValidationErrors(['email', 'phone', 'verification_token']);
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('personal_access_tokens', 0);
        Mail::assertNothingSent();
    }

    public function test_otp_and_proof_are_secret_single_use_and_bound_to_the_normalized_pair(): void
    {
        $challenge = $this->challenge();
        $record = DB::table('registration_otps')->sole();
        $this->assertNotSame($challenge['otp'], $record->code_hash);
        $this->assertStringNotContainsString(self::CONTACT['email'], json_encode($record));
        $this->postJson(self::VERIFY.'?otp='.$challenge['otp'], $challenge)->assertUnprocessable();
        $this->postJson(self::VERIFY, ['otp' => (int) $challenge['otp']] + $challenge)
            ->assertUnprocessable()->assertJsonValidationErrors('otp');
        $result = $this->postJson(self::VERIFY, $challenge)->assertOk()->assertJsonPath('data.expires_in', 600);
        $this->assertTrue($result->headers->hasCacheControlDirective('no-store'));
        $proof = $result->json('data.verification_token');
        $this->assertMatchesRegularExpression('/^[a-f0-9]{48}$/D', $proof);
        $this->postJson(self::VERIFY, $challenge)->assertUnprocessable()->assertJsonValidationErrors('otp');
        $record = DB::table('registration_otps')->sole();
        $this->assertNull($record->code_hash);
        $this->assertSame(hash('sha256', $proof), $record->proof_hash);
        $this->postJson(self::PLAYER.'?verification_token='.$proof, self::SIGNUP)
            ->assertUnprocessable()->assertJsonValidationErrors('verification_token');
        $payload = self::SIGNUP + ['verification_token' => $proof];
        foreach ([['phone' => '01112345678'], ['email' => 'exampleplayer@gmail.com']] as $mismatch) {
            $this->postJson(self::PLAYER, $mismatch + $payload)->assertUnprocessable()->assertJsonValidationErrors('verification_token');
        }
        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('personal_access_tokens', 0);
        $formatted = ['phone' => '(+٢٠) ١٠١-٢٣٤-٥٦٧٨', 'email' => 'Example.Player@GMAIL.COM'];
        $this->postJson(self::PLAYER, $formatted + $payload)->assertCreated()
            ->assertJsonPath('data.user.phone', self::CONTACT['phone'])
            ->assertJsonPath('data.user.email', self::CONTACT['email']);
        $this->assertDatabaseCount('registration_otps', 0);
        foreach ($formatted as $login) {
            $this->postJson('/api/v1/auth/login', ['login' => $login, 'password' => $payload['password']])->assertOk();
        }
        $this->postJson(self::SEND, $formatted + ['purpose' => 'player'])->assertUnprocessable()
            ->assertJsonValidationErrors(['email', 'phone']);
        Mail::assertSent(EmailOtpMail::class, 1);
    }

    public function test_owner_proof_creates_only_a_pending_club_with_two_separate_contacts(): void
    {
        $proof = $this->contactProof(self::CONTACT['email'], self::CONTACT['phone'], 'tenant_owner');
        $this->postJson(self::PLAYER, self::SIGNUP + ['verification_token' => $proof])
            ->assertUnprocessable()->assertJsonValidationErrors('verification_token');
        $payload = [
            'owner_name' => 'Owner', 'owner_email' => self::CONTACT['email'], 'owner_phone' => self::CONTACT['phone'],
            'owner_password' => 'secret-test', 'name' => 'Club', 'city' => 'Cairo', 'address' => 'Nasr City',
            'phone' => '02 1234 5678', 'verification_token' => $proof,
        ];
        $this->postJson(self::CLUB, ['owner_phone' => '0212345678'] + $payload)
            ->assertUnprocessable()->assertJsonValidationErrors('verification_token');
        $this->assertDatabaseCount('tenants', 0);
        $this->assertDatabaseCount('users', 0);
        $this->postJson(self::CLUB, $payload)->assertCreated()->assertJsonMissingPath('data.token')
            ->assertJsonPath('data.owner_email_verified', true)->assertJsonPath('data.tenant.status', 'pending');
        $owner = User::sole();
        $this->assertTrue($owner->hasRole('tenant_owner'));
        $this->assertSame('inactive', $owner->status);
        $this->assertSame(self::CONTACT['phone'], $owner->phone);
        $this->assertSame('0212345678', $owner->tenant->phone);
        $this->assertDatabaseCount('personal_access_tokens', 0);
    }

    public function test_only_the_intended_club_can_use_a_staff_proof(): void
    {
        $club = $this->clubWithOwner();
        $other = $this->clubWithOwner();
        $proof = $this->contactProof(self::CONTACT['email'], self::CONTACT['phone'], 'tenant_staff', $club->id);
        $payload = self::SIGNUP + ['verification_token' => $proof, 'tenant_id' => $club->id];
        $this->postJson(self::STAFF, $payload)->assertUnauthorized();
        Sanctum::actingAs($other->owner);
        $this->postJson(self::STAFF, $payload)->assertUnprocessable()->assertJsonValidationErrors('verification_token');
        $this->assertDatabaseCount('users', 2);
        Sanctum::actingAs($club->owner);
        $this->postJson(self::STAFF, $payload)->assertCreated()
            ->assertJsonPath('data.email_verified', true)->assertJsonMissingPath('data.token');
        $this->assertDatabaseHas('users', self::CONTACT + ['tenant_id' => $club->id]);
        $this->assertDatabaseCount('registration_otps', 0);
    }

    public function test_email_change_requires_target_and_final_phone_and_phone_edits_do_not_require_otp(): void
    {
        $person = User::factory()->create();
        $other = User::factory()->create(['phone' => '+201110002222']);
        $proof = $this->contactProof(self::CONTACT['email'], self::CONTACT['phone'], 'email_change', $person->id);
        $body = self::CONTACT + ['current_password' => 'password', 'verification_token' => $proof];
        Sanctum::actingAs($other, ['*']);
        $this->patchJson('/api/v1/profile', $body)->assertUnprocessable()->assertJsonValidationErrors('verification_token');
        Sanctum::actingAs($person, ['*']);
        $this->patchJson('/api/v1/profile', ['phone' => '01112345678'] + $body)
            ->assertUnprocessable()->assertJsonValidationErrors('verification_token');
        $this->patchJson('/api/v1/profile', $body)->assertOk()->assertJsonPath('data.email_verified', true);
        foreach ([null, 'letters', '01110002222'] as $phone) {
            $this->patchJson('/api/v1/profile', compact('phone'))->assertUnprocessable()->assertJsonValidationErrors('phone');
        }
        $this->patchJson('/api/v1/profile', ['phone' => '٠١٢ ١٢٣٤ ٥٦٧٨'])->assertOk();
        $this->assertSame('01212345678', $person->fresh()->phone);
        $this->assertTrue($person->fresh()->hasVerifiedEmail());
        Mail::assertSent(EmailOtpMail::class, 1);
    }

    public function test_wrong_attempts_are_committed_and_expiry_is_enforced_without_cleanup(): void
    {
        $challenge = $this->challenge();
        $wrong = sprintf('%06d', ((int) $challenge['otp'] + 1) % 1000000);
        for ($i = 0; $i < 5; $i++) {
            $this->postJson(self::VERIFY, ['otp' => $wrong] + $challenge)->assertUnprocessable();
        }
        $this->assertDatabaseHas('registration_otps', ['attempts' => 5]);
        $this->postJson(self::VERIFY, $challenge)->assertUnprocessable();
        $this->travel(60)->seconds();
        $fresh = $this->challenge();
        $this->travel(5)->minutes();
        $this->postJson(self::VERIFY, $fresh)->assertUnprocessable();
        $proof = $this->contactProof(self::CONTACT['email'], self::CONTACT['phone'], 'player');
        $this->travel(10)->minutes();
        $this->postJson(self::PLAYER, self::SIGNUP + ['verification_token' => $proof])
            ->assertUnprocessable()->assertJsonValidationErrors('verification_token');
        $this->assertDatabaseCount('users', 0);
    }

    public function test_unchanged_legacy_email_does_not_block_an_edit_or_bypass_new_address_checks(): void
    {
        $user = User::factory()->create(['email' => 'Old.Player@Example.org']);
        Sanctum::actingAs($user, ['*']);
        $this->patchJson('/api/v1/profile', ['email' => 'old.player@example.org', 'name' => 'Updated'])
            ->assertOk()->assertJsonPath('data.email_verified', true)->assertJsonPath('data.name', 'Updated');
        $this->patchJson('/api/v1/profile', ['email' => 'new@example.org', 'current_password' => 'password'])
            ->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->assertSame('Old.Player@Example.org', $user->fresh()->email);
        Mail::assertNothingSent();
    }

    public function test_failed_registration_rolls_back_proof_consumption_but_a_committed_proof_cannot_be_replayed(): void
    {
        $proof = $this->contactProof(self::CONTACT['email'], self::CONTACT['phone'], 'player');
        $registration = app(RegistrationOtpService::class);
        DB::beginTransaction();
        try {
            $registration->consume($proof, self::CONTACT['email'], self::CONTACT['phone'], 'player');
            $this->assertDatabaseCount('registration_otps', 0);
        } finally {
            DB::rollBack();
        }
        $payload = self::SIGNUP + ['verification_token' => $proof];
        $this->postJson(self::PLAYER, $payload)->assertCreated();
        // Release the unique values to test the proof itself, not the user uniqueness validator.
        User::sole()->update(['phone' => '01112345678', 'email' => 'another@gmail.com']);
        $this->postJson(self::PLAYER, $payload)->assertUnprocessable()->assertJsonValidationErrors('verification_token');
        $this->assertDatabaseCount('users', 1);
    }

    public function test_resending_replaces_challenges_and_throttles_the_inbox_across_aliases_and_roles(): void
    {
        $first = $this->challenge();
        $alias = ['email' => 'exampleplayer+club@gmail.com', 'purpose' => 'tenant_owner'] + self::CONTACT;
        $this->travel(59)->seconds();
        $this->postJson(self::SEND, $alias)->assertTooManyRequests();
        $this->travel(1)->second();
        $this->postJson(self::SEND, $alias)->assertAccepted();
        $this->postJson(self::VERIFY, $first)->assertUnprocessable();
        for ($i = 0; $i < 3; $i++) {
            $this->travel(61)->seconds();
            $this->challenge();
        }
        $this->travel(61)->seconds();
        $this->postJson(self::SEND, $alias)->assertTooManyRequests();
        $this->assertDatabaseCount('registration_otps', 1);
        Mail::assertSent(EmailOtpMail::class, 5);
    }

    public function test_delivery_failure_does_not_leave_a_usable_challenge(): void
    {
        Mail::shouldReceive('mailer')->once()->with('gmail')->andThrow(new RuntimeException('PRIVATE SMTP MESSAGE'));
        $this->postJson(self::SEND, self::CONTACT + ['purpose' => 'player'])->assertStatus(503)
            ->assertJsonMissingPath('data.challenge_id')->assertDontSee('PRIVATE SMTP MESSAGE');
        $this->assertDatabaseCount('registration_otps', 0);
        $this->assertDatabaseCount('users', 0);
    }

    private function challenge(): array
    {
        $response = $this->postJson(self::SEND, self::CONTACT + ['purpose' => 'player'])
            ->assertAccepted()->assertJsonPath('data.expires_in', 300)->assertJsonPath('data.resend_after', 60);
        $this->assertMatchesRegularExpression('/^[a-f0-9]{40}$/D', $response->json('data.challenge_id'));

        return ['challenge_id' => $response->json('data.challenge_id'), 'otp' => Mail::sent(EmailOtpMail::class)->last()->code];
    }

    private function clubWithOwner(): Tenant
    {
        $club = Tenant::factory()->create(['status' => 'active', 'phone' => '0212345678']);
        $owner = User::factory()->for($club)->create()->assignRole('tenant_owner');
        $club->update(['owner_id' => $owner->id]);

        return $club;
    }
}
