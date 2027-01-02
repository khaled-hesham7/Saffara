<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\Support\HasPayoutAccount;
use Tests\Support\VerifiesAccountContact;
use Tests\TestCase;

class DelegatedFinanceTest extends TestCase
{
    use HasPayoutAccount, RefreshDatabase, VerifiesAccountContact;

    private const PARTNER = '/api/v1/partner';
    private const SHIFTS = self::PARTNER.'/shifts';
    private const EXPENSES = self::PARTNER.'/expenses';
    private const WALLET = self::PARTNER.'/wallet';
    private const PAYOUTS = self::WALLET.'/payouts';
    private const POLICY = self::PARTNER.'/payment-policy';

    private Tenant $venue;
    private User $owner;
    private User $delegate;

    protected function setUp(): void
    {
        parent::setUp();
        $this->venue = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000001']);
        $this->owner = User::factory()->for($this->venue)->create()->assignRole('tenant_owner');
        $this->venue->update(['owner_id' => $this->owner->id]);
    }

    /** Exercise the same creation, replacement and revocation path an owner uses. */
    private function delegate(array $permissions): void
    {
        Sanctum::actingAs($this->owner);
        $staff = self::PARTNER.'/staff';
        if (!isset($this->delegate)) {
            $this->fakeContactMail();
            $email = 'accounts@gmail.com';
            $phone = '01012345678';
            $id = $this->postJson($staff, [
                'name' => 'Accountant', 'phone' => $phone, 'email' => $email,
                'verification_token' => $this->contactProof($email, $phone, 'tenant_staff', $this->venue->id),
                'password' => 'Accountant-123!', 'permissions' => $permissions,
            ])->assertCreated()->json('data.id');
            $this->delegate = User::findOrFail($id);
        } else {
            $this->patchJson($staff.'/'.$this->delegate->id, ['permissions' => $permissions])->assertOk();
        }
        Sanctum::actingAs($this->delegate->fresh());
    }

    public function test_new_staff_have_no_financial_access_until_the_owner_grants_it(): void
    {
        $this->delegate([]);
        foreach ([self::SHIFTS, self::EXPENSES, self::WALLET, self::PAYOUTS, self::POLICY, self::PARTNER.'/finance/summary'] as $url) {
            $this->getJson($url)->assertForbidden();
        }
        $this->postJson(self::SHIFTS)->assertForbidden();
        $this->delegate(['reports.financial_view']);
        $this->getJson(self::PARTNER.'/finance/summary')->assertOk();
        $this->getJson(self::EXPENSES)->assertForbidden();
        $this->getJson(self::WALLET)->assertForbidden();
        $this->delegate([]);
        $this->getJson(self::PARTNER.'/finance/summary')->assertForbidden();
    }

    public function test_shift_management_team_visibility_and_confirmation_are_independent(): void
    {
        $cashier = User::factory()->for($this->venue)->create()->assignRole('tenant_staff');
        $this->delegate(['shifts.manage']);
        $own = $this->postJson(self::SHIFTS)->assertCreated()->json('data.id');
        $id = $this->postJson(self::SHIFTS, ['staff_id' => $cashier->id])->assertCreated()
            ->assertJsonPath('data.opened_by_user_id', $this->delegate->id)->json('data.id');
        $url = self::SHIFTS.'/'.$id;
        $this->getJson($url)->assertForbidden();
        $this->delegate(['shifts.view_all']);
        $this->getJson(self::SHIFTS)->assertJsonCount(2, 'data');
        $this->getJson($url)->assertOk()->assertJsonPath('data.staff_id', $cashier->id);
        $this->postJson("$url/close", ['declared_cash' => 0])->assertForbidden();
        $this->delegate(['shifts.self']);
        $this->getJson(self::SHIFTS)->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $own);
        $this->getJson($url)->assertNotFound();
        $this->postJson("$url/close", ['declared_cash' => 0])->assertNotFound();
        $this->delegate(['shifts.manage']);
        $this->postJson("$url/close", ['declared_cash' => 0])->assertOk()
            ->assertJsonPath('data.closed_by_user_id', $this->delegate->id);
        $this->postJson("$url/confirm", ['received_cash' => 0])->assertForbidden();
        $this->delegate(['shifts.confirm']);
        $this->getJson($url)->assertForbidden();
        $this->postJson("$url/confirm", ['received_cash' => 0])->assertOk()
            ->assertJsonPath('data.confirmed_by_user_id', $this->delegate->id);
    }

    public function test_delegated_confirmation_cannot_approve_own_owner_or_foreign_shifts(): void
    {
        $this->delegate(['shifts.self', 'shifts.view_all', 'shifts.manage', 'shifts.confirm']);
        $self = $this->postJson(self::SHIFTS)->assertCreated()->json('data.id');
        $this->postJson(self::SHIFTS."/$self/close", ['declared_cash' => 0])->assertOk();
        $this->postJson(self::SHIFTS)->assertCreated();
        $this->postJson(self::SHIFTS."/$self/confirm", ['received_cash' => 0])->assertForbidden();
        Sanctum::actingAs($this->owner);
        $owned = $this->postJson(self::SHIFTS)->assertCreated()->json('data.id');
        $this->postJson(self::SHIFTS."/$owned/close", ['declared_cash' => 0])->assertOk();
        $other = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000002']);
        $foreign = User::factory()->for($other)->create()->assignRole('tenant_staff')->givePermissionTo('shifts.self');
        Sanctum::actingAs($foreign);
        $id = $this->postJson(self::SHIFTS)->assertCreated()->json('data.id');
        Sanctum::actingAs($this->delegate->fresh());
        $this->getJson(self::SHIFTS)->assertJsonCount(3, 'data');
        $this->getJson(self::SHIFTS."/$id")->assertNotFound();
        $this->postJson(self::SHIFTS, ['staff_id' => $foreign->id])->assertNotFound();
        $this->postJson(self::SHIFTS."/$id/close", ['declared_cash' => 0])->assertNotFound();
        $this->postJson(self::SHIFTS."/$id/confirm", ['received_cash' => 0])->assertNotFound();
        $this->postJson(self::SHIFTS."/$owned/confirm", ['received_cash' => 0])->assertForbidden();
        Sanctum::actingAs($this->owner);
        $this->postJson(self::SHIFTS."/$owned/confirm", ['received_cash' => 0])->assertOk();
        $this->postJson(self::SHIFTS."/$self/confirm", ['received_cash' => 0])->assertOk();
    }

    public function test_expense_permissions_are_separate_and_audit_the_delegate(): void
    {
        $other = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000002']);
        $pitch = Pitch::factory()->for($other)->create();
        $cost = ['amount' => 20, 'category' => 'water'];
        $this->delegate(['expenses.create', 'shifts.self']);
        $this->postJson(self::SHIFTS)->assertCreated();
        $this->postJson(self::EXPENSES, $cost + ['pitch_id' => $pitch->id])->assertUnprocessable();
        $id = $this->postJson(self::EXPENSES, $cost + ['tenant_id' => $other->id])->assertCreated()
            ->assertJsonPath('data.created_by_user_id', $this->delegate->id)->json('data.id');
        $url = self::EXPENSES.'/'.$id;
        $this->getJson($url)->assertForbidden();
        $this->delegate(['expenses.view']);
        $this->getJson(self::EXPENSES)->assertJsonCount(1, 'data');
        $this->getJson($url)->assertOk();
        $this->postJson(self::EXPENSES, $cost)->assertForbidden();
        $this->patchJson($url, ['notes' => 'Edit'])->assertForbidden();
        $this->delegate(['expenses.update']);
        $this->patchJson($url, ['notes' => 'Revised'])->assertOk()->assertJsonPath('data.notes', 'Revised');
        $this->deleteJson($url, ['reason' => 'Duplicate'])->assertForbidden();
        $this->delegate(['expenses.void']);
        $this->putJson($url, ['category' => 'rent'])->assertForbidden();
        $this->deleteJson($url, ['reason' => 'Duplicate'])->assertOk()
            ->assertJsonPath('data.voided_by_user_id', $this->delegate->id);
    }

    public function test_wallet_view_and_payout_requests_are_distinct_and_never_grant_admin_rights(): void
    {
        $pitch = Pitch::factory()->for($this->venue)->create();
        // This scenario settles 250 less a 10% commission, independent of the time of day.
        $slot = PitchSlot::factory()->for($pitch)->create(['date' => now()->subDays(3)->toDateString(), 'online_price' => 250]);
        $booking = Booking::factory()->for($this->venue)->for($pitch)->for($slot, 'slot')->create(['currency' => 'EGP']);
        Payment::factory()->for($this->venue)->for($booking)->create(['payment_method' => 'instapay']);
        $admin = User::factory()->create()->assignRole(Role::findOrCreate('super_admin', 'web'));
        $request = ['amount' => 25, 'idempotency_key' => 'pay-1', 'payout_account_id' => $this->approvedAccountId($this->venue, $admin)];
        $this->delegate(['wallet.view']);
        $this->getJson(self::WALLET)->assertOk()->assertJsonPath('data.available_balance', '225.00');
        $this->getJson(self::PAYOUTS)->assertJsonCount(0, 'data');
        $this->postJson(self::PAYOUTS, $request)->assertForbidden();
        $this->getJson(self::POLICY)->assertForbidden();
        $this->delegate(['wallet.request_payout', 'shifts.self']);
        $this->postJson(self::SHIFTS)->assertCreated();
        $this->getJson(self::WALLET)->assertForbidden();
        $this->getJson(self::PAYOUTS)->assertForbidden();
        $id = $this->postJson(self::PAYOUTS, $request + ['requested_by' => $this->owner->id])->assertCreated()
            ->assertJsonPath('data.requested_by', $this->delegate->id)->json('data.id');
        $this->postJson(self::PAYOUTS, $request)->assertOk()->assertJsonPath('data.id', $id)
            ->assertJsonPath('replayed', true);
        $event = \App\Models\PartnerActivity::where('action', 'wallet.store')->sole();
        $this->assertSame($id, $event->targets['payout_id']);
        $this->postJson("/api/v1/admin/payouts/$id/confirm", ['transaction_id' => 'TX-1'])->assertForbidden();
        $this->postJson("/api/v1/admin/payouts/$id/reject", ['rejection_reason' => 'Denied'])->assertForbidden();
        $this->delegate([]);
        $this->postJson(self::PAYOUTS, $request)->assertForbidden();
        Sanctum::actingAs($this->owner);
        $this->postJson(self::PAYOUTS, $request)->assertConflict();
        $this->getJson(self::WALLET)->assertJsonPath('data.reserved_for_payouts', '25.00');
        $this->getJson(self::PAYOUTS)->assertJsonCount(1, 'data')->assertJsonPath('data.0.requested_by', $this->delegate->id);
    }

    public function test_policy_changes_require_a_separate_grant_and_owner_role_alone_is_not_ownership(): void
    {
        $this->delegate(['payment_policy.view']);
        $this->getJson(self::POLICY)->assertOk();
        $this->putJson(self::POLICY, ['mode' => 'full'])->assertForbidden();
        $this->delegate(['payment_policy.update', 'shifts.self']);
        $this->postJson(self::SHIFTS)->assertCreated();
        $this->getJson(self::POLICY)->assertForbidden();
        $this->putJson(self::POLICY, ['mode' => 'full'])->assertOk()->assertJsonPath('data.mode', 'full');
        $this->getJson(self::WALLET)->assertForbidden();
        $this->assertDatabaseHas('tenants', ['id' => $this->venue->id, 'online_payment_mode' => 'full']);
        Sanctum::actingAs(User::factory()->for($this->venue)->create()->assignRole('tenant_owner'));
        $this->getJson(self::WALLET)->assertForbidden();
        $this->getJson(self::POLICY)->assertForbidden();
        $this->postJson(self::PAYOUTS, ['amount' => 1, 'idempotency_key' => 'invalid'])->assertForbidden();
    }
}
