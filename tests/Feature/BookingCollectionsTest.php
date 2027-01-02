<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\RecurringSchedule;
use App\Models\Tenant;
use App\Models\User;
use App\Services\BookingService;
use App\Services\RecurringScheduleService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BookingCollectionsTest extends TestCase
{
    use RefreshDatabase;

    private Tenant $venue;
    private Pitch $pitch;
    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(21, 30));
        $this->venue = Tenant::factory()->create([
            'status' => 'active', 'phone' => '01000000001', 'country_code' => 'KW',
            'currency' => 'KWD', 'timezone' => 'Asia/Kuwait',
        ]);
        $this->pitch = Pitch::factory()->for($this->venue)->create([
            'status' => 'active', 'opening_time' => '12:00:00', 'closing_time' => '19:00:00', 'slot_duration_minutes' => 60,
        ]);
        $this->owner = User::factory()->for($this->venue)->create()->assignRole('tenant_owner');
        Sanctum::actingAs($this->owner);
    }

    public function test_weekly_holds_are_manual_and_advance_cash_is_optional_for_each_week(): void
    {
        $first = $this->slot('2030-01-06');
        $second = $this->slot('2030-01-13');
        $originalOnlinePrice = $first->online_price;
        $url = '/api/v1/partner/recurring-schedules';
        $data = [
            'pitch_id' => $this->pitch->id, 'day_of_week' => 0, 'start_time' => '14:00',
            'customer_name' => 'Regular', 'customer_phone' => '01000000005',
        ];
        $staff = User::factory()->for($this->venue)->create()->assignRole('tenant_staff');
        Sanctum::actingAs($staff);
        $this->postJson($url, $data)->assertForbidden();
        $staff->givePermissionTo(['recurring.create', 'shifts.self']);
        $this->postJson('/api/v1/partner/shifts')->assertCreated();
        $this->postJson($url, $data + ['booking_type' => 'online'])->assertUnprocessable();
        $id = $this->postJson($url, $data)->assertCreated()->assertJsonPath('data.booking_type', 'manual')->json('data.id');
        $this->assertDatabaseCount('payments', 0);
        $this->assertDatabaseCount('bookings', 0);
        $this->assertSame('booked', $first->refresh()->status);
        $this->assertSame('booked', $second->refresh()->status);
        Sanctum::actingAs($this->owner);
        $calendar = "/api/v1/partner/pitches/{$this->pitch->id}/slots?date=2030-01-13";
        $summary = '/api/v1/partner/finance/summary?period=custom&date_from=2030-01-13&date_to=2030-01-13';
        $this->getJson($calendar)->assertOk()->assertJsonPath('data.stats.booked_value', 12.345)
            ->assertJsonPath('data.stats.outstanding_amount', 12.345)->assertJsonPath('data.stats.collected_amount', 0);
        $this->getJson($summary)->assertOk()->assertJsonPath('data.bookings.outstanding_amount', 12.345);
        $this->postJson("$url/$id/payments", [
            'idempotency_key' => 'optional', 'items' => [['date' => '2030-01-13', 'amount' => '0.500']],
        ])->assertCreated();
        $this->getJson($calendar)->assertOk()->assertJsonPath('data.stats.booked_value', 12.345)
            ->assertJsonPath('data.stats.outstanding_amount', 11.845)->assertJsonPath('data.stats.collected_amount', 0.5);
        $this->getJson($summary)->assertOk()->assertJsonPath('data.bookings.outstanding_amount', 11.845);
        $this->assertDatabaseHas('bookings', [
            'pitch_slot_id' => $second->id, 'paid_amount' => 0.5, 'commission_amount' => 0, 'booking_type' => 'manual',
        ]);
        $this->assertNull($first->booking);
        $this->postJson("$url/$id/release-date", ['date' => '2030-01-06'])->assertOk();
        $this->assertSame($originalOnlinePrice, $first->refresh()->online_price);
    }

    public function test_only_authorized_staff_can_collect_and_replays_do_not_charge_twice(): void
    {
        $booking = $this->manualBooking();
        $url = "/api/v1/partner/bookings/{$booking->id}/payments";
        $request = ['idempotency_key' => 'balance-1', 'amount' => '3.125', 'payment_method' => 'cash'];
        $staff = User::factory()->for($this->venue)->create()->assignRole('tenant_staff');
        Sanctum::actingAs($staff);
        $this->postJson($url, $request)->assertForbidden();
        $staff->givePermissionTo(['bookings.collect', 'shifts.self']);
        $this->getJson('/api/v1/partner/finance/summary')->assertForbidden();
        $shift = $this->postJson('/api/v1/partner/shifts')->assertCreated()->json('data.id');

        $payment = $this->postJson($url, $request)->assertCreated()->assertJsonPath('replayed', false)
            ->assertJsonPath('data.0.paid_amount', '5.125')->assertJsonPath('data.0.remaining_amount', '7.220')
            ->assertJsonPath('data.0.shift_id', $shift)->json('data.0.id');
        $this->assertDatabaseHas('payments', [
            'id' => $payment, 'booking_id' => $booking->id, 'created_by_user_id' => $staff->id,
            'payment_type' => 'remaining', 'payment_method' => 'cash', 'status' => 'completed', 'amount' => 3.125,
        ]);
        $this->postJson($url, $request)->assertOk()->assertJsonPath('replayed', true)->assertJsonPath('data.0.id', $payment);
        $this->postJson($url, ['amount' => '1.000'] + $request)->assertConflict();
        $this->postJson($url, ['idempotency_key' => 'excess', 'amount' => '7.221'])->assertUnprocessable();
        $this->postJson($url, ['idempotency_key' => 'final', 'amount' => '7.220'])->assertCreated()
            ->assertJsonPath('data.0.remaining_amount', '0.000');
        $this->getJson("/api/v1/partner/shifts/$shift")->assertOk()->assertJsonPath('data.expected_cash', 10.345);
        $this->assertDatabaseCount('payments', 3); // Owner's initial deposit plus the two staff receipts.
        $this->assertDatabaseHas('bookings', ['id' => $booking->id, 'paid_amount' => 12.345, 'remaining_amount' => 0]);
    }

    public function test_permission_and_tenant_checks_cover_both_targets_before_any_money_moves(): void
    {
        $booking = $this->manualBooking();
        $schedule = $this->schedule();
        $single = "/api/v1/partner/bookings/{$booking->id}/payments";
        $recurring = "/api/v1/partner/recurring-schedules/{$schedule->id}/payments";
        $week = ['idempotency_key' => 'week', 'items' => [['date' => '2030-01-06', 'amount' => 1]]];
        $staff = User::factory()->for($this->venue)->create()->assignRole('tenant_staff');
        $staff->givePermissionTo('bookings.manual_create');
        Sanctum::actingAs($staff);
        $this->postJson($recurring, $week)->assertForbidden();
        $this->postJson($single, ['idempotency_key' => 'extra', 'amount' => 1])->assertForbidden();

        $other = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000003']);
        Sanctum::actingAs(User::factory()->for($other)->create()->assignRole('tenant_owner'));
        $this->postJson($single, ['idempotency_key' => 'extra', 'amount' => 1])->assertNotFound();
        $this->postJson($recurring, $week)->assertNotFound();
        $this->assertDatabaseCount('payments', 1);
        $this->assertDatabaseCount('bookings', 1);
    }

    public function test_invalid_or_non_cash_requests_are_rejected_without_touching_the_balance(): void
    {
        $booking = $this->manualBooking();
        $url = "/api/v1/partner/bookings/{$booking->id}/payments";
        $this->postJson($url, ['amount' => 1])->assertUnprocessable();
        foreach ([['amount' => 0], ['amount' => -1], ['amount' => '1.0001'], ['payment_method' => 'online_gateway']] as $data) {
            $this->postJson($url, $data + ['idempotency_key' => 'invalid', 'amount' => 1])->assertUnprocessable();
        }
        $this->assertDatabaseCount('payments', 1);
        $this->assertDatabaseHas('bookings', ['id' => $booking->id, 'paid_amount' => 2, 'remaining_amount' => 10.345]);
    }

    public function test_batch_materializes_only_requested_weeks_and_reuses_the_same_booking_for_top_ups(): void
    {
        $schedule = $this->schedule();
        $url = "/api/v1/partner/recurring-schedules/{$schedule->id}/payments";
        $shift = $this->postJson('/api/v1/partner/shifts')->assertCreated()->json('data.id');
        $items = [['date' => '2030-01-06', 'amount' => '3.125'], ['date' => '2030-01-13', 'amount' => '12.345']];
        $this->assertDatabaseCount('bookings', 0);
        $data = $this->postJson($url, ['idempotency_key' => 'weekly', 'items' => $items])
            ->assertCreated()->assertJsonCount(2, 'data')->assertJsonPath('data.0.date', '2030-01-06')
            ->assertJsonPath('data.0.remaining_amount', '9.220')->assertJsonPath('data.1.remaining_amount', '0.000')
            ->json('data');
        $this->postJson($url, ['idempotency_key' => 'weekly', 'items' => array_reverse($items)])
            ->assertOk()->assertJsonPath('replayed', true)->assertJsonPath('data', $data);
        $this->postJson($url, ['idempotency_key' => 'weekly', 'items' => [$items[0]]])->assertConflict();
        foreach (['deposit', 'full'] as $i => $type) {
            $this->assertDatabaseHas('payments', [
                'id' => $data[$i]['id'], 'shift_id' => $shift, 'payment_type' => $type,
                'booking_id' => $data[$i]['booking_id'], 'amount' => $items[$i]['amount'],
            ]);
            $this->assertDatabaseHas('bookings', [
                'id' => $data[$i]['booking_id'], 'recurring_schedule_id' => $schedule->id, 'total_price' => 12.345,
            ]);
        }
        $this->postJson($url, [
            'idempotency_key' => 'top-up', 'items' => [['date' => '2030-01-06', 'amount' => '9.220']],
        ])->assertCreated()->assertJsonPath('data.0.booking_id', $data[0]['booking_id'])
            ->assertJsonPath('data.0.remaining_amount', '0.000');
        $this->assertDatabaseCount('bookings', 2);
        $this->assertDatabaseCount('payments', 3);
        $this->getJson("/api/v1/partner/shifts/$shift")->assertOk()->assertJsonPath('data.expected_cash', 24.69);
    }

    public function test_duplicate_missing_or_overpaid_week_rolls_back_the_entire_batch(): void
    {
        $schedule = $this->schedule();
        $url = "/api/v1/partner/recurring-schedules/{$schedule->id}/payments";
        $first = ['date' => '2030-01-06', 'amount' => '1.125'];
        $this->postJson("/api/v1/partner/recurring-schedules/{$schedule->id}/release-date", ['date' => '2030-01-20'])
            ->assertOk();
        foreach ([$first, ['date' => '2030-01-13', 'amount' => '12.346'], ['date' => '2030-01-20', 'amount' => 1]] as $second) {
            $this->postJson($url, ['idempotency_key' => 'batch', 'items' => [$first, $second]])->assertUnprocessable();
            $this->assertDatabaseCount('bookings', 0);
            $this->assertDatabaseCount('payments', 0);
        }
        $this->postJson($url, ['idempotency_key' => 'batch', 'items' => [$first]])->assertCreated();
        $this->postJson($url, [
            'idempotency_key' => 'new-batch', 'items' => [$first, ['date' => '2030-01-20', 'amount' => 1]],
        ])->assertUnprocessable();
        $this->assertDatabaseCount('payments', 1);
        $this->assertDatabaseHas('bookings', ['paid_amount' => 1.125, 'remaining_amount' => 11.22]);
    }

    public function test_paid_week_must_be_cancelled_not_released_and_is_never_recreated_by_sync(): void
    {
        $schedule = $this->schedule();
        $url = "/api/v1/partner/recurring-schedules/{$schedule->id}";
        $shift = $this->postJson('/api/v1/partner/shifts')->assertCreated()->json('data.id');
        $items = [['date' => '2030-01-06', 'amount' => '5.125']];
        $bookingId = $this->postJson($url.'/payments', ['idempotency_key' => 'week', 'items' => $items])
            ->assertCreated()->json('data.0.booking_id');
        $slot = Booking::findOrFail($bookingId)->slot;
        $this->postJson($url.'/release-date', ['date' => '2030-01-06'])->assertUnprocessable();
        $this->assertDatabaseMissing('recurring_schedule_exceptions', ['recurring_schedule_id' => $schedule->id, 'date' => '2030-01-06']);
        $this->postJson("/api/v1/partner/slots/{$slot->id}/cancel-booking", ['refund_deposit' => true])
            ->assertOk()->assertJsonPath('data.slot.status', 'available');
        $this->assertDatabaseHas('payments', [
            'booking_id' => $bookingId, 'payment_type' => 'refund', 'status' => 'completed', 'amount' => 5.125, 'shift_id' => $shift,
        ]);
        $this->assertDatabaseHas('recurring_schedule_exceptions', ['recurring_schedule_id' => $schedule->id, 'date' => '2030-01-06']);
        app(RecurringScheduleService::class)->applyScheduleToUpcomingSlots($schedule);
        $this->assertDatabaseHas('pitch_slots', ['id' => $slot->id, 'status' => 'available', 'is_recurring' => false, 'recurring_schedule_id' => null]);
        $this->assertSame(2, $schedule->slots()->where('status', 'booked')->count());
        $this->postJson($url.'/payments', ['idempotency_key' => 'again', 'items' => $items])->assertUnprocessable();
        $this->postJson("/api/v1/partner/bookings/$bookingId/payments", ['idempotency_key' => 'retry', 'amount' => 1])->assertConflict();
        $this->getJson("/api/v1/partner/shifts/$shift")->assertOk()->assertJsonPath('data.expected_cash', 0);
        $this->assertDatabaseCount('payments', 2);
    }

    private function manualBooking(): Booking
    {
        return app(BookingService::class)->createManualBooking(
            $this->slot('2030-01-07'), 'Visitor', '01000000007', 2, $this->owner
        );
    }

    private function schedule(): RecurringSchedule
    {
        foreach (['2030-01-06', '2030-01-13', '2030-01-20'] as $date) {
            $this->slot($date);
        }

        return app(RecurringScheduleService::class)->createRecurringSchedule($this->venue, $this->pitch, [
            'day_of_week' => 0, 'start_time' => '14:00', 'customer_name' => 'Regular', 'customer_phone' => '01000000005',
        ]);
    }

    private function slot(string $date): PitchSlot
    {
        return PitchSlot::factory()->for($this->pitch)->create([
            'date' => $date, 'start_time' => '14:00:00', 'end_time' => '15:00:00', 'manual_price' => 12.345,
        ]);
    }
}
