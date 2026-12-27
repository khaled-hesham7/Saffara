<?php

namespace Tests\Feature;

use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AdminApplicationTest extends TestCase
{
    use RefreshDatabase;

    private const REASON = ['rejection_reason' => 'Incomplete registration'];
    private const TERMS = ['subscription_price' => 200, 'commission_type' => 'none'];

    private User $admin;
    private Tenant $tenant;
    private string $url;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = User::factory()->create()->assignRole(Role::findOrCreate('super_admin', 'web'));
        $this->tenant = Tenant::factory()->create([
            'status' => 'pending', 'phone' => '01000000123', 'subscription_expires_at' => null,
        ]);
        $owner = User::factory()->for($this->tenant)->create(['status' => 'inactive'])->assignRole('tenant_owner');
        $this->tenant->update(['owner_id' => $owner->id]);
        $this->url = "/api/v1/admin/tenants/{$this->tenant->id}";
    }

    public function test_disabled_admins_cannot_log_in_or_continue_using_an_existing_session(): void
    {
        $credentials = ['login' => $this->admin->email, 'password' => 'password'];
        $token = $this->postJson('/api/v1/auth/login', $credentials)->assertOk()
            ->assertJsonPath('data.redirect_url', '/admin/dashboard')->json('data.token');
        $this->withToken($token)->getJson($this->url)->assertOk();

        foreach (['inactive', 'banned'] as $status) {
            $this->admin->update(['status' => $status]);
            $this->postJson('/api/v1/auth/login', $credentials)->assertForbidden()->assertJsonMissingPath('data.token');
            foreach (['tenants', 'subscription-payments', 'booking-payments', 'payouts'] as $resource) {
                $this->getJson('/api/v1/admin/'.$resource)->assertForbidden();
            }
            $this->postJson($this->url.'/approve', self::TERMS)->assertForbidden();
            $this->postJson($this->url.'/reject', self::REASON)->assertForbidden();
            $this->assertSame('pending', $this->tenant->fresh()->status);
        }
    }

    public function test_checkout_only_token_is_not_an_admin_session(): void
    {
        $token = $this->admin->createToken('subscription_checkout', ['subscription:checkout']);
        $this->withToken($token->plainTextToken)->getJson($this->url)->assertForbidden();
    }

    public function test_rejection_is_only_allowed_once_and_only_while_pending(): void
    {
        Sanctum::actingAs($this->admin);
        $this->postJson($this->url.'/reject', self::REASON)->assertOk()->assertJsonPath('data.status', 'rejected');
        $this->postJson($this->url.'/reject', ['rejection_reason' => 'Stale decision'])->assertConflict();
        $this->assertSame(self::REASON['rejection_reason'], $this->tenant->refresh()->rejection_reason);

        foreach (['active', 'awaiting_payment', 'suspended'] as $status) {
            $this->tenant->update(['status' => $status, 'rejection_reason' => null]);
            $this->postJson($this->url.'/reject', self::REASON)->assertConflict();
            $this->assertSame($status, $this->tenant->refresh()->status);
            $this->assertNull($this->tenant->rejection_reason);
        }
    }

    public function test_pending_payment_prevents_either_application_decision(): void
    {
        Sanctum::actingAs($this->admin);
        $payment = $this->tenant->subscriptionPayments()->create([
            'amount' => 200, 'status' => 'pending', 'billing_period_start' => '2027-01-01', 'billing_period_end' => '2027-02-01',
        ]);
        $this->postJson($this->url.'/reject', self::REASON)->assertConflict();
        $this->postJson($this->url.'/approve', self::TERMS)->assertConflict();
        $this->assertSame('pending', $this->tenant->fresh()->status);
        $this->assertSame('pending', $payment->fresh()->status);
    }

    public function test_active_commission_types_require_an_explicit_rate_and_none_clears_it(): void
    {
        Sanctum::actingAs($this->admin);
        foreach (['percentage', 'fixed'] as $type) {
            $terms = ['commission_type' => $type] + self::TERMS;
            $this->postJson($this->url.'/approve', $terms)->assertUnprocessable()->assertJsonValidationErrors('commission_rate');
            $this->postJson($this->url.'/approve', $terms + ['commission_rate' => null])
                ->assertUnprocessable()->assertJsonValidationErrors('commission_rate');
        }
        $this->assertSame('pending', $this->tenant->fresh()->status);
        $this->postJson($this->url.'/approve', self::TERMS + ['commission_rate' => 15])->assertOk();
        $this->assertSame('0.000', $this->tenant->fresh()->commission_rate);
    }
}
