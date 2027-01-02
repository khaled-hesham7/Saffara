<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\PartnerActivity;
use App\Models\Payment;
use App\Models\Payout;
use App\Models\PayoutAccount;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class PayoutAccountTest extends TestCase
{
    use RefreshDatabase;

    private const ACCOUNTS = '/api/v1/partner/wallet/payout-accounts';
    private const WITHDRAW = '/api/v1/partner/wallet/payouts';
    private const REVIEW = '/api/v1/admin/payout-accounts';
    private const TRANSFERS = '/api/v1/admin/payouts';
    private const MOBILE = ['method' => 'vodafone_cash', 'beneficiary_name' => 'محمد سالم', 'phone' => '01012345678'];
    private const IPA = ['method' => 'instapay', 'beneficiary_name' => 'محمد سالم', 'instapay_address' => 'mohamed@instapay'];
    private const BANK = ['method' => 'bank_transfer', 'beneficiary_name' => 'محمد سالم', 'bank_name' => 'Test Bank'];
    private const REQUEST = ['amount' => '120.50', 'idempotency_key' => 'club-transfer-001'];

    private Tenant $club;
    private User $owner;
    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->club = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000941', 'currency' => 'EGP']);
        $this->owner = User::factory()->for($this->club)->create()->assignRole('tenant_owner');
        $this->club->update(['owner_id' => $this->owner->id]);
        $this->admin = User::factory()->create()->assignRole(Role::findOrCreate('super_admin', 'web'));
        $pitch = Pitch::factory()->for($this->club)->create();
        $slot = PitchSlot::factory()->for($pitch)->create(['date' => now()->subDays(3)->toDateString()]);
        $booking = Booking::factory()->for($this->club)->for($pitch)->for($slot, 'slot')->create(['currency' => 'EGP']);
        Payment::factory()->for($this->club)->for($booking)->create(['payment_method' => 'instapay', 'amount' => 500]);
        Sanctum::actingAs($this->owner);
    }

    public function test_transfer_requires_approval_and_keeps_its_encrypted_destination_on_edit_and_archive(): void
    {
        $id = $this->postJson(self::ACCOUNTS, self::MOBILE)->assertCreated()
            ->assertJsonPath('data.status', 'pending')->assertJsonPath('data.destination_hint', '****5678')
            ->assertJsonMissingPath('data.details')->json('data.id');
        $request = self::REQUEST + ['payout_account_id' => $id];
        $this->postJson(self::WITHDRAW, self::REQUEST)->assertUnprocessable()->assertJsonValidationErrors('payout_account_id');
        $this->postJson(self::WITHDRAW, $request)->assertConflict();
        $this->postJson(self::REVIEW."/$id/approve")->assertForbidden();
        $this->getJson(self::ACCOUNTS."/$id")->assertOk()->assertJsonPath('data.details.phone', self::MOBILE['phone']);
        $this->assertStringNotContainsString(self::MOBILE['phone'], DB::table('payout_accounts')->value('details'));

        Sanctum::actingAs($this->admin);
        $this->getJson(self::REVIEW)->assertOk()->assertJsonCount(1, 'data')->assertJsonMissingPath('data.0.details');
        $this->getJson(self::REVIEW."/$id")->assertOk()->assertJsonPath('data.details.phone', self::MOBILE['phone']);
        $this->postJson(self::REVIEW."/$id/approve")->assertOk()->assertJsonPath('data.reviewed_by', $this->admin->id);
        $this->postJson(self::REVIEW."/$id/approve")->assertConflict();
        Sanctum::actingAs($this->owner);
        $this->postJson(self::WITHDRAW, $request + ['payout_account_snapshot' => self::IPA])->assertUnprocessable();
        $payout = $this->postJson(self::WITHDRAW, $request)->assertCreated()
            ->assertJsonPath('data.payout_account.destination_hint', '****5678')->assertJsonMissingPath('data.destination')
            ->json('data.id');
        $this->assertStringNotContainsString(self::MOBILE['phone'], DB::table('payouts')->value('payout_account_snapshot'));
        $new = $this->putJson(self::ACCOUNTS."/$id", self::IPA)->assertOk()
            ->assertJsonPath('data.status', 'pending')->assertJsonPath('data.replaces_id', $id)->json('data.id');
        $this->assertNotSame($id, $new);
        $this->assertSame($id, PartnerActivity::where('action', 'payout_account.update')->sole()->targets['previous_payout_account_id']);
        $this->getJson(self::ACCOUNTS)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $new);
        $this->postJson(self::WITHDRAW, ['idempotency_key' => 'another'] + $request)->assertConflict();
        $this->postJson(self::WITHDRAW, ['payout_account_id' => $new, 'idempotency_key' => 'another'] + self::REQUEST)->assertConflict();
        $this->postJson(self::WITHDRAW, $request)->assertOk()->assertJsonPath('replayed', true)->assertJsonPath('data.id', $payout);
        $this->assertSame(1, PartnerActivity::where('action', 'wallet.store')->count());
        $this->assertSame($id, PartnerActivity::where('action', 'wallet.store')->sole()->targets['payout_account_id']);
        $this->getJson(self::TRANSFERS."/$payout")->assertForbidden();

        Sanctum::actingAs($this->admin);
        $this->postJson(self::REVIEW."/$new/approve")->assertOk();
        Sanctum::actingAs($this->owner);
        $this->postJson(self::WITHDRAW, ['payout_account_id' => $new] + $request)->assertConflict();
        $this->deleteJson(self::ACCOUNTS."/$new")->assertOk();
        $this->getJson(self::ACCOUNTS)->assertOk()->assertJsonCount(0, 'data');
        $this->assertDatabaseCount('payouts', 1);
        $this->assertStringNotContainsString(self::MOBILE['phone'], PartnerActivity::all()->toJson());
        Sanctum::actingAs($this->admin);
        $this->getJson(self::TRANSFERS)->assertOk()->assertJsonMissingPath('data.0.destination');
        $this->getJson(self::TRANSFERS."/$payout")->assertOk()->assertJsonPath('data.destination.phone', self::MOBILE['phone'])
            ->assertJsonPath('data.payout_account_id', $id);
        $this->postJson(self::TRANSFERS."/$payout/confirm", ['transaction_id' => 'bank-wire-001'])
            ->assertOk()->assertJsonPath('data.status', 'paid');
    }

    public function test_rejected_or_replaced_details_cannot_be_used_or_approved_by_a_stale_reviewer(): void
    {
        $first = $this->postJson(self::ACCOUNTS, self::IPA)->assertCreated()->json('data.id');
        $second = $this->putJson(self::ACCOUNTS."/$first", self::BANK + ['account_number' => '000012345'])
            ->assertOk()->json('data.id');
        $this->putJson(self::ACCOUNTS."/$first", self::MOBILE)->assertConflict();
        Sanctum::actingAs($this->admin);
        $this->postJson(self::REVIEW."/$first/approve")->assertConflict();
        $this->postJson(self::REVIEW."/$second/reject")->assertUnprocessable();
        $this->postJson(self::REVIEW."/$second/reject", ['rejection_reason' => 'Incorrect account'])->assertOk();
        $this->getJson(self::REVIEW.'?status=rejected')->assertOk()->assertJsonCount(1, 'data');
        $this->postJson(self::REVIEW."/$second/approve")->assertConflict();
        Sanctum::actingAs($this->owner);
        $this->getJson(self::ACCOUNTS."/$second")->assertOk()->assertJsonPath('data.rejection_reason', 'Incorrect account')
            ->assertJsonPath('data.details.account_number', '000012345');
        $this->postJson(self::WITHDRAW, self::REQUEST + ['payout_account_id' => $second])->assertConflict();
        $this->putJson(self::ACCOUNTS."/$second", self::MOBILE)->assertOk()
            ->assertJsonPath('data.status', 'pending')->assertJsonPath('data.reviewed_by', null);
        $this->assertDatabaseCount('payouts', 0);
    }

    public function test_staff_grants_are_independent_require_own_shift_and_reveal_only_the_approved_hint(): void
    {
        $staff = User::factory()->for($this->club)->create()->assignRole('tenant_staff')
            ->givePermissionTo(['wallet.manage_payout_accounts', 'shifts.self']);
        Sanctum::actingAs($staff);
        $this->postJson(self::ACCOUNTS, self::IPA)->assertConflict()->assertJsonPath('code', 'shift_required');
        $shift = $this->postJson('/api/v1/partner/shifts')->assertCreated()->json('data.id');
        $id = $this->postJson(self::ACCOUNTS, self::IPA)->assertCreated()->json('data.id');
        $this->assertSame($shift, PartnerActivity::where('action', 'payout_account.store')->sole()->shift_id);
        $request = self::REQUEST + ['payout_account_id' => $id];
        $this->postJson(self::WITHDRAW, $request)->assertForbidden();
        Sanctum::actingAs($this->admin);
        $this->postJson(self::REVIEW."/$id/approve")->assertOk();
        Sanctum::actingAs($this->owner);
        $this->postJson(self::ACCOUNTS, self::MOBILE)->assertCreated();
        $staff->syncPermissions(['wallet.request_payout']);
        Sanctum::actingAs($staff->fresh());
        $this->getJson(self::ACCOUNTS)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $id)
            ->assertJsonMissingPath('data.0.details')->assertJsonMissingPath('data.0.submitted_by');
        $this->getJson(self::ACCOUNTS."/$id")->assertForbidden();
        $this->putJson(self::ACCOUNTS."/$id", self::MOBILE)->assertForbidden();
        $this->deleteJson(self::ACCOUNTS."/$id")->assertForbidden();
        $this->postJson(self::WITHDRAW, $request)->assertCreated()->assertJsonMissingPath('data.destination');
        $staff->syncPermissions([]);
        Sanctum::actingAs($staff->fresh());
        $this->getJson(self::ACCOUNTS)->assertForbidden();
    }

    public function test_owners_cannot_cross_clubs_and_reviewers_cannot_approve_their_own_details(): void
    {
        $id = $this->postJson(self::ACCOUNTS, self::MOBILE)->assertCreated()->json('data.id');
        Sanctum::actingAs($this->owner->assignRole('super_admin'));
        $this->postJson(self::REVIEW."/$id/approve")->assertForbidden();
        Sanctum::actingAs($this->admin);
        $this->postJson(self::REVIEW."/$id/approve")->assertOk();
        $another = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000942']);
        $other = User::factory()->for($another)->create()->assignRole('tenant_owner');
        $another->update(['owner_id' => $other->id]);
        Sanctum::actingAs($other);
        $this->getJson(self::ACCOUNTS)->assertOk()->assertJsonCount(0, 'data');
        $this->getJson(self::ACCOUNTS."/$id")->assertNotFound();
        $this->deleteJson(self::ACCOUNTS."/$id")->assertNotFound();
        $this->putJson(self::ACCOUNTS."/$id", self::IPA)->assertNotFound();
        $this->postJson(self::WITHDRAW, self::REQUEST + ['payout_account_id' => $id])->assertNotFound();
        $this->assertNull(PayoutAccount::findOrFail($id)->archived_at);
        $this->assertDatabaseCount('payouts', 0);
    }

    public function test_destination_fields_are_method_specific_and_cannot_self_approve(): void
    {
        foreach ([
            self::BANK, self::BANK + ['iban' => 'GB00WEST12345698765432'],
            self::BANK + ['iban' => 'GB82WEST12345698765432', 'account_number' => '654321'],
            self::MOBILE + ['status' => 'approved'], self::MOBILE + ['account_number' => '12345678'],
            ['phone' => '123'] + self::MOBILE, ['instapay_address' => 'not-an-address'] + self::IPA,
        ] as $data) {
            $this->postJson(self::ACCOUNTS, $data)->assertUnprocessable();
        }
        $this->assertDatabaseCount('payout_accounts', 0);
        $id = $this->postJson(self::ACCOUNTS, self::BANK + ['iban' => 'gb82 west 1234 5698 7654 32'])
            ->assertCreated()->assertJsonPath('data.destination_hint', '****5432')->json('data.id');
        $this->getJson(self::ACCOUNTS."/$id")->assertJsonPath('data.details.iban', 'GB82WEST12345698765432');
    }

    public function test_historical_withdrawal_does_not_silently_pick_up_a_new_account(): void
    {
        $legacy = Payout::create(['tenant_id' => $this->club->id, 'requested_by' => $this->owner->id,
            'amount' => 25, 'status' => 'pending', 'currency' => 'EGP', 'idempotency_key' => 'before-accounts']);
        $this->postJson(self::ACCOUNTS, self::MOBILE)->assertCreated();
        Sanctum::actingAs($this->admin);
        $this->getJson(self::TRANSFERS."/{$legacy->id}")->assertOk()->assertJsonPath('data.destination', null)
            ->assertJsonPath('data.payout_account_id', null);
    }
}
