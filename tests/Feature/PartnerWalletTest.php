<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use App\Services\OnlinePaymentPolicy;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\Support\HasPayoutAccount;
use Tests\TestCase;

class PartnerWalletTest extends TestCase
{
    use HasPayoutAccount, RefreshDatabase;

    private const WALLET = '/api/v1/partner/wallet';
    private const PAYOUTS = self::WALLET.'/payouts';
    private const ADMIN = '/api/v1/admin/payouts';
    private const POLICY = '/api/v1/partner/payment-policy';

    private Tenant $venue;
    private User $owner;
    private User $admin;
    private int $account;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(21, 30));
        $this->venue = Tenant::factory()->create([
            'phone' => '01000000123', 'status' => 'active',
            'currency' => 'KWD', 'timezone' => 'Asia/Kuwait', 'country_code' => 'KW',
            'commission_type' => 'percentage', 'commission_rate' => 10,
        ]);
        $this->owner = User::factory()->for($this->venue)->create()->assignRole('tenant_owner');
        $this->venue->update(['owner_id' => $this->owner->id]);
        $this->admin = User::factory()->create()->assignRole(Role::findOrCreate('super_admin', 'web'));
        $this->account = $this->approvedAccountId($this->venue, $this->admin);
        Sanctum::actingAs($this->owner);
    }

    public function test_policy_quotes_are_capped_rounded_and_cover_the_fee(): void
    {
        $policy = app(OnlinePaymentPolicy::class);
        $this->getJson(self::POLICY)->assertOk()->assertJsonPath('data.value', '50.000');
        $this->putJson(self::POLICY, ['mode' => 'percentage', 'value' => 101])->assertUnprocessable();
        $this->putJson(self::POLICY, ['mode' => 'fixed', 'value' => '1.0001'])->assertUnprocessable();
        $this->putJson(self::POLICY, ['mode' => 'fixed', 'value' => 0])->assertUnprocessable();
        $this->putJson(self::POLICY, ['mode' => 'percentage', 'value' => 30])->assertOk();
        $quote = $policy->quote($this->venue->refresh(), '12.345');
        $this->assertSame('3.704', $quote['deposit_amount']);
        $this->assertSame('8.641', $quote['remaining_amount']);
        $this->assertSame('1.235', $quote['commission_amount']);
        $this->putJson(self::POLICY, ['mode' => 'fixed', 'value' => '0.5'])->assertOk();
        $this->assertSame('1.235', $policy->quote($this->venue->refresh(), '12.345')['deposit_amount']);
        $this->assertSame('0.100', $policy->quote($this->venue, '0.1')['deposit_amount']);
        $this->putJson(self::POLICY, ['mode' => 'full'])->assertOk()->assertJsonPath('data.value', null);
        $this->assertSame('0.000', $policy->quote($this->venue->refresh(), '12.345')['remaining_amount']);
    }

    public function test_owner_cannot_save_a_deposit_below_the_commission_across_active_hours(): void
    {
        $pitch = Pitch::factory()->for($this->venue)->create(['status' => 'active']);
        foreach ([['2030-01-06', '100.000'], ['2030-01-07', '525.555'], ['2030-01-01', '900.000']] as [$date, $price]) {
            PitchSlot::factory()->for($pitch)->create(['date' => $date, 'online_price' => $price]);
        }
        PitchSlot::factory()->for($pitch)->create([
            'date' => '2030-01-08', 'online_price' => 1500, 'is_recurring' => true, 'status' => 'booked',
        ]);
        PitchSlot::factory()->for($pitch)->create([
            'date' => '2030-01-09', 'online_price' => 1200, 'status' => 'blocked_online',
        ]);
        $this->getJson(self::POLICY)->assertOk()
            ->assertJsonPath('data.minimum_fixed', '52.556')->assertJsonPath('data.minimum_percentage', '10.00');
        $this->putJson(self::POLICY, ['mode' => 'fixed', 'value' => '52.555'])
            ->assertUnprocessable()->assertJsonValidationErrors('value');
        $this->putJson(self::POLICY, ['mode' => 'fixed', 'value' => '52.556'])->assertOk();
        $this->putJson(self::POLICY, ['mode' => 'percentage', 'value' => '9.99'])
            ->assertUnprocessable()->assertJsonValidationErrors('value');
        $this->assertSame('52.556', $this->venue->refresh()->online_payment_value);
        $this->putJson(self::POLICY, ['mode' => 'percentage', 'value' => 10])->assertOk();
        $this->putJson(self::POLICY, ['mode' => 'full'])->assertOk();
    }

    public function test_fixed_platform_fee_requires_a_percentage_that_covers_the_cheapest_hour(): void
    {
        $this->venue->update(['commission_type' => 'fixed', 'commission_rate' => '10.000']);
        $pitch = Pitch::factory()->for($this->venue)->create(['status' => 'active']);
        PitchSlot::factory()->for($pitch)->create(['date' => '2030-01-06', 'online_price' => 30]);
        PitchSlot::factory()->for($pitch)->create(['date' => '2030-01-07', 'online_price' => 60]);
        $this->getJson(self::POLICY)->assertOk()
            ->assertJsonPath('data.minimum_fixed', '10.000')->assertJsonPath('data.minimum_percentage', '33.34');
        $this->putJson(self::POLICY, ['mode' => 'percentage', 'value' => '33.33'])->assertUnprocessable();
        $this->putJson(self::POLICY, ['mode' => 'percentage', 'value' => '33.34'])->assertOk();
        $this->putJson(self::POLICY, ['mode' => 'fixed', 'value' => '9.999'])->assertUnprocessable();
    }

    public function test_only_platform_receipts_mature_at_the_overnight_match_end_and_fee_is_charged_once(): void
    {
        // Local time: 00:30 Jan 5. The operating day is Jan 4 and the match ends at 01:00.
        $booking = $this->booking('2030-01-04');
        $this->receipt($booking, '60.005');
        $this->receipt($booking, 40);
        $this->receipt($booking, 400, ['payment_method' => 'cash']);
        $this->receipt($booking, 99, ['status' => 'failed']);
        $this->receipt($booking, 99, ['status' => 'pending']);
        $this->receipt($booking, 99, ['paid_at' => null]);
        $this->receipt($booking, 99, ['currency' => 'EGP']);
        $this->receipt($this->booking('2030-01-02', ['booking_type' => 'manual']), 99);
        $this->getJson(self::WALLET)->assertOk()->assertJsonPath('data.available_balance', '0.000')
            ->assertJsonPath('data.pending_balance', '50.005');
        $this->postJson(self::PAYOUTS, ['amount' => 1, 'idempotency_key' => 'new', 'payout_account_id' => $this->account])->assertConflict();
        $this->travel(30)->minutes();
        $this->getJson(self::WALLET)->assertOk()->assertJsonPath('data.pending_balance', '0.000')
            ->assertJsonPath('data.available_balance', '50.005');
    }

    public function test_payouts_reserve_balance_and_are_idempotent_and_admin_verified(): void
    {
        $this->receipt($this->booking(), 100);
        $request = ['amount' => '20.005', 'idempotency_key' => 'one', 'payout_account_id' => $this->account];
        $this->postJson(self::PAYOUTS, ['amount' => '20.0001'] + $request)->assertUnprocessable();
        $id = $this->postJson(self::PAYOUTS, $request)->assertCreated()->assertJsonPath('data.status', 'pending')->json('data.id');
        $this->postJson(self::PAYOUTS, $request)->assertOk()->assertJsonPath('data.id', $id);
        $this->postJson(self::PAYOUTS, ['amount' => 5] + $request)->assertConflict();
        $this->postJson(self::PAYOUTS, ['amount' => 30, 'idempotency_key' => 'two', 'payout_account_id' => $this->account])->assertConflict();
        $this->getJson(self::WALLET)->assertJsonPath('data.available_balance', '29.995')
            ->assertJsonPath('data.reserved_for_payouts', '20.005');
        $url = self::ADMIN."/$id/confirm";
        $this->postJson($url, ['transaction_id' => 'bank-123'])->assertForbidden();
        Sanctum::actingAs($this->admin);
        $this->getJson(self::ADMIN.'?status=pending')->assertOk()->assertJsonCount(1, 'data');
        $this->postJson($url)->assertUnprocessable();
        $this->postJson($url, ['transaction_id' => 'bank-123'])->assertOk()->assertJsonPath('data.status', 'paid');
        $this->postJson($url, ['transaction_id' => 'bank-123'])->assertConflict();
        Sanctum::actingAs($this->owner);
        $this->getJson(self::WALLET)->assertJsonPath('data.available_balance', '29.995')
            ->assertJsonPath('data.paid_out', '20.005')->assertJsonPath('data.reserved_for_payouts', '0.000');
        $next = $this->postJson(self::PAYOUTS, ['amount' => 2, 'idempotency_key' => 'two', 'payout_account_id' => $this->account])->assertCreated()->json('data.id');
        Sanctum::actingAs($this->admin);
        $this->postJson(self::ADMIN."/$next/confirm", ['transaction_id' => 'bank-123'])->assertConflict();
        $this->postJson(self::ADMIN."/$next/reject", ['rejection_reason' => 'Returned'])->assertOk();
        Sanctum::actingAs($this->owner);
        $this->getJson(self::PAYOUTS.'?status=rejected')->assertOk()->assertJsonPath('data.0.rejection_reason', 'Returned');
        $this->getJson(self::WALLET)->assertJsonPath('data.available_balance', '29.995');
    }

    public function test_refunds_block_payment_confirmation_and_prevent_overdraw(): void
    {
        $booking = $this->booking();
        $this->receipt($booking, 100);
        $id = $this->postJson(self::PAYOUTS, ['amount' => 40, 'idempotency_key' => 'key', 'payout_account_id' => $this->account])->assertCreated()->json('data.id');
        $booking->update(['status' => 'cancelled']);
        $refund = $this->receipt($booking, 100, ['payment_type' => 'refund', 'status' => 'pending', 'paid_at' => null]);
        $this->getJson(self::WALLET)->assertJsonPath('data.held_for_refunds', '50.000')->assertJsonPath('data.available_balance', '0.000');
        Sanctum::actingAs($this->admin);
        $this->postJson(self::ADMIN."/$id/confirm", ['transaction_id' => 'bank-abc'])->assertConflict();
        $this->postJson(self::ADMIN."/$id/reject", ['rejection_reason' => 'Refund'])->assertOk();
        Sanctum::actingAs($this->owner);
        $refund->update(['status' => 'completed', 'paid_at' => now()]);
        $this->getJson(self::WALLET)->assertJsonPath('data.held_for_refunds', '0.000')
            ->assertJsonPath('data.available_balance', '0.000')->assertJsonPath('data.deficit', '0.000');
    }

    public function test_refund_after_a_transfer_creates_a_deficit_recovered_by_future_earnings(): void
    {
        $booking = $this->booking();
        $this->receipt($booking, 100);
        $id = $this->postJson(self::PAYOUTS, ['amount' => 40, 'idempotency_key' => 'late-refund', 'payout_account_id' => $this->account])
            ->assertCreated()->json('data.id');
        Sanctum::actingAs($this->admin);
        $this->postJson(self::ADMIN."/$id/confirm", ['transaction_id' => 'transfer-1'])->assertOk();
        Sanctum::actingAs($this->owner);
        $this->receipt($booking, 100, ['payment_type' => 'refund']);
        $this->getJson(self::WALLET)->assertJsonPath('data.deficit', '40.000')
            ->assertJsonPath('data.available_balance', '0.000');
        $this->postJson(self::PAYOUTS, ['amount' => 1, 'idempotency_key' => 'withdraw', 'payout_account_id' => $this->account])->assertConflict();

        $this->receipt($this->booking('2030-01-03', ['status' => 'cancelled']), 95);
        $this->getJson(self::WALLET)->assertJsonPath('data.available_balance', '5.000')
            ->assertJsonPath('data.deficit', '0.000');
    }

    public function test_other_owners_and_staff_cannot_use_the_venues_balance_or_terms(): void
    {
        $this->receipt($this->booking(), 100);
        $this->postJson(self::PAYOUTS, ['amount' => 20, 'idempotency_key' => 'key', 'payout_account_id' => $this->account])->assertCreated();
        Sanctum::actingAs(User::factory()->for($this->venue)->create()->assignRole('tenant_staff'));
        $this->getJson(self::WALLET)->assertForbidden();
        $this->putJson(self::POLICY, ['mode' => 'full'])->assertForbidden();
        $other = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000999']);
        $owner = User::factory()->for($other)->create()->assignRole('tenant_owner');
        $other->update(['owner_id' => $owner->id]);
        Sanctum::actingAs($owner);
        $this->getJson(self::PAYOUTS)->assertOk()->assertJsonCount(0, 'data');
        $this->getJson(self::WALLET)->assertOk()->assertJsonPath('data.available_balance', '0.00');
        $this->postJson(self::PAYOUTS, ['amount' => 20, 'idempotency_key' => 'key',
            'payout_account_id' => $this->approvedAccountId($other, $this->admin)])->assertConflict();
    }

    private function booking(string $date = '2030-01-02', array $attrs = []): Booking
    {
        $pitch = Pitch::factory()->for($this->venue)->create(['opening_time' => '08:00:00', 'closing_time' => '02:00:00']);
        $slot = PitchSlot::factory()->for($pitch)->create(['date' => $date, 'start_time' => '00:00:00', 'end_time' => '01:00:00']);

        return Booking::factory()->for($this->venue)->for($pitch)->for($slot, 'slot')->create($attrs + [
            'currency' => 'KWD', 'commission_amount' => 50, 'total_price' => 500,
        ]);
    }

    private function receipt(Booking $booking, string|int $amount, array $attrs = []): Payment
    {
        return Payment::factory()->for($this->venue)->for($booking)->create($attrs + [
            'payment_method' => 'online_gateway', 'currency' => 'KWD', 'amount' => $amount,
            'transaction_id' => (string) Str::uuid(),
        ]);
    }
}
