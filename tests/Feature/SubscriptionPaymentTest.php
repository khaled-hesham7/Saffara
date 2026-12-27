<?php

namespace Tests\Feature;

use App\Models\SubscriptionPayment;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class SubscriptionPaymentTest extends TestCase
{
    use RefreshDatabase;

    private const PAY = '/api/v1/partner/subscription/pay';
    private const REVIEW = '/api/v1/admin/subscription-payments';
    private const CLAIM = ['payment_method' => 'bank_transfer', 'transaction_id' => 'receipt-123'];

    public function test_only_admin_verification_activates_a_subscription_and_starts_its_custom_term(): void
    {
        [$tenant, $owner] = $this->venue(['status' => 'pending']);
        $admin = $this->admin();
        Sanctum::actingAs($admin);
        $terms = ['subscription_price' => 200, 'subscription_billing_period' => 'custom', 'commission_type' => 'none'];
        $url = "/api/v1/admin/tenants/{$tenant->id}/approve";
        $this->postJson($url, $terms)->assertUnprocessable()->assertJsonValidationErrors('subscription_period_days');
        $this->postJson($url, $terms + ['subscription_period_days' => 45])->assertOk()
            ->assertJsonPath('data.status', 'awaiting_payment');

        Sanctum::actingAs($owner);
        $this->postJson(self::PAY, ['payment_method' => 'bank_transfer'])->assertUnprocessable();
        $id = $this->postJson(self::PAY, self::CLAIM + ['status' => 'completed', 'amount' => 1])
            ->assertAccepted()->assertJsonPath('data.payment.status', 'pending')
            ->assertJsonPath('data.payment.amount', 200)->assertJsonPath('data.payment.paid_at', null)
            ->assertJsonPath('data.payment.transaction_id', null)->json('data.payment.id');
        $this->postJson(self::PAY, self::CLAIM)->assertAccepted()->assertJsonPath('data.payment.id', $id);
        $this->postJson(self::PAY, ['transaction_id' => 'other'] + self::CLAIM)->assertConflict();
        $this->assertDatabaseCount('subscription_payments', 1);
        $this->assertSame('awaiting_payment', $tenant->fresh()->status);
        $this->assertSame('inactive', $owner->fresh()->status);
        $this->postJson(self::REVIEW."/$id/approve")->assertForbidden();
        $this->getJson(self::REVIEW)->assertForbidden();

        $this->travel(2)->days();
        Sanctum::actingAs($admin);
        $this->getJson(self::REVIEW)->assertOk()->assertJsonPath('data.0.submitted_reference', 'receipt-123');
        $this->postJson(self::REVIEW."/$id/approve")->assertOk()->assertJsonPath('data.status', 'completed')
            ->assertJsonPath('data.reviewed_by', $admin->id)->assertJsonPath('data.transaction_id', 'receipt-123');
        $this->postJson(self::REVIEW."/$id/approve")->assertConflict();
        $this->postJson($url, $terms + ['subscription_period_days' => 45])->assertConflict();
        $this->assertSame('active', $tenant->refresh()->status);
        $this->assertSame('active', $owner->fresh()->status);
        $this->assertTrue($tenant->subscription_expires_at->equalTo($tenant->subscription_starts_at->copy()
            ->setTimezone('Africa/Cairo')->addDays(45)));
        $this->assertSame(now()->toDateString(), $tenant->subscription_starts_at->toDateString());
        Sanctum::actingAs($owner->fresh());
        $this->postJson(self::PAY, self::CLAIM)->assertConflict();
    }

    public function test_rejection_leaves_venue_inactive_and_allows_resubmission(): void
    {
        [$tenant, $owner] = $this->venue();
        Sanctum::actingAs($owner);
        $id = $this->postJson(self::PAY, self::CLAIM)->assertAccepted()->json('data.payment.id');
        Sanctum::actingAs($this->admin());
        $this->postJson(self::REVIEW."/$id/reject")->assertUnprocessable();
        $this->postJson(self::REVIEW."/$id/reject", ['rejection_reason' => 'Transfer not found'])
            ->assertOk()->assertJsonPath('data.status', 'failed');
        $this->postJson(self::REVIEW."/$id/approve")->assertConflict();
        $this->assertSame('awaiting_payment', $tenant->fresh()->status);
        Sanctum::actingAs($owner);
        $this->getJson('/api/v1/partner/subscription')->assertOk()->assertJsonPath('data.latest_payment.notes', 'Transfer not found');
        $this->postJson(self::PAY, ['transaction_id' => 'new'] + self::CLAIM)->assertAccepted();
    }

    public function test_stale_payment_cannot_activate_a_different_plan(): void
    {
        [$tenant, $owner] = $this->venue();
        Sanctum::actingAs($owner);
        $id = $this->postJson(self::PAY, self::CLAIM)->assertAccepted()->json('data.payment.id');
        $tenant->update(['subscription_billing_period' => 'yearly']);
        Sanctum::actingAs($this->admin());
        $this->postJson(self::REVIEW."/$id/approve")->assertConflict();
        $this->assertSame('awaiting_payment', $tenant->fresh()->status);
        $this->assertSame('pending', SubscriptionPayment::findOrFail($id)->status);
    }

    public function test_free_approval_still_activates_the_owner_without_a_payment(): void
    {
        [$tenant, $owner] = $this->venue(['status' => 'pending']);
        Sanctum::actingAs($this->admin());
        $this->postJson("/api/v1/admin/tenants/{$tenant->id}/approve", [
            'subscription_price' => 0, 'commission_type' => 'percentage', 'commission_rate' => 10,
        ])->assertOk()->assertJsonPath('data.status', 'active');
        $this->assertSame('active', $owner->fresh()->status);
        $this->assertDatabaseCount('subscription_payments', 0);
    }

    public function test_unapproved_free_and_unconfigured_custom_plans_cannot_be_paid(): void
    {
        [$tenant, $owner] = $this->venue();
        Sanctum::actingAs($owner);
        foreach (['pending', 'rejected'] as $status) {
            $tenant->update(['status' => $status]);
            $this->postJson(self::PAY, self::CLAIM)->assertConflict();
        }
        $tenant->update(['status' => 'awaiting_payment', 'subscription_billing_period' => 'custom']);
        $this->postJson(self::PAY, self::CLAIM)->assertConflict();
        $tenant->update(['status' => 'active', 'subscription_price' => 0, 'subscription_billing_period' => 'monthly']);
        $this->postJson(self::PAY, self::CLAIM)->assertConflict();
        $this->assertDatabaseCount('subscription_payments', 0);
    }

    public function test_a_verified_transaction_cannot_activate_a_second_venue(): void
    {
        $admin = $this->admin();
        foreach ([200, 409] as $status) {
            [$tenant, $owner] = $this->venue();
            Sanctum::actingAs($owner);
            $id = $this->postJson(self::PAY, self::CLAIM)->assertAccepted()->json('data.payment.id');
            Sanctum::actingAs($admin);
            $this->postJson(self::REVIEW."/$id/approve")->assertStatus($status);
        }
        $this->assertSame('awaiting_payment', $tenant->fresh()->status);
        $this->assertSame('pending', SubscriptionPayment::findOrFail($id)->status);
    }

    public function test_expired_venue_staff_receive_no_token_and_owner_gets_only_a_temporary_checkout_session(): void
    {
        [$tenant, $owner] = $this->venue(['status' => 'active', 'subscription_expires_at' => now()->subDay()]);
        $staff = User::factory()->for($tenant)->create()->assignRole('tenant_staff');
        $this->postJson('/api/v1/auth/login', ['login' => $staff->email, 'password' => 'password'])
            ->assertForbidden()->assertJsonPath('status', 'suspended')->assertJsonMissingPath('data.token');
        $this->assertSame(0, $staff->tokens()->count());
        $login = $this->postJson('/api/v1/auth/login', ['login' => $owner->email, 'password' => 'password'])
            ->assertOk()->assertJsonPath('data.redirect_url', '/partner/subscription/checkout');
        $this->assertTrue(Carbon::parse($login->json('data.token_expires_at'))->between(now(), now()->addMinutes(31)));
        $this->withToken($login->json('data.token'));
        $this->getJson('/api/v1/profile')->assertForbidden();
        $this->getJson('/api/v1/partner/bookings')->assertForbidden();
        $this->getJson('/api/v1/partner/subscription')->assertOk();
        $id = $this->postJson(self::PAY, self::CLAIM)->assertAccepted()->json('data.payment.id');
        Sanctum::actingAs($this->admin());
        $this->postJson(self::REVIEW."/$id/approve")->assertOk();
        $this->assertSame(0, $owner->tokens()->count());
    }

    private function venue(array $attributes = []): array
    {
        $tenant = Tenant::factory()->create($attributes + [
            'status' => 'awaiting_payment',
            'timezone' => 'Africa/Cairo',
            'phone' => '01000000123',
            'subscription_expires_at' => null,
        ]);
        $owner = User::factory()->for($tenant)->create(['status' => 'inactive'])->assignRole('tenant_owner');
        $tenant->update(['owner_id' => $owner->id]);

        return [$tenant, $owner];
    }

    private function admin(): User
    {
        return User::factory()->create()->assignRole(Role::findOrCreate('super_admin', 'web'));
    }
}
