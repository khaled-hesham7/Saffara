<?php

namespace Tests\Feature;

use App\Models\SubscriptionPayment;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class SubscriptionDelegationTest extends TestCase
{
    use RefreshDatabase;

    private const LOGIN = '/api/v1/auth/login';
    private const BILLING = '/api/v1/partner/subscription';
    private const PAY = self::BILLING.'/pay';
    private const REVIEW = '/api/v1/admin/subscription-payments';
    private const CLAIM = ['payment_method' => 'bank_transfer', 'transaction_id' => 'delegated-123'];

    private Tenant $tenant;
    private User $owner;
    private User $payer;
    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Tenant::factory()->create([
            'status' => 'active', 'phone' => '01000000007', 'subscription_expires_at' => now()->subDay(),
        ]);
        $this->owner = User::factory()->for($this->tenant)->create()->assignRole('tenant_owner');
        $this->tenant->update(['owner_id' => $this->owner->id]);
        $this->payer = User::factory()->for($this->tenant)->create()->assignRole('tenant_staff')
            ->givePermissionTo(['subscription.pay', 'shifts.self']);
        $this->admin = User::factory()->create()->assignRole(Role::findOrCreate('super_admin', 'web'));
    }

    public function test_view_only_staff_get_a_limited_checkout_and_cannot_submit_or_use_it_for_ordinary_work(): void
    {
        $viewer = User::factory()->for($this->tenant)->create()->assignRole('tenant_staff')
            ->givePermissionTo(['subscription.view', 'bookings.view']);
        $token = $this->postJson(self::LOGIN, ['login' => $viewer->email, 'password' => 'password'])
            ->assertOk()->assertJsonPath('status', 'suspended')->assertJsonPath('data.subscription.can_pay', false)
            ->json('data.token');
        $this->assertSame(['subscription:checkout'], $viewer->tokens()->sole()->abilities);
        $this->withToken($token);
        $this->getJson(self::BILLING)->assertOk()->assertJsonPath('data.can_pay', false);
        $this->postJson(self::PAY, self::CLAIM)->assertForbidden();
        $this->getJson('/api/v1/profile')->assertForbidden();
        $this->tenant->update(['status' => 'active', 'subscription_expires_at' => now()->addMonth()]);
        $this->app['auth']->forgetGuards();
        $this->getJson('/api/v1/partner/bookings')->assertForbidden();
        $this->assertDatabaseCount('subscription_payments', 0);
    }

    public function test_staff_payment_is_attributed_and_approval_revokes_only_this_tenants_checkout_sessions(): void
    {
        $other = Tenant::factory()->create(['phone' => '01000000008']);
        $outsider = User::factory()->for($other)->create();
        $colleague = User::factory()->for($this->tenant)->create()->assignRole('tenant_staff');
        foreach ([$this->owner, $outsider, $colleague] as $user) {
            $user->createToken('subscription_checkout', ['subscription:checkout']);
        }
        $colleague->createToken('web_session_token');
        // A restricted renewal token must not grant normal team management, even to a manager.
        $this->payer->givePermissionTo(['shifts.manage', 'bookings.view']);
        $token = $this->postJson(self::LOGIN, ['login' => $this->payer->email, 'password' => 'password'])
            ->assertOk()->assertJsonPath('data.subscription.can_pay', true)->json('data.token');
        $this->withToken($token);
        $this->getJson(self::BILLING)->assertOk()->assertJsonPath('data.can_pay', true);
        $this->postJson(self::PAY, self::CLAIM)->assertConflict()->assertJsonPath('code', 'shift_required');
        $this->assertDatabaseCount('subscription_payments', 0);
        $this->postJson('/api/v1/partner/shifts', ['staff_id' => $colleague->id])->assertForbidden();
        $this->assertDatabaseCount('shifts', 0);
        $shift = $this->postJson('/api/v1/partner/shifts')->assertCreated()
            ->assertJsonPath('data.staff_id', $this->payer->id)->json('data.id');
        $this->getJson('/api/v1/partner/shifts')->assertForbidden();
        $this->getJson('/api/v1/partner/bookings')->assertForbidden();
        $id = $this->postJson(self::PAY, self::CLAIM + [
            'tenant_id' => $other->id, 'owner_id' => $outsider->id, 'submitted_by' => $this->owner->id,
        ])->assertAccepted()->json('data.payment.id');
        $this->postJson(self::PAY, self::CLAIM)->assertAccepted()->assertJsonPath('data.payment.id', $id)
            ->assertJsonPath('replayed', true);
        $event = \App\Models\PartnerActivity::where('action', 'subscription.pay')->sole();
        $this->assertSame($shift, $event->shift_id);
        $this->assertSame($id, $event->targets['subscription_payment_id']);
        $this->postJson("/api/v1/partner/shifts/$shift/close", ['declared_cash' => 0])->assertOk();
        $this->postJson(self::PAY, self::CLAIM)->assertConflict()->assertJsonPath('code', 'shift_required');
        Sanctum::actingAs($this->owner);
        $this->postJson(self::PAY, self::CLAIM)->assertConflict();
        $claim = SubscriptionPayment::sole();
        $this->assertSame($this->owner->id, $claim->payload['owner_id']);
        $this->assertSame($this->payer->id, $claim->payload['submitted_by']);
        $this->assertSame($this->tenant->id, $claim->tenant_id);

        Sanctum::actingAs($this->admin);
        $this->postJson(self::REVIEW."/$id/approve")->assertOk();
        $this->assertTrue($this->tenant->refresh()->isOperational());
        $this->assertSame($this->payer->id, $claim->refresh()->payload['submitted_by']);
        $this->assertSame(0, $this->owner->tokens()->count());
        $this->assertSame(0, $this->payer->tokens()->count());
        $this->assertSame('web_session_token', $colleague->tokens()->sole()->name);
        $this->assertSame('subscription_checkout', $outsider->tokens()->sole()->name);
    }

    public function test_inactive_or_stale_accounts_and_non_owner_role_holders_cannot_submit(): void
    {
        $formerOwner = User::factory()->for($this->tenant)->create()->assignRole('tenant_owner');
        $this->payer->update(['status' => 'inactive']);
        foreach ([$formerOwner, $this->payer] as $user) {
            $this->postJson(self::LOGIN, ['login' => $user->email, 'password' => 'password'])
                ->assertForbidden()->assertJsonMissingPath('data.token');
            Sanctum::actingAs($user);
            $this->getJson(self::BILLING)->assertForbidden();
            $this->postJson(self::PAY, self::CLAIM)->assertForbidden();
        }
        $this->payer->update(['status' => 'active']);
        Sanctum::actingAs($this->payer->load('permissions'));
        $this->payer->fresh()->revokePermissionTo('subscription.pay');
        $this->postJson(self::PAY, self::CLAIM)->assertForbidden();
        $this->assertDatabaseCount('subscription_payments', 0);
    }

    public function test_review_blocks_self_approval_and_rechecks_delegation_and_original_ownership(): void
    {
        Sanctum::actingAs($this->payer);
        $this->postJson('/api/v1/partner/shifts')->assertCreated();
        $id = $this->postJson(self::PAY, self::CLAIM)->assertAccepted()->json('data.payment.id');
        $url = self::REVIEW."/$id";
        Sanctum::actingAs($this->payer->assignRole('super_admin'));
        $this->postJson($url.'/approve')->assertForbidden();
        $this->payer->removeRole('super_admin')->revokePermissionTo('subscription.pay');
        Sanctum::actingAs($this->admin);
        $this->postJson($url.'/approve')->assertConflict();
        $this->payer->givePermissionTo('subscription.pay')->update(['status' => 'inactive']);
        $this->postJson($url.'/approve')->assertConflict();
        $this->payer->update(['status' => 'active', 'tenant_id' => null]);
        $this->postJson($url.'/approve')->assertConflict();
        $this->payer->update(['tenant_id' => $this->tenant->id]);
        $nextOwner = User::factory()->for($this->tenant)->create()->assignRole('tenant_owner');
        $this->tenant->update(['owner_id' => $nextOwner->id]);
        Sanctum::actingAs($this->owner->assignRole('super_admin'));
        $this->postJson($url.'/approve')->assertForbidden();
        Sanctum::actingAs($this->admin);
        $this->postJson($url.'/approve')->assertConflict();
        $this->assertSame('pending', SubscriptionPayment::sole()->status);
        $this->assertFalse($this->tenant->refresh()->isOperational());
        $this->postJson($url.'/reject', ['rejection_reason' => 'Ownership changed'])->assertOk();
    }

    public function test_legacy_claims_are_owner_only_even_if_the_original_submitter_now_has_delegated_rights(): void
    {
        Sanctum::actingAs($this->owner);
        $id = $this->postJson(self::PAY, self::CLAIM)->assertAccepted()->json('data.payment.id');
        $payment = SubscriptionPayment::findOrFail($id);
        $legacy = $payment->payload;
        unset($legacy['owner_id']);
        $payment->update(['payload' => $legacy]);
        $nextOwner = User::factory()->for($this->tenant)->create()->assignRole('tenant_owner');
        $this->tenant->update(['owner_id' => $nextOwner->id]);
        $this->owner->syncRoles('tenant_staff')->givePermissionTo('subscription.pay');
        Sanctum::actingAs($this->admin);
        $this->postJson(self::REVIEW."/$id/approve")->assertConflict();
        $this->tenant->update(['owner_id' => $this->owner->id]);
        $this->owner->syncRoles('tenant_owner');
        $this->postJson(self::REVIEW."/$id/approve")->assertOk();
    }
}
