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
use Tests\TestCase;

class MultiSlotPaymentTest extends TestCase
{
    use RefreshDatabase;

    private const PROOF = ['payment_method' => 'instapay', 'transaction_id' => 'TWO-PERIODS'];

    private User $player;
    private User $admin;
    private PitchSlot $first;
    private PitchSlot $second;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(9, 0));
        $tenant = Tenant::factory()->create([
            'status' => 'active', 'phone' => '01000000231', 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'online_payment_mode' => 'percentage', 'online_payment_value' => 25,
            'commission_type' => 'percentage', 'commission_rate' => 10, 'cancellation_deadline_hours' => 6,
        ]);
        $pitch = Pitch::factory()->for($tenant)->create([
            'status' => 'active', 'opening_time' => '14:00:00', 'closing_time' => '19:00:00', 'slot_duration_minutes' => 60,
        ]);
        // IDs need not be in play order: the deadline must come from the earlier period.
        $this->second = PitchSlot::factory()->for($pitch)->create([
            'date' => '2030-01-06', 'start_time' => '16:00:00', 'end_time' => '17:00:00', 'online_price' => 100,
            'status' => 'blocked_manual',
        ]);
        $this->first = PitchSlot::factory()->for($pitch)->create([
            'date' => '2030-01-06', 'start_time' => '15:00:00', 'end_time' => '16:00:00', 'online_price' => 200,
        ]);
        $this->player = User::factory()->create()->assignRole(Role::findOrCreate('player', 'web'));
        $this->admin = User::factory()->create()->assignRole(Role::findOrCreate('super_admin', 'web'));
        Sanctum::actingAs($this->player);
    }

    public function test_mock_payment_confirms_every_period_and_applies_the_same_cancellation_deadline(): void
    {
        config(['services.booking_payments.mock_enabled' => true]);
        $id = $this->checkout();
        $url = "/api/v1/player/bookings/$id";
        $this->postJson("$url/payment", ['payment_method' => 'mock'])->assertCreated()
            ->assertJsonPath('data.booking.status', 'confirmed')->assertJsonPath('data.booking.paid_amount', 75)
            ->assertJsonPath('data.booking.remaining_amount', 225);
        foreach ([$this->first, $this->second] as $slot) {
            $this->assertSame('booked', $slot->refresh()->status);
            $this->assertNull($slot->locked_until);
            $this->assertNull($slot->locked_by_user_id);
        }
        $this->travelTo(now('Africa/Cairo')->setDate(2030, 1, 6)->setTime(9, 1)->utc());
        $this->postJson("$url/cancel")->assertOk()->assertJsonPath('data.status', 'cancelled');
        $this->postJson("$url/payment", ['payment_method' => 'mock'])->assertConflict();
        $this->assertDatabaseCount('payments', 1);
        $this->assertSame('available', $this->first->refresh()->status);
        $this->assertSame('blocked_manual', $this->second->refresh()->status);
    }

    public function test_mock_does_not_book_any_period_if_one_lock_was_lost(): void
    {
        config(['services.booking_payments.mock_enabled' => true]);
        $id = $this->checkout();
        $this->second->update(['locked_until' => now()]);
        $this->postJson("/api/v1/player/bookings/$id/payment", ['payment_method' => 'mock'])->assertConflict();
        $this->assertDatabaseCount('payments', 0);
        $this->assertSame('available', $this->first->refresh()->status);
        $this->assertSame('blocked_manual', $this->second->refresh()->status);
    }

    public function test_one_proof_confirms_all_periods_and_one_cancellation_restores_each_channel(): void
    {
        $id = $this->checkout();
        $payment = $this->submit($id);
        $deadline = now()->addMinutes(30);
        $this->travel(1)->minute();
        $this->postJson("/api/v1/player/bookings/$id/payment", self::PROOF)->assertOk();
        $this->assertDatabaseCount('payments', 1);
        foreach ([$this->first, $this->second] as $slot) {
            $this->assertTrue($slot->refresh()->locked_until->eq($deadline));
        }

        $this->confirm($payment, 'confirmed');
        foreach ([$this->first, $this->second] as $slot) {
            $this->assertSame('booked', $slot->refresh()->status);
            $this->assertNull($slot->locked_until);
            $this->assertSame($id, $slot->booking->id);
        }
        $this->assertDatabaseHas('bookings', ['id' => $id, 'paid_amount' => 75, 'remaining_amount' => 225]);
        Sanctum::actingAs($this->player);
        $this->postJson("/api/v1/player/bookings/$id/cancel")->assertOk();
        $this->assertSame('available', $this->first->refresh()->status);
        $this->assertSame('blocked_manual', $this->second->refresh()->status);
        $this->assertDatabaseCount('payments', 2);
        $this->assertDatabaseHas('payments', ['booking_id' => $id, 'amount' => 75, 'status' => 'pending', 'payment_type' => 'refund']);
    }

    public function test_first_start_caps_both_locks_and_a_late_decision_never_books_the_second_period_alone(): void
    {
        $this->travelTo(now('Africa/Cairo')->setDate(2030, 1, 6)->setTime(14, 40)->utc());
        $id = $this->checkout();
        $payment = $this->submit($id);
        foreach ([$this->first, $this->second] as $slot) {
            $this->assertTrue($slot->refresh()->locked_until->eq(now()->addMinutes(20)));
        }
        $this->travel(20)->minutes();
        $this->confirm($payment, 'cancelled');
        $this->assertReleased($id);
        $this->assertDatabaseHas('payments', ['booking_id' => $id, 'payment_type' => 'refund', 'amount' => 75]);
    }

    public function test_expiry_is_atomic_and_late_proof_cannot_unlock_a_new_checkout_by_the_same_player(): void
    {
        $id = $this->checkout();
        $payment = $this->submit($id);
        $this->second->update(['locked_until' => now()]);
        $inventory = app(PitchSlotService::class);
        $this->assertSame(2, $inventory->releaseExpiredLocks());
        $this->assertSame(0, $inventory->releaseExpiredLocks());
        $this->assertReleased($id);

        $new = $this->postJson("/api/v1/player/slots/{$this->second->id}/checkout")->assertCreated()->json('data.id');
        $this->confirm($payment, 'cancelled');
        $this->assertSame('pending_payment', Booking::findOrFail($new)->status);
        $this->assertTrue($this->second->refresh()->isLocked());
        $this->assertSame($this->player->id, $this->second->locked_by_user_id);
        $this->assertDatabaseHas('payments', ['booking_id' => $id, 'payment_type' => 'refund', 'amount' => 75]);
    }

    public function test_rejection_releases_all_periods_without_a_receipt_or_refund(): void
    {
        $id = $this->checkout();
        $payment = $this->submit($id);
        Sanctum::actingAs($this->admin);
        $this->postJson("/api/v1/admin/booking-payments/{$payment->id}/reject", ['rejection_reason' => 'not received'])
            ->assertOk()->assertJsonPath('data.status', 'failed');
        $this->assertReleased($id);
        $this->assertDatabaseCount('payments', 1);
        $this->assertNull($payment->refresh()->paid_at);
    }

    public function test_an_expired_secondary_lock_prevents_a_proof_from_renewing_the_other_period(): void
    {
        $id = $this->checkout();
        $deadline = $this->first->refresh()->locked_until;
        $this->second->update(['locked_until' => now()]);
        $this->postJson("/api/v1/player/bookings/$id/payment", self::PROOF)->assertConflict();
        $this->assertDatabaseCount('payments', 0);
        $this->assertTrue($this->first->refresh()->locked_until->eq($deadline));
        $this->assertSame(2, app(PitchSlotService::class)->releaseExpiredLocks());
        $this->assertReleased($id);
    }

    public function test_pending_cancellation_and_unattached_temporary_locks_are_released(): void
    {
        $id = $this->checkout();
        $this->postJson("/api/v1/player/bookings/$id/cancel")->assertOk();
        $this->assertReleased($id);
        $this->assertDatabaseCount('payments', 0);
        $inventory = app(PitchSlotService::class);
        $this->assertTrue($inventory->lockSlotForCheckout($this->second, $this->player));
        $this->travel(5)->minutes();
        $this->assertSame(1, $inventory->releaseExpiredLocks());
        $this->assertNull($this->second->refresh()->locked_by_user_id);
    }

    public function test_invalid_secondary_period_prevents_partial_confirmation(): void
    {
        $id = $this->checkout();
        $payment = $this->submit($id);
        $this->second->update(['status' => 'blocked_all']);
        $this->confirm($payment, 'cancelled');
        $this->assertReleased($id, 'blocked_all');
        $this->assertDatabaseHas('payments', ['booking_id' => $id, 'payment_type' => 'refund', 'amount' => 75]);
    }

    private function checkout(): int
    {
        $id = $this->postJson("/api/v1/player/slots/{$this->first->id}/checkout", [
            'slot_ids' => [$this->first->id, $this->second->id],
        ])->assertCreated()->assertJsonPath('data.total_price', 300)->assertJsonPath('data.deposit_amount', 75)->json('data.id');
        $this->assertDatabaseCount('bookings', 1);
        $this->assertTrue($this->first->refresh()->isLocked());
        $this->assertTrue($this->second->refresh()->isLocked());

        return $id;
    }

    private function submit(int $id): Payment
    {
        $this->postJson("/api/v1/player/bookings/$id/payment", self::PROOF)->assertCreated();
        $payment = Payment::where('booking_id', $id)->sole();
        $this->assertEquals(75, $payment->amount);

        return $payment;
    }

    private function confirm(Payment $payment, string $expected): void
    {
        Sanctum::actingAs($this->admin);
        $this->postJson("/api/v1/admin/booking-payments/{$payment->id}/confirm", self::PROOF)
            ->assertOk()->assertJsonPath('data.booking_status', $expected);
    }

    private function assertReleased(int $id, string $secondStatus = 'blocked_manual'): void
    {
        $this->assertSame('cancelled', Booking::findOrFail($id)->status);
        $this->assertSame('available', $this->first->refresh()->status);
        $this->assertSame($secondStatus, $this->second->refresh()->status);
        foreach ([$this->first, $this->second] as $slot) {
            $this->assertNull($slot->locked_until);
            $this->assertNull($slot->locked_by_user_id);
        }
    }
}
