<?php

namespace Tests\Feature;

use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class AttendanceIntegrationTest extends TestCase
{
    use RefreshDatabase;

    private const PARTNER = '/api/v1/partner';
    private const SUMMARY = self::PARTNER.'/finance/summary?date_from=2030-01-06&date_to=2030-01-06';
    private User $owner;
    private PitchSlot $slot;
    private string $calendar;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(12, 0));
        $venue = Tenant::factory()->create([
            'status' => 'active', 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'phone' => '01000000780',
            'online_payment_mode' => 'fixed', 'online_payment_value' => 50,
        ]);
        $this->owner = User::factory()->for($venue)->create()->assignRole('tenant_owner');
        $venue->update(['owner_id' => $this->owner->id]);
        $pitch = Pitch::factory()->for($venue)->create([
            'status' => 'active', 'opening_time' => '23:00:00', 'closing_time' => '02:00:00',
            'slot_duration_minutes' => 60,
        ]);
        // Sunday operating date; actual play is Monday 00:00–01:00 in Cairo.
        $this->slot = PitchSlot::factory()->for($pitch)->create([
            'date' => '2030-01-06', 'start_time' => '00:00:00', 'end_time' => '01:00:00',
            'manual_price' => 200, 'online_price' => 200,
        ]);
        $this->calendar = self::PARTNER."/pitches/{$pitch->id}/slots?date=2030-01-06";
        Sanctum::actingAs($this->owner);
    }

    public function test_unpaid_weekly_hold_waits_until_the_pitch_closes_without_creating_a_booking(): void
    {
        $this->postJson(self::PARTNER.'/recurring-schedules', [
            'pitch_id' => $this->slot->pitch_id, 'day_of_week' => 0, 'start_time' => '00:00',
            'customer_name' => 'Weekly', 'customer_phone' => '01000000781',
        ])->assertCreated();
        $this->travelTo(now('UTC')->setDate(2030, 1, 6)->setTime(23, 59, 59)); // 01:59:59 Cairo
        $this->getJson($this->calendar)->assertOk()
            ->assertJsonPath('data.slots.0.recurring.attendance_status', 'pending')
            ->assertJsonPath('data.slots.0.recurring.attendance_deadline', '2030-01-07T02:00:00+02:00')
            ->assertJsonPath('data.stats.attendance_pending_count', 1)
            ->assertJsonPath('data.stats.outstanding_amount', 200);
        $this->getJson(self::SUMMARY)->assertOk()->assertJsonPath('data.bookings.attendance_pending_count', 1);

        $this->travel(1)->second();
        $this->getJson($this->calendar)->assertOk()
            ->assertJsonPath('data.slots.0.recurring.attendance_status', 'no_show')
            ->assertJsonPath('data.stats.no_show_count', 1)->assertJsonPath('data.stats.outstanding_amount', 0);
        $this->getJson(self::SUMMARY)->assertOk()->assertJsonPath('data.bookings.no_show_count', 1)
            ->assertJsonPath('data.bookings.attendance_pending_count', 0)
            ->assertJsonPath('data.bookings.outstanding_amount', 0)
            ->assertJsonPath('data.cash_flow.collected_amount', 0);
        $this->assertDatabaseCount('bookings', 0);
        $this->assertDatabaseCount('payments', 0);
    }

    public function test_verified_online_deposit_plus_cash_after_play_counts_as_one_attendance(): void
    {
        $id = $this->onlineBooking();
        $this->travelTo(now('UTC')->setDate(2030, 1, 6)->setTime(23, 59, 59));
        $this->getJson(self::PARTNER.'/bookings')->assertOk()
            ->assertJsonPath('data.0.attendance_deadline', '2030-01-07T02:00:00+02:00')
            ->assertJsonPath('data.0.status', 'confirmed')->assertJsonPath('data.0.attendance_status', 'pending');
        $this->postJson(self::PARTNER."/bookings/$id/payments", [
            'amount' => 150, 'idempotency_key' => 'after-play',
        ])->assertCreated()->assertJsonPath('data.0.attendance_status', 'attended')
            ->assertJsonPath('data.0.attendance_deadline', null);
        $this->travel(1)->second();
        $this->getJson(self::SUMMARY)->assertOk()->assertJsonPath('data.bookings.attended_count', 1)
            ->assertJsonPath('data.bookings.no_show_count', 0)->assertJsonPath('data.bookings.outstanding_amount', 0);
        $this->getJson($this->calendar)->assertOk()
            ->assertJsonPath('data.slots.0.booking.attendance_status', 'attended')
            ->assertJsonPath('data.stats.attended_count', 1);
    }

    public function test_retained_online_deposit_counts_as_absence_without_keeping_the_slot_reserved(): void
    {
        $this->onlineBooking();
        $this->postJson(self::PARTNER."/slots/{$this->slot->id}/cancel-booking", ['refund_deposit' => false])
            ->assertOk()->assertJsonPath('data.booking.status', 'cancelled')
            ->assertJsonPath('data.booking.attendance_status', 'no_show');
        $this->assertSame('available', $this->slot->refresh()->status);
        $this->getJson(self::SUMMARY)->assertOk()->assertJsonPath('data.bookings.retained_cancellation_count', 1)
            ->assertJsonPath('data.bookings.no_show_count', 1)->assertJsonPath('data.bookings.booking_count', 0);
        $this->assertDatabaseCount('payments', 1);
    }

    public function test_a_pending_or_posted_online_refund_is_never_a_retained_deposit(): void
    {
        $this->onlineBooking();
        $this->postJson(self::PARTNER."/slots/{$this->slot->id}/cancel-booking", ['refund_deposit' => true])
            ->assertOk()->assertJsonPath('data.booking.attendance_status', 'cancelled');
        $refund = Payment::where('payment_type', 'refund')->sole();
        $this->assertSame('pending', $refund->status);
        $this->getJson($this->calendar)->assertOk()->assertJsonPath('data.stats.no_show_count', 0)
            ->assertJsonPath('data.stats.retained_cancellation_count', 0);
        $this->confirmTransfer($refund, 'REFUND780');
        $this->getJson(self::PARTNER.'/bookings')->assertOk()->assertJsonPath('data.0.attendance_status', 'cancelled');
        $this->getJson(self::SUMMARY)->assertOk()->assertJsonPath('data.bookings.no_show_count', 0)
            ->assertJsonPath('data.bookings.retained_cancellation_count', 0);
    }

    private function onlineBooking(): int
    {
        Sanctum::actingAs(User::factory()->create()->assignRole(Role::findOrCreate('player', 'web')));
        $id = $this->postJson("/api/v1/player/slots/{$this->slot->id}/checkout")->assertCreated()->json('data.id');
        $this->postJson("/api/v1/player/bookings/$id/payment", [
            'payment_method' => 'instapay', 'transaction_id' => 'DEPOSIT780',
        ])->assertCreated();
        Sanctum::actingAs($this->owner);
        $this->getJson(self::SUMMARY)->assertOk()->assertJsonPath('data.bookings.attended_count', 0)
            ->assertJsonPath('data.bookings.attendance_pending_count', 0)->assertJsonPath('data.bookings.no_show_count', 0);
        $this->confirmTransfer(Payment::sole(), 'DEPOSIT780');

        return $id;
    }

    private function confirmTransfer(Payment $payment, string $reference): void
    {
        Sanctum::actingAs(User::factory()->create()->assignRole(Role::findOrCreate('super_admin', 'web')));
        $this->postJson("/api/v1/admin/booking-payments/{$payment->id}/confirm", ['transaction_id' => $reference])->assertOk();
        Sanctum::actingAs($this->owner);
    }
}
