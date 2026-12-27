<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use App\Services\BookingService;
use App\Support\VenueTime;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ManualBookingFinanceTest extends TestCase
{
    use RefreshDatabase;

    private Pitch $pitch;
    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 5, 1)->setTime(22, 30));
        $tenant = Tenant::factory()->create([
            'status' => 'active', 'phone' => '01000000123',
            'currency' => 'KWD', 'timezone' => 'Asia/Kuwait', 'country_code' => 'KW',
        ]);
        $this->pitch = Pitch::factory()->for($tenant)->create([
            'status' => 'active', 'opening_time' => '08:00:00', 'closing_time' => '23:00:00', 'slot_duration_minutes' => 60,
        ]);
        $this->owner = User::factory()->for($tenant)->create()->assignRole('tenant_owner');
        Sanctum::actingAs($this->owner);
    }

    public function test_manual_deposit_refund_and_rebooking_count_cash_exactly_once(): void
    {
        $slot = $this->slot(['status' => 'blocked_online']);
        $id = $this->book($slot, ['deposit_amount' => '5.125', 'notes' => 'test note'])
            ->assertCreated()->assertJsonPath('data.booking.notes', 'test note')
            ->assertJsonPath('data.booking.remaining_amount', 7.22)->json('data.booking.id');

        $this->assertDatabaseHas('payments', [
            'tenant_id' => $this->owner->tenant_id, 'created_by_user_id' => $this->owner->id,
            'booking_id' => $id, 'amount' => 5.125, 'payment_type' => 'deposit',
            'currency' => 'KWD', 'status' => 'completed', 'payment_method' => 'cash',
        ]);
        $this->book($slot)->assertUnprocessable();
        $this->stats()->assertJsonPath('data.stats.booked_value', 12.345)
            ->assertJsonPath('data.stats.collected_amount', 5.125)
            ->assertJsonPath('data.stats.outstanding_amount', 7.22)
            ->assertJsonPath('data.stats.day_revenue', 5.125);

        $cancel = "/api/v1/partner/slots/{$slot->id}/cancel-booking";
        $this->postJson($cancel, ['refund_deposit' => true, 'reason' => null])
            ->assertOk()->assertJsonPath('data.booking.remaining_amount', 0)
            ->assertJsonPath('data.slot.status', 'blocked_online');
        $this->postJson($cancel, ['refund_deposit' => true])->assertUnprocessable();
        $this->assertDatabaseHas('payments', [
            'booking_id' => $id, 'payment_type' => 'refund', 'amount' => 5.125, 'status' => 'completed',
        ]);
        $this->stats()->assertJsonPath('data.stats.day_revenue', 0)->assertJsonPath('data.stats.booked_value', 0);

        $second = $this->book($slot, ['deposit_amount' => '12.345'])->assertCreated()
            ->assertJsonPath('data.booking.remaining_amount', 0)
            ->assertJsonPath('data.booking.commission_amount', 0)->json('data.booking.id');
        $this->assertDatabaseHas('payments', ['booking_id' => $second, 'payment_type' => 'full', 'amount' => 12.345]);
        $this->assertDatabaseCount('payments', 3);
        $this->stats()->assertJsonPath('data.stats.collected_amount', 17.47)
            ->assertJsonPath('data.stats.refunded_amount', 5.125)
            ->assertJsonPath('data.stats.outstanding_amount', 0)
            ->assertJsonPath('data.stats.day_revenue', 12.345);
    }

    public function test_manual_booking_without_payment_is_confirmed_and_only_actual_cash_counts(): void
    {
        $this->owner->tenant->update(['online_payment_mode' => 'full', 'commission_type' => 'percentage', 'commission_rate' => 20]);
        $id = $this->book($this->slot())->assertCreated()
            ->assertJsonPath('data.booking.status', 'confirmed')
            ->assertJsonPath('data.booking.deposit_amount', 0)
            ->assertJsonPath('data.booking.paid_amount', 0)
            ->assertJsonPath('data.booking.remaining_amount', 12.345)
            ->assertJsonPath('data.booking.commission_amount', 0)->json('data.booking.id');
        $this->book($this->slot(['start_time' => '16:00:00', 'end_time' => '17:00:00']), ['deposit_amount' => null])
            ->assertCreated()->assertJsonPath('data.booking.paid_amount', 0);
        $this->assertDatabaseCount('payments', 0);
        $this->stats()->assertJsonPath('data.stats.collected_amount', 0)
            ->assertJsonPath('data.stats.outstanding_amount', 24.69);

        $this->postJson("/api/v1/partner/bookings/$id/payments", ['amount' => '0.001', 'idempotency_key' => 'later'])
            ->assertCreated()->assertJsonPath('data.0.remaining_amount', '12.344');
        $this->assertDatabaseHas('bookings', ['id' => $id, 'deposit_amount' => 0.001, 'commission_amount' => 0]);
        $this->book($this->slot(['start_time' => '17:00:00', 'end_time' => '18:00:00']), ['deposit_amount' => '0.001'])
            ->assertCreated()->assertJsonPath('data.booking.remaining_amount', 12.344);
        $this->stats()->assertJsonPath('data.stats.collected_amount', 0.002);
    }

    public function test_retained_deposit_survives_cancellation_even_when_the_slot_is_removed(): void
    {
        $slot = $this->slot();
        $this->book($slot, ['deposit_amount' => 3])->assertCreated();
        $this->postJson("/api/v1/partner/slots/{$slot->id}/cancel-booking", ['refund_deposit' => false])
            ->assertOk()->assertJsonPath('data.booking.remaining_amount', 0);
        $slot->delete();
        $this->assertDatabaseCount('payments', 1);
        $this->stats()->assertJsonPath('data.stats.booked_value', 0)
            ->assertJsonPath('data.stats.day_revenue', 3)->assertJsonPath('data.stats.refunded_amount', 0);
    }

    public function test_zero_and_excess_deposits_and_recurring_holds_never_create_cash(): void
    {
        $slot = $this->slot();
        $this->book($slot, ['deposit_amount' => 12.346])->assertUnprocessable();
        $this->assertDatabaseCount('bookings', 0);
        $this->book($slot, ['deposit_amount' => 0])->assertCreated()->assertJsonPath('data.booking.paid_amount', 0);
        $this->slot(['start_time' => '17:00:00', 'end_time' => '18:00:00', 'is_recurring' => true, 'status' => 'booked']);
        $this->stats()->assertJsonPath('data.stats.booked_value', 24.69)
            ->assertJsonPath('data.stats.day_revenue', 0)->assertJsonPath('data.stats.outstanding_amount', 24.69);
        $this->postJson("/api/v1/partner/slots/{$slot->id}/cancel-booking", ['refund_deposit' => true])->assertOk();
        $this->assertDatabaseCount('payments', 0);
    }

    public function test_old_manual_booking_without_receipt_uses_its_snapshot(): void
    {
        $slot = $this->slot(['status' => 'booked']);
        Booking::factory()->for($this->pitch)->for($this->owner->tenant)->for($slot, 'slot')->create([
            'booking_type' => 'manual', 'user_id' => null, 'paid_amount' => 5, 'remaining_amount' => 7.345,
            'total_price' => 12.345, 'currency' => 'KWD',
        ]);
        $this->stats()->assertJsonPath('data.stats.day_revenue', 5);
        $this->postJson("/api/v1/partner/slots/{$slot->id}/cancel-booking", ['refund_deposit' => true])->assertOk();
        $this->stats()->assertJsonPath('data.stats.collected_amount', 5)
            ->assertJsonPath('data.stats.refunded_amount', 5)->assertJsonPath('data.stats.day_revenue', 0);
    }

    public function test_top_up_and_refund_preserve_a_legacy_balance_without_counting_it_in_the_current_shift(): void
    {
        $slot = $this->slot(['status' => 'booked']);
        $original = now()->subDays(2);
        $booking = Booking::factory()->for($this->pitch)->for($this->owner->tenant)->for($slot, 'slot')->create([
            'booking_type' => 'manual', 'user_id' => null, 'paid_amount' => 5.125, 'remaining_amount' => 7.22,
            'total_price' => 12.345, 'currency' => 'KWD', 'created_at' => $original,
        ]);
        $shift = $this->postJson('/api/v1/partner/shifts')->assertCreated()->json('data.id');
        $url = "/api/v1/partner/bookings/{$booking->id}/payments";
        $data = ['amount' => '2.255', 'idempotency_key' => 'legacy-top-up'];
        $this->postJson($url, $data)->assertCreated()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.amount', '2.255')->assertJsonPath('data.0.paid_amount', '7.380');
        $this->postJson($url, $data)->assertOk()->assertJsonPath('replayed', true);
        $this->assertDatabaseCount('payments', 2);
        $this->assertDatabaseHas('payments', [
            'booking_id' => $booking->id, 'payment_type' => 'deposit', 'amount' => 5.125,
            'paid_at' => $original->toDateTimeString(), 'shift_id' => null, 'created_by_user_id' => null,
        ]);
        $this->getJson("/api/v1/partner/shifts/$shift")->assertOk()->assertJsonPath('data.expected_cash', 2.255);
        $this->getJson('/api/v1/partner/finance/summary')->assertOk()->assertJsonPath('data.cash_flow.collected_amount', 2.255);
        $this->stats()->assertJsonPath('data.stats.collected_amount', 7.38)->assertJsonPath('data.stats.outstanding_amount', 4.965);
        $this->postJson("/api/v1/partner/slots/{$slot->id}/cancel-booking", ['refund_deposit' => true])->assertOk();
        $this->stats()->assertJsonPath('data.stats.collected_amount', 7.38)
            ->assertJsonPath('data.stats.refunded_amount', 7.38)->assertJsonPath('data.stats.day_revenue', 0);
        $this->getJson('/api/v1/partner/finance/summary?period=custom&date_from=2030-04-30&date_to=2030-05-02')
            ->assertOk()->assertJsonPath('data.cash_flow.collected_amount', 7.38)->assertJsonPath('data.cash_flow.net_collected', 0);
    }

    public function test_partial_legacy_receipts_recover_only_the_gap_and_do_not_invent_a_collection_date(): void
    {
        $slot = $this->slot(['status' => 'booked']);
        $booking = Booking::factory()->for($this->pitch)->for($this->owner->tenant)->for($slot, 'slot')->create([
            'booking_type' => 'manual', 'user_id' => null, 'paid_amount' => 5.125, 'remaining_amount' => 7.22,
            'total_price' => 12.345, 'currency' => 'KWD', 'created_at' => null,
        ]);
        $booking->payments()->create([
            'tenant_id' => $booking->tenant_id, 'amount' => 2.125, 'currency' => 'KWD', 'payment_method' => 'cash',
            'payment_type' => 'deposit', 'status' => 'completed', 'paid_at' => now()->subDays(2),
        ]);
        $this->stats()->assertJsonPath('data.stats.collected_amount', 5.125);
        foreach (['first', 'second'] as $key) {
            $this->postJson("/api/v1/partner/bookings/{$booking->id}/payments", ['amount' => '1.125', 'idempotency_key' => $key])
                ->assertCreated();
        }
        $this->assertDatabaseCount('payments', 4);
        $this->assertDatabaseHas('payments', [
            'booking_id' => $booking->id, 'amount' => 3, 'paid_at' => null, 'status' => 'completed',
        ]);
        $this->stats()->assertJsonPath('data.stats.collected_amount', 7.375);
        $this->getJson('/api/v1/partner/finance/summary')->assertOk()->assertJsonPath('data.cash_flow.collected_amount', 2.25);
    }

    public function test_read_and_day_block_do_not_create_slots_and_local_horizon_applies_to_mutations(): void
    {
        $url = "/api/v1/partner/pitches/{$this->pitch->id}/slots";
        $this->getJson($url.'?date=2030-05-01')->assertOk()->assertJsonCount(0, 'data.slots');
        $this->stats()->assertJsonCount(0, 'data.slots');
        $this->postJson($url.'/toggle-day', ['date' => '2030-05-03', 'action' => 'block'])
            ->assertOk()->assertJsonPath('affected_slots', 0);
        $this->assertDatabaseCount('pitch_slots', 0);

        $today = VenueTime::now($this->owner->tenant);
        $last = $today->copy()->addDays(59)->toDateString();
        $outside = $today->copy()->addDays(60)->toDateString();
        $this->book($this->slot(['date' => $last]))->assertCreated();
        $this->getJson($url.'?date='.$last)->assertOk()->assertJsonCount(1, 'data.slots');
        $slot = $this->slot(['date' => $outside]);
        $this->getJson($url.'?date='.$outside)->assertUnprocessable();
        $this->postJson($url.'/toggle-day', ['date' => $outside, 'action' => 'block'])->assertUnprocessable();
        $this->patchJson("/api/v1/partner/slots/{$slot->id}/toggle-block")->assertUnprocessable();
        $this->patchJson("/api/v1/partner/slots/{$slot->id}/update-price", ['manual_price' => 4])->assertUnprocessable();
        $this->book($slot)->assertUnprocessable();
        $this->assertSame('available', $slot->refresh()->status);
    }

    public function test_partner_actions_do_not_overwrite_an_in_progress_checkout(): void
    {
        $slot = $this->slot();
        $player = User::factory()->create();
        $booking = app(BookingService::class)->createOnlineBooking($slot, $player);
        $this->assertSame('pending_payment', $booking->status);
        $this->assertSame('available', $slot->refresh()->status);
        $this->assertTrue($slot->isLocked());
        $this->stats()->assertJsonPath('data.stats.available_slots', 0)
            ->assertJsonPath('data.stats.booked_value', 0)->assertJsonPath('data.stats.day_revenue', 0);

        $this->book($slot)->assertUnprocessable();
        $this->patchJson("/api/v1/partner/slots/{$slot->id}/toggle-block")->assertUnprocessable();
        $this->patchJson("/api/v1/partner/slots/{$slot->id}/update-price", ['manual_price' => 4])->assertUnprocessable();
        $this->postJson("/api/v1/partner/pitches/{$this->pitch->id}/slots/toggle-day", [
            'date' => '2030-05-03', 'action' => 'block',
        ])->assertOk()->assertJsonPath('affected_slots', 0);
        $this->assertSame($player->id, $slot->refresh()->locked_by_user_id);
    }

    public function test_online_refund_is_not_counted_as_settled_without_provider_confirmation(): void
    {
        $slot = $this->slot(['status' => 'booked']);
        $booking = Booking::factory()->for($this->pitch)->for($this->owner->tenant)->for($slot, 'slot')->create([
            'booking_type' => 'online', 'paid_amount' => 5, 'remaining_amount' => 7.345,
            'total_price' => 12.345, 'currency' => 'KWD',
        ]);
        $this->postJson("/api/v1/partner/slots/{$slot->id}/cancel-booking", ['refund_deposit' => true])->assertOk();
        $this->assertDatabaseHas('payments', [
            'booking_id' => $booking->id, 'payment_type' => 'refund', 'amount' => 5,
            'status' => 'pending', 'paid_at' => null,
        ]);
        $this->stats()->assertJsonPath('data.stats.refunded_amount', 0)
            ->assertJsonPath('data.stats.day_revenue', 5);
    }

    private function stats(): TestResponse
    {
        return $this->getJson("/api/v1/partner/pitches/{$this->pitch->id}/slots?date=2030-05-03")->assertOk();
    }

    private function book(PitchSlot $slot, array $values = []): TestResponse
    {
        return $this->postJson("/api/v1/partner/slots/{$slot->id}/manual-book", $values + [
            'customer_name' => 'Test', 'customer_phone' => '01012345678',
        ]);
    }

    private function slot(array $values = []): PitchSlot
    {
        return PitchSlot::factory()->for($this->pitch)->create($values + [
            'date' => '2030-05-03', 'start_time' => '15:00:00', 'end_time' => '16:00:00', 'manual_price' => 12.345,
        ]);
    }
}
