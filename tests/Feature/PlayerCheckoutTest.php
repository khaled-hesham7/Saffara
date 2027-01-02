<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use App\Services\PitchSlotService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\Support\HasPayoutAccount;
use Tests\TestCase;

class PlayerCheckoutTest extends TestCase
{
    use HasPayoutAccount, RefreshDatabase;

    private User $player;
    private User $admin;
    private User $owner;
    private PitchSlot $slot;
    private string $url;
    private array $proof = ['payment_method' => 'instapay', 'transaction_id' => 'MATCH-123'];

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 5, 1)->setTime(10, 0));
        $tenant = Tenant::factory()->create([
            'status' => 'active', 'phone' => '01000000123', 'timezone' => 'Africa/Cairo',
            'online_payment_mode' => 'percentage', 'online_payment_value' => 25, 'cancellation_deadline_hours' => 6,
        ]);
        $pitch = Pitch::factory()->for($tenant)->create([
            'status' => 'active', 'opening_time' => '08:00:00', 'closing_time' => '23:00:00', 'slot_duration_minutes' => 60,
        ]);
        $this->slot = PitchSlot::factory()->for($pitch)->create([
            'date' => '2030-05-03', 'start_time' => '15:00:00', 'end_time' => '16:00:00', 'online_price' => 200,
        ]);
        $this->url = '/api/v1/player/slots/'.$this->slot->id;
        $this->owner = User::factory()->for($tenant)->create()->assignRole('tenant_owner');
        $tenant->update(['owner_id' => $this->owner->id]);
        $this->player = User::factory()->create()->assignRole(Role::findOrCreate('player', 'web'));
        $this->admin = User::factory()->create()->assignRole(Role::findOrCreate('super_admin', 'web'));
        Sanctum::actingAs($this->player);
    }

    public function test_mock_is_opt_in_and_never_accepted_in_production_even_with_the_flag(): void
    {
        config(['services.booking_payments.mock_enabled' => false]);
        $methods = ['instapay', 'bank_transfer', 'vodafone_cash'];
        $this->getJson($this->url.'/quote')->assertOk()->assertJsonPath('data.payment_methods', $methods);
        $id = $this->postJson($this->url.'/checkout')->assertCreated()
            ->assertJsonPath('data.payment_methods', $methods)->json('data.id');
        $url = "/api/v1/player/bookings/$id/payment";
        $this->postJson($url, ['payment_method' => 'mock'])->assertUnprocessable()->assertJsonValidationErrors('payment_method');

        $this->app->detectEnvironment(fn () => 'production');
        config(['services.booking_payments.mock_enabled' => true]);
        $this->postJson($url, ['payment_method' => 'mock', 'APP_ENV' => 'staging'])
            ->assertUnprocessable()->assertJsonValidationErrors('payment_method');
        $this->assertDatabaseCount('payments', 0);
        $this->assertSame('pending_payment', Booking::findOrFail($id)->status);
        $this->assertTrue($this->slot->refresh()->isLocked());
    }

    public function test_staging_mock_posts_once_without_review_and_only_real_money_is_withdrawable(): void
    {
        $this->app->detectEnvironment(fn () => 'staging');
        config(['services.booking_payments.mock_enabled' => true]);
        $methods = $this->getJson($this->url.'/quote')->assertOk()->json('data.payment_methods');
        $this->assertContains('mock', $methods);
        $id = $this->postJson($this->url.'/checkout')->assertCreated()
            ->assertJsonPath('data.payment_methods', $methods)->json('data.id');
        $url = "/api/v1/player/bookings/$id/payment";
        $request = ['payment_method' => 'mock'];
        $this->postJson($url, $request + ['amount' => 1, 'transaction_id' => 'fake', 'status' => 'completed'])
            ->assertUnprocessable()->assertJsonValidationErrors(['amount', 'transaction_id', 'status']);
        $this->owner->tenant->update(['online_payment_mode' => 'full', 'commission_rate' => 20]);
        $code = $this->postJson($url, $request)->assertCreated()
            ->assertJsonPath('data.status', 'completed')->assertJsonPath('data.payment_method', 'mock')
            ->assertJsonPath('data.is_mock', true)->assertJsonPath('data.booking.status', 'confirmed')
            ->assertJsonPath('data.booking.paid_amount', 50)->assertJsonPath('data.booking.remaining_amount', 150)
            ->assertJsonMissingPath('data.booking.commission_amount')->json('data.payment_code');
        $this->postJson($url, $request)->assertOk()->assertJsonPath('data.payment_code', $code);
        $this->postJson($url, $this->proof)->assertConflict();
        $payment = Payment::sole();
        $this->assertTrue($payment->payload['simulated']);
        $this->assertSame($this->player->id, $payment->payload['submitted_by']);
        $this->assertStringStartsWith('MOCK-', $payment->transaction_id);
        $this->assertDatabaseCount('transfer_references', 0);
        $this->assertDatabaseHas('bookings', ['id' => $id, 'commission_amount' => 20]);
        Sanctum::actingAs($this->owner);
        $this->getJson('/api/v1/partner/wallet')->assertOk()->assertJsonPath('data.pending_balance', '30.00');
        $this->postJson("/api/v1/partner/bookings/$id/payments", ['amount' => 150, 'idempotency_key' => 'cash-1'])
            ->assertCreated()->assertJsonPath('data.0.remaining_amount', '0.00');
        $this->travelTo(now('Africa/Cairo')->setDate(2030, 5, 3)->setTime(16, 1)->utc());
        $this->getJson('/api/v1/partner/wallet')->assertOk()
            ->assertJsonPath('data.available_balance', '30.00')->assertJsonPath('data.withdrawable_balance', '0.00');
        $this->postJson('/api/v1/partner/wallet/payouts', [
            'payout_account_id' => $this->approvedAccountId($this->owner->tenant, $this->admin),
            'amount' => 1, 'idempotency_key' => 'cannot-withdraw-mock',
        ])->assertConflict();
        $this->assertDatabaseCount('payouts', 0);
        config(['services.booking_payments.mock_enabled' => false]);
        $this->getJson('/api/v1/partner/wallet')->assertOk()->assertJsonPath('data.available_balance', '0.00');
    }

    public function test_mock_requires_the_checkout_owner_and_a_live_hold(): void
    {
        config(['services.booking_payments.mock_enabled' => true]);
        $id = $this->checkout();
        $url = "/api/v1/player/bookings/$id/payment";
        Sanctum::actingAs(User::factory()->create()->assignRole('player'));
        $this->postJson($url, ['payment_method' => 'mock'])->assertNotFound();
        Sanctum::actingAs($this->player);
        $this->travel(5)->minutes();
        $this->postJson($url, ['payment_method' => 'mock'])->assertConflict();
        $this->assertDatabaseCount('payments', 0);
        $this->assertNotSame('booked', $this->slot->refresh()->status);
    }

    public function test_mock_cannot_replace_a_pending_manual_transfer(): void
    {
        config(['services.booking_payments.mock_enabled' => true]);
        $id = $this->checkout();
        $this->postJson("/api/v1/player/bookings/$id/payment", ['payment_method' => 'instapay'])
            ->assertUnprocessable()->assertJsonValidationErrors('transaction_id');
        $this->submit($id);
        $this->postJson("/api/v1/player/bookings/$id/payment", ['payment_method' => 'mock'])->assertConflict();
        $this->assertSame('pending', Payment::sole()->status);
        $this->assertSame('pending_payment', Booking::findOrFail($id)->status);
    }

    public function test_mock_full_payment_and_price_difference_are_refunded_without_real_transfers(): void
    {
        config(['services.booking_payments.mock_enabled' => true]);
        $this->owner->tenant->update(['online_payment_mode' => 'full']);
        $id = $this->checkout();
        $this->postJson("/api/v1/player/bookings/$id/payment", ['payment_method' => 'mock'])
            ->assertCreated()->assertJsonPath('data.booking.remaining_amount', 0);
        $this->assertSame('full', Payment::sole()->payment_type);
        $target = PitchSlot::factory()->for($this->slot->pitch)->create([
            'date' => '2030-05-03', 'start_time' => '17:00:00', 'end_time' => '18:00:00', 'online_price' => 125,
        ]);
        Sanctum::actingAs($this->owner);
        $this->postJson("/api/v1/partner/bookings/$id/move", ['slot_ids' => [$target->id], 'refund_excess' => 75])
            ->assertOk()->assertJsonPath('data.refunds.0.status', 'completed')
            ->assertJsonPath('data.refunds.0.payment_method', 'mock');
        config(['services.booking_payments.mock_enabled' => false]);
        Sanctum::actingAs($this->player);
        $this->postJson("/api/v1/player/bookings/$id/cancel")->assertOk();
        $this->assertDatabaseHas('payments', [
            'payment_method' => 'mock', 'payment_type' => 'refund', 'status' => 'completed', 'amount' => 125,
        ]);
        $this->assertDatabaseCount('transfer_references', 0);
        $this->assertDatabaseCount('payments', 3);
        $this->assertSame(0, Payment::where('status', 'pending')->count());
        Sanctum::actingAs($this->owner);
        $this->getJson("/api/v1/partner/bookings/$id/receipt")->assertOk()
            ->assertJsonPath('data.net_paid_amount', '0.00')->assertJsonPath('data.refunded_amount', '200.00');
    }

    public function test_checkout_cannot_recur_or_be_free_or_skip_the_deposit(): void
    {
        $url = $this->url.'/checkout';
        $this->postJson('/api/v1/partner/recurring-schedules', [])->assertForbidden();
        $this->postJson($url, ['is_recurring' => true])->assertUnprocessable();
        $this->postJson($url, ['recurring_schedule_id' => 1])->assertUnprocessable();
        $this->postJson($url, ['deposit_amount' => 0])->assertUnprocessable();
        $this->slot->update(['online_price' => 0]);
        $this->getJson($this->url.'/quote')->assertUnprocessable();
        $this->postJson($url)->assertUnprocessable();
        $this->assertDatabaseCount('bookings', 0);
        $this->assertNull($this->slot->refresh()->locked_until);
    }

    public function test_a_price_increase_raises_the_deposit_to_the_actual_fee_without_changing_manual_prices(): void
    {
        Sanctum::actingAs($this->owner);
        $this->putJson('/api/v1/partner/payment-policy', ['mode' => 'fixed', 'value' => 20])->assertOk();
        $this->slot->update(['online_price' => 500, 'manual_price' => 150]);
        Sanctum::actingAs($this->player);
        $this->getJson("/api/v1/player/pitches/{$this->slot->pitch_id}/available-slots?date=2030-05-03")
            ->assertOk()->assertJsonPath('data.slots.0.deposit_amount', '50.00')
            ->assertJsonPath('data.slots.0.remaining_amount', '450.00')->assertJsonMissingPath('data.slots.0.commission_amount');
        $this->getJson($this->url.'/quote')->assertOk()->assertJsonPath('data.deposit_amount', '50.00');
        $id = $this->postJson($this->url.'/checkout')->assertCreated()->assertJsonPath('data.deposit_amount', 50)
            ->assertJsonPath('data.status', 'pending_payment')->json('data.id');
        $this->assertDatabaseHas('bookings', [
            'id' => $id, 'booking_type' => 'online', 'recurring_schedule_id' => null, 'commission_amount' => 50, 'paid_amount' => 0,
        ]);
        $this->assertSame('50.000', $this->submit($id)->amount);
    }

    public function test_verified_deposit_and_cash_balance_are_refunded_through_separate_channels(): void
    {
        $this->getJson($this->url.'/quote')->assertOk()->assertJsonMissingPath('data.commission_amount')
            ->assertJsonPath('data.deposit_amount', '50.00')->assertJsonPath('data.remaining_amount', '150.00');
        $id = $this->checkout();
        $this->postJson($this->url.'/checkout')->assertUnprocessable();
        $this->owner->tenant->update(['online_payment_mode' => 'full', 'commission_rate' => 20]);
        $payment = $this->submit($id);
        $this->postJson("/api/v1/player/bookings/$id/payment", $this->proof)->assertOk();
        $this->assertDatabaseCount('payments', 1);
        $this->assertNull($payment->transaction_id);
        $this->assertNull($payment->paid_at);
        $this->assertSame('0.000', Booking::findOrFail($id)->paid_amount);
        $confirm = "/api/v1/admin/booking-payments/{$payment->id}/confirm";
        $this->postJson($confirm, $this->proof)->assertForbidden();
        Sanctum::actingAs($this->admin);
        $this->getJson('/api/v1/admin/booking-payments')->assertOk()->assertJsonPath('data.0.submitted_reference', 'MATCH-123');
        $this->postJson($confirm, ['transaction_id' => 'WRONG'])->assertUnprocessable();
        $this->postJson($confirm, $this->proof)->assertOk()->assertJsonPath('data.booking_status', 'confirmed');
        $this->postJson($confirm, $this->proof)->assertConflict();
        $this->assertSame('booked', $this->slot->refresh()->status);
        Sanctum::actingAs($this->owner);
        $this->postJson("/api/v1/partner/bookings/$id/payments", [
            'amount' => 150, 'idempotency_key' => 'cash-1',
        ])->assertCreated()->assertJsonPath('data.0.remaining_amount', '0.00');
        $this->getJson('/api/v1/partner/wallet')->assertOk()->assertJsonPath('data.pending_balance', '30.00');
        Sanctum::actingAs($this->player);
        $this->postJson("/api/v1/player/bookings/$id/cancel")->assertConflict();
        Sanctum::actingAs($this->owner);
        $cancel = "/api/v1/partner/slots/{$this->slot->id}/cancel-booking";
        $this->postJson($cancel)->assertUnprocessable();
        $this->postJson($cancel, ['refund_deposit' => true])->assertOk();
        $this->assertDatabaseHas('payments', ['payment_type' => 'refund', 'payment_method' => 'cash', 'amount' => 150, 'status' => 'completed']);
        $this->getJson('/api/v1/partner/wallet')->assertJsonPath('data.held_for_refunds', '30.00');
        $refund = Payment::where('status', 'pending')->sole();
        $this->assertSame('50.000', $refund->amount);
        Sanctum::actingAs($this->admin);
        $review = "/api/v1/admin/booking-payments/{$refund->id}";
        $this->postJson("$review/reject", ['rejection_reason' => 'no'])->assertConflict();
        $this->postJson("$review/confirm", $this->proof)->assertConflict();
        $this->postJson("$review/confirm", ['transaction_id' => 'REFUND-123'])->assertOk();
        Sanctum::actingAs($this->player);
        $this->getJson("/api/v1/player/bookings/$id")->assertOk()->assertJsonCount(4, 'data.payments')
            ->assertJsonMissingPath('data.payments.0.payload')->assertJsonMissingPath('data.payments.0.transaction_id');
    }

    public function test_late_transfer_is_queued_for_refund_without_touching_rebooked_slot(): void
    {
        $id = $this->checkout();
        $payment = $this->submit($id);
        $this->travel(31)->minutes();
        app(PitchSlotService::class)->releaseExpiredLocks();
        $other = User::factory()->create()->assignRole('player');
        Sanctum::actingAs($other);
        $new = $this->checkout();
        $this->postJson("/api/v1/player/bookings/$id/payment", $this->proof)->assertNotFound();
        Sanctum::actingAs($this->admin);
        $this->postJson("/api/v1/admin/booking-payments/{$payment->id}/confirm", $this->proof)
            ->assertOk()->assertJsonPath('data.booking_status', 'cancelled');
        $this->assertDatabaseHas('payments', ['booking_id' => $id, 'payment_type' => 'refund', 'amount' => 50, 'status' => 'pending']);
        $this->assertSame($other->id, $this->slot->refresh()->locked_by_user_id);
        $this->assertSame('pending_payment', Booking::findOrFail($new)->status);
        Sanctum::actingAs($this->owner);
        $this->getJson('/api/v1/partner/wallet')->assertJsonPath('data.pending_balance', '0.00')
            ->assertJsonPath('data.available_balance', '0.00');
    }

    public function test_rejected_claim_releases_slot_and_does_not_create_revenue(): void
    {
        $id = $this->checkout();
        $payment = $this->submit($id);
        Sanctum::actingAs($this->admin);
        $this->postJson("/api/v1/admin/booking-payments/{$payment->id}/reject", ['rejection_reason' => 'not received'])
            ->assertOk()->assertJsonPath('data.status', 'failed');
        $this->assertNull($this->slot->refresh()->locked_until);
        $this->assertNull($payment->refresh()->paid_at);
        Sanctum::actingAs($this->player);
        $this->getJson($this->url.'/quote')->assertOk();
        $this->assertSame('cancelled', Booking::findOrFail($id)->status);
    }

    public function test_player_cancellation_uses_server_policy_and_refund_remains_pending(): void
    {
        $this->slot->update(['status' => 'blocked_manual']);
        $id = $this->checkout();
        $payment = $this->submit($id);
        Sanctum::actingAs($this->admin);
        $this->postJson("/api/v1/admin/booking-payments/{$payment->id}/confirm", $this->proof)->assertOk();
        Sanctum::actingAs($this->player);
        $this->postJson("/api/v1/player/bookings/$id/cancel", ['refund_deposit' => true])->assertUnprocessable();
        $this->postJson("/api/v1/player/bookings/$id/cancel")->assertOk()->assertJsonPath('data.status', 'cancelled');
        $this->assertSame('blocked_manual', $this->slot->refresh()->status);
        $this->assertDatabaseHas('payments', ['booking_id' => $id, 'payment_type' => 'refund', 'status' => 'pending', 'paid_at' => null]);

        Sanctum::actingAs($this->admin);
        $refund = Payment::where('payment_type', 'refund')->sole();
        $refund->update(['amount' => '50.01']);
        $this->postJson("/api/v1/admin/booking-payments/{$refund->id}/confirm", ['transaction_id' => 'OVER'])
            ->assertConflict();
        $this->assertSame('pending', $refund->refresh()->status);
    }

    public function test_rescheduled_grid_cannot_move_settlement_of_a_retained_deposit(): void
    {
        $id = $this->checkout();
        $payment = $this->submit($id);
        Sanctum::actingAs($this->admin);
        $this->postJson("/api/v1/admin/booking-payments/{$payment->id}/confirm", $this->proof)->assertOk();
        Sanctum::actingAs($this->owner);
        $this->postJson("/api/v1/partner/slots/{$this->slot->id}/cancel-booking", ['refund_deposit' => false])->assertOk();
        $this->slot->update(['end_time' => '15:30:00']);
        $this->travelTo(now('Africa/Cairo')->setDate(2030, 5, 3)->setTime(15, 45)->utc());
        $this->getJson('/api/v1/partner/wallet')->assertOk()->assertJsonPath('data.pending_balance', '30.00');
        $this->getJson('/api/v1/partner/finance/summary')->assertOk()->assertJsonPath('data.cash_flow.commission_amount', 0);
        $this->travel(15)->minutes();
        $this->getJson('/api/v1/partner/wallet')->assertJsonPath('data.available_balance', '30.00');
        $this->getJson('/api/v1/partner/finance/summary')->assertJsonPath('data.cash_flow.commission_amount', 20);
    }

    public function test_reference_already_used_for_a_subscription_cannot_also_credit_a_booking(): void
    {
        $id = $this->checkout();
        $payment = $this->submit($id);
        \App\Services\TransferReference::record($this->proof['transaction_id'], 'incoming');
        Sanctum::actingAs($this->admin);
        $this->postJson("/api/v1/admin/booking-payments/{$payment->id}/confirm", $this->proof)->assertConflict();
        $this->assertSame('pending', $payment->refresh()->status);
        $this->assertSame('pending_payment', Booking::findOrFail($id)->status);
        $this->assertTrue($this->slot->refresh()->isLocked());
    }

    private function checkout(): int
    {
        return $this->postJson($this->url.'/checkout')->assertCreated()
            ->assertJsonPath('data.status', 'pending_payment')->assertJsonMissingPath('data.commission_amount')
            ->assertJsonPath('data.remaining_amount', 200)->json('data.id');
    }

    private function submit(int $id): Payment
    {
        $this->postJson("/api/v1/player/bookings/$id/payment", $this->proof)->assertCreated()
            ->assertJsonPath('data.status', 'pending');

        return Payment::where('booking_id', $id)->sole();
    }
}
