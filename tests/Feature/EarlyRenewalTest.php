<?php

namespace Tests\Feature;

use App\Models\SubscriptionPayment;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class EarlyRenewalTest extends TestCase
{
    use RefreshDatabase;

    private const BILLING = '/api/v1/partner/subscription';
    private const PAY = self::BILLING.'/pay';
    private const REVIEW = '/api/v1/admin/subscription-payments';
    private const CLAIM = ['payment_method' => 'bank_transfer', 'transaction_id' => 'early-123'];

    private Tenant $club;
    private User $owner;
    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(Carbon::parse('2027-01-20 08:45:10', 'UTC'));
        $this->club = Tenant::factory()->create([
            'status' => 'active', 'phone' => '01009876532', 'timezone' => 'Africa/Cairo',
            'subscription_price' => 500, 'subscription_billing_period' => 'monthly',
            'subscription_starts_at' => '2026-12-31 22:15:00', 'subscription_expires_at' => '2027-01-31 22:15:00',
        ]);
        $this->owner = User::factory()->for($this->club)->create()->assignRole('tenant_owner');
        $this->club->update(['owner_id' => $this->owner->id]);
        $this->admin = User::factory()->create()->assignRole(Role::findOrCreate('super_admin', 'web'));
        Sanctum::actingAs($this->owner);
    }

    public function test_early_payment_extends_from_exact_local_expiry_only_once_and_keeps_existing_access(): void
    {
        $this->owner->createToken('web_session_token');
        $this->getJson(self::BILLING)->assertOk()->assertJsonPath('data.payment_due', false)
            ->assertJsonPath('data.can_renew_early', true)->assertJsonPath('data.can_submit_payment', true)
            ->assertJsonPath('data.payment_kind', 'early_renewal')
            ->assertJsonPath('data.next_period_start_local', '2027-02-01T00:15:00+02:00')
            ->assertJsonPath('data.next_period_end_local', '2027-03-01T00:15:00+02:00');
        $id = $this->postJson(self::PAY, self::CLAIM + [
            'billing_period_start' => '2027-04-01', 'amount' => 1, 'payment_kind' => 'activation',
        ])->assertAccepted()->assertJsonPath('data.payment.amount', 500)
            ->assertJsonPath('data.payment.payment_kind', 'early_renewal')
            ->assertJsonPath('data.payment.billing_period_start_local', null)->json('data.payment.id');
        $this->postJson(self::PAY, self::CLAIM)->assertAccepted()->assertJsonPath('replayed', true)
            ->assertJsonPath('data.payment.id', $id);
        $this->postJson(self::PAY, ['transaction_id' => 'other'] + self::CLAIM)->assertConflict();
        $this->getJson(self::BILLING)->assertOk()->assertJsonPath('data.status', 'active')
            ->assertJsonPath('data.can_pay', true)->assertJsonPath('data.can_renew_early', false)
            ->assertJsonPath('data.can_submit_payment', false)
            ->assertJsonPath('data.tenant.subscription_expires_at_local', '2027-02-01T00:15:00+02:00');
        $this->getJson('/api/v1/partner/bookings')->assertOk();

        $this->travel(4)->days();
        Sanctum::actingAs($this->admin);
        $this->postJson(self::REVIEW."/$id/approve")->assertOk()
            ->assertJsonPath('data.billing_period_start', '2027-02-01')->assertJsonPath('data.billing_period_end', '2027-03-01')
            ->assertJsonPath('data.billing_period_start_local', '2027-02-01T00:15:00+02:00')
            ->assertJsonPath('data.billing_period_end_local', '2027-03-01T00:15:00+02:00');
        $this->postJson(self::REVIEW."/$id/approve")->assertConflict();
        $this->assertSame('2026-12-31 22:15:00', $this->club->refresh()->subscription_starts_at->toDateTimeString());
        $this->assertSame('2027-02-28 22:15:00', $this->club->subscription_expires_at->toDateTimeString());
        $this->assertSame('web_session_token', $this->owner->tokens()->sole()->name);
        Sanctum::actingAs($this->owner);
        $this->postJson(self::PAY, self::CLAIM)->assertConflict();
        $this->assertDatabaseCount('subscription_payments', 1);
        $this->getJson(self::BILLING)->assertOk()->assertJsonPath('data.can_renew_early', true)
            ->assertJsonPath('data.next_period_end_local', '2027-04-01T00:15:00+02:00');
    }

    public function test_delayed_review_after_expiry_begins_on_approval_instead_of_charging_for_downtime(): void
    {
        $id = $this->postJson(self::PAY, self::CLAIM)->assertAccepted()->json('data.payment.id');
        $this->travelTo(Carbon::parse('2027-02-03 12:17:06', 'UTC'));
        $this->getJson(self::BILLING)->assertOk()->assertJsonPath('data.status', 'suspended')
            ->assertJsonPath('data.payment_due', true)->assertJsonPath('data.payment_kind', 'renewal')
            ->assertJsonPath('data.can_submit_payment', false)->assertJsonPath('data.can_renew_early', false);
        $this->club->update(['status' => 'suspended']);
        Sanctum::actingAs($this->admin);
        $this->postJson(self::REVIEW."/$id/approve")->assertOk()
            ->assertJsonPath('data.billing_period_start_local', '2027-02-03T14:17:06+02:00')
            ->assertJsonPath('data.billing_period_end_local', '2027-03-03T14:17:06+02:00');
        $this->assertTrue($this->club->refresh()->isOperational());
        $this->assertTrue($this->club->subscription_starts_at->equalTo(now()));
        $this->assertTrue($this->club->subscription_expires_at->equalTo(now()->addMonth()));
    }

    public function test_view_only_or_off_shift_staff_cannot_renew_and_rejection_does_not_shorten_the_club_term(): void
    {
        $staff = User::factory()->for($this->club)->create()->assignRole('tenant_staff')
            ->givePermissionTo(['shifts.self', 'subscription.view']);
        Sanctum::actingAs($staff);
        $this->getJson(self::BILLING)->assertOk()->assertJsonPath('data.can_pay', false)
            ->assertJsonPath('data.can_renew_early', false)->assertJsonPath('data.payment_kind', 'early_renewal');
        $this->postJson(self::PAY, self::CLAIM)->assertForbidden();
        $staff->givePermissionTo('subscription.pay');
        $this->getJson(self::BILLING)->assertOk()->assertJsonPath('data.can_pay', true)
            ->assertJsonPath('data.shift_required', true)->assertJsonPath('data.can_submit_payment', false);
        $this->postJson(self::PAY, self::CLAIM)->assertConflict()->assertJsonPath('code', 'shift_required');
        $this->postJson('/api/v1/partner/shifts')->assertCreated();
        $this->getJson(self::BILLING)->assertOk()->assertJsonPath('data.shift_required', false)
            ->assertJsonPath('data.can_renew_early', true)->assertJsonPath('data.can_submit_payment', true);
        $id = $this->postJson(self::PAY, self::CLAIM)->assertAccepted()->json('data.payment.id');
        $staff->revokePermissionTo('subscription.pay');
        Sanctum::actingAs($this->admin);
        $this->postJson(self::REVIEW."/$id/approve")->assertConflict();
        $this->postJson(self::REVIEW."/$id/reject", ['rejection_reason' => 'Unable to verify'])
            ->assertOk()->assertJsonPath('data.status', 'failed');
        $this->assertSame('active', $this->club->refresh()->status);
        $this->assertSame('2027-01-31 22:15:00', $this->club->subscription_expires_at->toDateTimeString());
        Sanctum::actingAs($this->owner);
        $this->getJson(self::BILLING)->assertOk()->assertJsonPath('data.can_renew_early', true)
            ->assertJsonPath('data.latest_payment.notes', 'Unable to verify');
        $this->postJson(self::PAY, ['transaction_id' => 'replacement'] + self::CLAIM)->assertAccepted();
    }

    public function test_no_renewal_for_an_undated_or_free_active_club_or_from_a_stale_checkout_token(): void
    {
        $this->club->update(['subscription_expires_at' => null]);
        $this->getJson(self::BILLING)->assertOk()->assertJsonPath('data.payment_due', false)
            ->assertJsonPath('data.can_submit_payment', false)->assertJsonPath('data.next_period_end_local', null);
        $this->postJson(self::PAY, self::CLAIM)->assertConflict();
        $this->club->update(['subscription_expires_at' => now()->addDay(), 'subscription_price' => 0]);
        $this->postJson(self::PAY, self::CLAIM)->assertConflict();
        $this->club->update(['subscription_price' => 500]);
        $this->app['auth']->forgetGuards();
        $this->withToken($this->owner->createToken('subscription_checkout', ['subscription:checkout'])->plainTextToken)
            ->postJson(self::PAY, self::CLAIM)->assertForbidden();
        $this->assertDatabaseCount('subscription_payments', 0);
    }

    public static function terms(): array
    {
        return [
            'month end' => ['monthly', null, '2027-01-31 11:00', '2027-02-28T11:00:00+02:00'],
            'leap year' => ['yearly', null, '2028-02-29 11:00', '2029-02-28T11:00:00+02:00'],
            'local calendar across DST' => ['custom', 2, '2027-04-29 11:00', '2027-05-01T11:00:00+03:00'],
            'prepaid past 2038' => ['custom', 3650, '2032-01-31 11:00', '2042-01-28T11:00:00+02:00'],
        ];
    }

    #[DataProvider('terms')]
    public function test_terms_are_added_in_venue_local_time(string $type, ?int $days, string $expiry, string $expected): void
    {
        $this->club->update([
            'subscription_expires_at' => Carbon::parse($expiry, 'Africa/Cairo')->utc(),
            'subscription_billing_period' => $type, 'subscription_period_days' => $days,
        ]);
        $this->getJson(self::BILLING)->assertOk()->assertJsonPath('data.next_period_end_local', $expected);
        $id = $this->postJson(self::PAY, self::CLAIM)->assertAccepted()->json('data.payment.id');
        Sanctum::actingAs($this->admin);
        $this->postJson(self::REVIEW."/$id/approve")->assertOk()->assertJsonPath('data.billing_period_end_local', $expected);
        $this->assertTrue($this->club->refresh()->subscription_expires_at->equalTo(Carbon::parse($expected)));
        $this->assertSame('completed', SubscriptionPayment::sole()->status);
    }
}
