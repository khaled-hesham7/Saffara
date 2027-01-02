<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\BookingMove;
use App\Models\PartnerActivity;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

final class BookingMoveTest extends TestCase
{
    use RefreshDatabase;

    private const API = '/api/v1/partner';
    private const CUSTOMER = ['customer_name' => 'محمد', 'customer_phone' => '01000000010'];
    private User $owner;
    private Pitch $pitch;
    private Pitch $other;
    private PitchSlot $source;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(10, 0));
        $venue = Tenant::factory()->create([
            'status' => 'active', 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'phone' => '01000000297',
            'online_payment_mode' => 'fixed', 'online_payment_value' => 100,
            'commission_type' => 'percentage', 'commission_rate' => 10,
        ]);
        $this->owner = User::factory()->for($venue)->create()->assignRole('tenant_owner');
        $venue->update(['owner_id' => $this->owner->id]);
        $hours = ['opening_time' => '18:00:00', 'closing_time' => '02:00:00', 'slot_duration_minutes' => 60, 'status' => 'active'];
        $this->pitch = Pitch::factory()->for($venue)->create(['name' => 'الأول'] + $hours);
        $this->other = Pitch::factory()->for($venue)->create(['name' => 'الثاني'] + $hours);
        $this->source = $this->slot($this->pitch, 18, 200);
        Sanctum::actingAs($this->owner);
    }

    public function test_transfer_reprices_the_whole_session_preserves_the_ledger_and_reprints_original_receipts(): void
    {
        $this->source->update(['status' => 'blocked_online']);
        $booking = $this->manual(60);
        $receipt = Payment::sole();
        $before = $receipt->getRawOriginal();
        $last = $this->slot($this->other, 0, 220);
        $first = $this->slot($this->other, 23, 160);
        $this->postJson(self::API."/bookings/{$booking->id}/move", [
            'slot_ids' => [$last->id, $first->id], 'expected_total' => 380, 'reason' => 'تغيير الموعد',
            'paid_amount' => 999, 'total_price' => 1,
        ])->assertOk()->assertJsonPath('data.price_difference', '180.00')->assertJsonPath('data.refund_due', '0.00')
            ->assertJsonPath('data.booking.slot_ids', [$first->id, $last->id])
            ->assertJsonPath('data.booking.id', $booking->id)->assertJsonPath('data.booking.booking_code', $booking->booking_code)
            ->assertJsonPath('data.booking.pitch_id', $this->other->id)->assertJsonPath('data.booking.paid_amount', 60)
            ->assertJsonPath('data.booking.remaining_amount', 320)->assertJsonPath('data.booking.commission_amount', 0)
            ->assertJsonPath('data.booking.attendance_deadline', '2030-01-07T02:00:00+02:00');
        $this->assertSame('blocked_online', $this->source->refresh()->status);
        $this->assertNull($this->source->booking);
        $this->assertSame($booking->id, $last->refresh()->booking->id);
        $this->assertSame('2030-01-06 23:00:00', $booking->refresh()->settles_at->utc()->toDateTimeString());
        $this->assertSame($before, Payment::sole()->getRawOriginal());
        $this->assertSame('تغيير الموعد', BookingMove::sole()->reason);
        $event = PartnerActivity::where('action', 'bookings.move')->sole();
        $this->assertSame([$this->source->id], $event->targets['previous_slot_ids']);
        $this->assertSame([$first->id, $last->id], $event->targets['slot_ids']);
        $this->getJson(self::API."/payments/{$receipt->id}/receipt")->assertOk()
            ->assertJsonPath('data.pitch_name', 'الأول')->assertJsonPath('data.total_price', '200.00')
            ->assertJsonPath('data.remaining_amount', '140.00')->assertJsonPath('data.slot_ids', [$this->source->id]);
        $this->getJson(self::API."/bookings/{$booking->id}/receipt")->assertOk()
            ->assertJsonPath('data.pitch_name', 'الثاني')->assertJsonPath('data.total_price', '380.00')
            ->assertJsonPath('data.slots.1.start_date', '2030-01-07');
        $this->postJson(self::API."/bookings/{$booking->id}/payments", ['amount' => 320, 'idempotency_key' => 'balance'])
            ->assertCreated()->assertJsonPath('data.0.attendance_status', 'attended');
    }

    public function test_partial_overlap_is_valid_and_a_failure_rolls_back_every_period(): void
    {
        $second = $this->slot($this->pitch, 19, 150);
        $third = $this->slot($this->pitch, 20, 120);
        $foreign = $this->slot(Pitch::factory()->create(), 19, 300);
        $booking = $this->manual(150, [$this->source->id, $second->id]);
        $url = self::API."/bookings/{$booking->id}/move";
        $this->postJson($url, ['slot_ids' => [$foreign->id]])->assertNotFound();
        $this->postJson($url, ['slot_ids' => [$third->id, $third->id]])->assertUnprocessable();
        $this->postJson($url, ['slot_ids' => [$this->source->id, $third->id]])->assertUnprocessable();
        $this->postJson($url, ['slot_ids' => [$second->id, $third->id], 'expected_total' => 100])->assertConflict();
        $third->update(['status' => 'blocked_manual']);
        $this->postJson($url, ['slot_ids' => [$second->id, $third->id]])->assertUnprocessable();
        $this->assertDatabaseCount('booking_moves', 0);
        $this->assertSame([$this->source->id, $second->id], $booking->periods->modelKeys());
        $this->assertSame('booked', $this->source->refresh()->status);
        $third->update(['status' => 'available']);
        $data = ['slot_ids' => [$second->id, $third->id]];
        $this->postJson($url, $data)->assertOk()->assertJsonPath('data.price_difference', '-80.00')
            ->assertJsonPath('data.remaining_amount', '120.00');
        $this->postJson($url, $data)->assertUnprocessable();
        $this->assertSame('available', $this->source->refresh()->status);
        $this->assertSame('booked', $second->refresh()->status);
        $this->assertDatabaseCount('booking_moves', 1);
        $this->assertDatabaseCount('payments', 1);
    }

    public function test_move_and_refund_require_a_live_shift_and_distinct_delegated_permissions(): void
    {
        $booking = $this->manual(200);
        $target = $this->slot($this->pitch, 20, 125);
        $staff = User::factory()->for($this->owner->tenant)->create()->assignRole('tenant_staff');
        $staff->givePermissionTo('shifts.self');
        Sanctum::actingAs($staff);
        $url = self::API."/bookings/{$booking->id}/move";
        $data = ['slot_ids' => [$target->id]];
        $this->postJson($url, $data)->assertForbidden();
        $staff->givePermissionTo('bookings.move');
        $this->postJson($url, $data)->assertConflict()->assertJsonPath('code', 'shift_required');
        $shift = $this->postJson(self::API.'/shifts')->assertCreated()->json('data.id');
        $this->postJson($url, $data)->assertConflict()->assertJsonPath('data.cash_refund', '75.00');
        $this->postJson($url, $data + ['refund_excess' => 74])->assertConflict();
        $this->postJson($url, $data + ['refund_excess' => 75])->assertForbidden();
        $this->assertSame('booked', $this->source->refresh()->status);
        $this->assertDatabaseCount('payments', 1);
        $staff->givePermissionTo('bookings.cancel');
        $this->postJson($url, $data + ['refund_excess' => 75])->assertOk()
            ->assertJsonPath('data.refunds.0.status', 'completed')->assertJsonPath('data.booking.paid_amount', 125)
            ->assertJsonPath('data.booking.created_by_actor.id', $this->owner->id);
        $refund = Payment::where('payment_type', 'refund')->sole();
        $this->assertSame($staff->id, $refund->created_by_user_id);
        $this->assertSame($shift, $refund->shift_id);
        $this->assertSame($staff->id, BookingMove::sole()->actor['id']);
        $this->assertSame($shift, PartnerActivity::where('action', 'bookings.move')->sole()->shift_id);
        Sanctum::actingAs($this->owner);
        $this->getJson(self::API."/bookings/{$booking->id}/receipt")->assertOk()
            ->assertJsonPath('data.paid_amount', '200.00')->assertJsonPath('data.refunded_amount', '75.00')
            ->assertJsonPath('data.net_paid_amount', '125.00');
        $this->postJson(self::API."/slots/{$target->id}/cancel-booking", ['refund_deposit' => false])
            ->assertOk()->assertJsonPath('data.booking.attendance_status', 'no_show');
    }

    public function test_started_and_cancelled_bookings_cannot_be_moved(): void
    {
        $target = $this->slot($this->other, 23, 300);
        $second = $this->slot($this->pitch, 19, 150);
        $cancelled = $this->manual(25);
        $this->postJson(self::API."/slots/{$this->source->id}/cancel-booking", ['refund_deposit' => true])->assertOk();
        $this->postJson(self::API."/bookings/{$cancelled->id}/move", ['slot_ids' => [$target->id]])->assertConflict();
        $id = $this->manual(0, [$this->source->id, $second->id])->id;
        $this->travelTo(now('UTC')->setDate(2030, 1, 6)->setTime(16, 0));
        $this->postJson(self::API."/bookings/$id/move", ['slot_ids' => [$target->id]])->assertUnprocessable();
        $this->assertDatabaseCount('booking_moves', 0);
        $this->assertSame('available', $target->refresh()->status);
        $this->assertSame('booked', $second->refresh()->status);
    }

    public function test_three_decimal_cash_adjustment_is_not_recollected_or_refunded_twice(): void
    {
        $this->owner->tenant->update(['currency' => 'KWD', 'country_code' => 'KW', 'timezone' => 'Asia/Kuwait']);
        $booking = $this->manual(20);
        $target = $this->slot($this->pitch, 19, 12);
        $target->update(['manual_price' => '12.345']);
        $url = self::API."/bookings/{$booking->id}";
        $adjustment = $this->postJson("$url/move", ['slot_ids' => [$target->id], 'refund_excess' => '7.655'])
            ->assertOk()->assertJsonPath('data.price_difference', '-187.655')
            ->assertJsonPath('data.cash_refund', '7.655')->json('data.refunds.0.id');
        $this->postJson("$url/move", ['slot_ids' => [$this->source->id]])->assertOk()
            ->assertJsonPath('data.previous_paid', '12.345')->assertJsonPath('data.remaining_amount', '187.655');
        $this->postJson("$url/payments", ['amount' => '2.555', 'idempotency_key' => 'three-decimals'])->assertCreated();
        $this->postJson(self::API."/slots/{$this->source->id}/cancel-booking", ['refund_deposit' => true])->assertOk();
        $this->assertDatabaseCount('payments', 4);
        $this->getJson(self::API."/payments/$adjustment/receipt")->assertOk()
            ->assertJsonPath('data.paid_amount', '20.000')->assertJsonPath('data.net_paid_amount', '12.345')
            ->assertJsonPath('data.refunded_amount', '7.655')->assertJsonPath('data.total_price', '12.345');
        $this->getJson("$url/receipt")->assertOk()->assertJsonPath('data.paid_amount', '22.555')
            ->assertJsonPath('data.refunded_amount', '22.555')->assertJsonPath('data.net_paid_amount', '0.000');
    }

    public function test_discount_splits_cash_and_online_and_later_cancellation_refunds_only_the_rest(): void
    {
        $booking = $this->online();
        $this->postJson(self::API."/bookings/{$booking->id}/payments", ['amount' => 70, 'idempotency_key' => 'cash'])->assertCreated();
        $target = $this->slot($this->other, 20, 300, 80);
        $this->postJson(self::API."/bookings/{$booking->id}/move", [
            'slot_ids' => [$target->id], 'refund_excess' => 90,
        ])->assertOk()->assertJsonPath('data.cash_refund', '70.00')->assertJsonPath('data.online_refund', '20.00')
            ->assertJsonPath('data.booking.commission_amount', 8)->assertJsonPath('data.booking.paid_amount', 80)
            ->assertJsonPath('data.refunds.1.status', 'pending');
        $refund = Payment::where('status', 'pending')->sole();
        $this->confirm($refund, 'MOVEADJUSTMENT009');
        $this->getJson(self::API."/bookings/{$booking->id}/receipt")->assertOk()
            ->assertJsonPath('data.paid_amount', '170.00')->assertJsonPath('data.net_paid_amount', '80.00');
        $this->postJson(self::API."/slots/{$target->id}/cancel-booking", ['refund_deposit' => true])
            ->assertOk()->assertJsonPath('data.booking.attendance_status', 'cancelled');
        $refund = Payment::where('status', 'pending')->sole();
        $this->assertSame('80.000', $refund->amount);
        $this->assertSame('instapay', $refund->payment_method);
        $this->confirm($refund, 'MOVECANCEL009');
        $this->getJson(self::API."/bookings/{$booking->id}/receipt")->assertOk()
            ->assertJsonPath('data.refunded_amount', '170.00')->assertJsonPath('data.net_paid_amount', '0.00');
    }

    public function test_a_new_commission_must_be_funded_by_an_actual_online_receipt_not_cash(): void
    {
        $booking = $this->online();
        $target = $this->slot($this->other, 21, 200, 1200);
        $this->postJson(self::API."/bookings/{$booking->id}/payments", ['amount' => 100, 'idempotency_key' => 'cash'])->assertCreated();
        $url = self::API."/bookings/{$booking->id}/move";
        $this->postJson($url, ['slot_ids' => [$target->id]])->assertConflict();
        $this->assertSame('booked', $this->source->refresh()->status);
        $target->update(['online_price' => 300]);
        $this->postJson($url, ['slot_ids' => [$target->id]])->assertOk()
            ->assertJsonPath('data.booking.commission_amount', 30)->assertJsonPath('data.booking.paid_amount', 200)
            ->assertJsonPath('data.booking.deposit_amount', 100)->assertJsonPath('data.remaining_amount', '100.00');
        $this->assertDatabaseCount('payments', 2);
    }

    public function test_delayed_transfer_adjustment_freezes_booking_and_ledger_at_approval_not_request(): void
    {
        $booking = $this->online();
        $url = self::API."/bookings/{$booking->id}";
        $cheaper = $this->slot($this->other, 20, 50);
        $more = $this->slot($this->pitch, 21, 130);
        $moveId = $this->postJson("$url/move", ['slot_ids' => [$cheaper->id], 'refund_excess' => 50])
            ->assertOk()->assertJsonMissingPath('data.booking.user')->json('data.id');
        $refund = Payment::where('status', 'pending')->sole();
        $this->postJson("$url/move", ['slot_ids' => [$more->id]])->assertOk()
            ->assertJsonPath('data.remaining_amount', '80.00');
        // Same clock second: IDs alone put the pending refund before this cash collection.
        $cashId = $this->postJson("$url/payments", ['amount' => 10, 'idempotency_key' => 'before-review'])
            ->assertCreated()->json('data.0.id');
        Sanctum::actingAs($booking->user);
        $this->getJson("/api/v1/player/bookings/{$booking->id}")->assertOk()
            ->assertJsonPath('data.payments.1.booking_move_id', $moveId)
            ->assertJsonPath('data.payments.1.refund_kind', 'price_difference')
            ->assertJsonMissingPath('data.payments.1.recorded_by_actor')->assertJsonMissingPath('data.payments.1.payload');
        Sanctum::actingAs(User::factory()->create()->assignRole(Role::findOrCreate('super_admin', 'web')));
        $this->getJson('/api/v1/admin/booking-payments')->assertOk()->assertJsonPath('data.0.booking_move_id', $moveId)
            ->assertJsonPath('data.0.refund_kind', 'price_difference');
        $this->confirm($refund, 'MOVEAFTERCHANGE009');
        $this->postJson("$url/move", ['slot_ids' => [$this->source->id]])->assertOk();
        $this->postJson("$url/payments", ['amount' => 30, 'idempotency_key' => 'after-review'])->assertCreated();
        $this->getJson(self::API."/payments/{$refund->id}/receipt")->assertOk()
            ->assertJsonPath('data.slot_ids', [$more->id])->assertJsonPath('data.total_price', '130.00')
            ->assertJsonPath('data.paid_amount', '110.00')->assertJsonPath('data.refunded_amount', '50.00')
            ->assertJsonPath('data.net_paid_amount', '60.00')->assertJsonPath('data.remaining_amount', '70.00');
        $this->getJson(self::API."/payments/$cashId/receipt")->assertOk()
            ->assertJsonPath('data.slot_ids', [$more->id])->assertJsonPath('data.refunded_amount', '0.00')
            ->assertJsonPath('data.paid_amount', '110.00')->assertJsonPath('data.remaining_amount', '70.00');
    }

    public function test_one_paid_week_moves_out_of_the_series_without_reclaiming_its_original_slot(): void
    {
        $otherWeek = $this->slot($this->pitch, 18, 200, date: '2030-01-13');
        $target = $this->slot($this->other, 23, 300);
        $schedule = $this->postJson(self::API.'/recurring-schedules', self::CUSTOMER + [
            'pitch_id' => $this->pitch->id, 'day_of_week' => 0, 'start_time' => '18:00',
        ])->assertCreated()->json('data.id');
        $id = $this->postJson(self::API."/recurring-schedules/$schedule/payments", [
            'idempotency_key' => 'week', 'items' => [['date' => '2030-01-06', 'amount' => 60]],
        ])->assertCreated()->json('data.0.booking_id');
        $this->postJson(self::API."/bookings/$id/move", ['slot_ids' => [$target->id]])->assertOk()
            ->assertJsonPath('data.booking.paid_amount', 60)->assertJsonPath('data.remaining_amount', '240.00');
        $this->assertNull(Booking::findOrFail($id)->recurring_schedule_id);
        $this->assertDatabaseHas('recurring_schedule_exceptions', ['recurring_schedule_id' => $schedule, 'date' => '2030-01-06']);
        $this->assertSame('available', $this->source->refresh()->status);
        $this->assertSame($schedule, $otherWeek->refresh()->recurring_schedule_id);
        $this->assertSame($id, $target->refresh()->booking->id);
    }

    private function slot(Pitch $pitch, int $hour, int $manual, ?int $online = null, string $date = '2030-01-06'): PitchSlot
    {
        return PitchSlot::factory()->for($pitch)->create([
            'date' => $date, 'start_time' => sprintf('%02d:00:00', $hour), 'end_time' => sprintf('%02d:00:00', ($hour + 1) % 24),
            'manual_price' => $manual, 'online_price' => $online ?? $manual,
        ]);
    }

    private function manual(int $amount, ?array $ids = null): Booking
    {
        $id = $this->postJson(self::API."/slots/{$this->source->id}/manual-book", self::CUSTOMER + [
            'deposit_amount' => $amount, 'slot_ids' => $ids ?? [$this->source->id],
        ])->assertCreated()->json('data.booking.id');

        return Booking::findOrFail($id);
    }

    private function online(): Booking
    {
        Sanctum::actingAs(User::factory()->create()->assignRole(Role::findOrCreate('player', 'web')));
        $id = $this->postJson("/api/v1/player/slots/{$this->source->id}/checkout")->assertCreated()->json('data.id');
        $this->postJson("/api/v1/player/bookings/$id/payment", [
            'payment_method' => 'instapay', 'transaction_id' => 'MOVEPAY009',
        ])->assertCreated();
        $this->confirm(Payment::sole(), 'MOVEPAY009');

        return Booking::findOrFail($id);
    }

    private function confirm(Payment $payment, string $reference): void
    {
        Sanctum::actingAs(User::factory()->create()->assignRole(Role::findOrCreate('super_admin', 'web')));
        $this->postJson("/api/v1/admin/booking-payments/{$payment->id}/confirm", ['transaction_id' => $reference])->assertOk();
        Sanctum::actingAs($this->owner);
    }
}
