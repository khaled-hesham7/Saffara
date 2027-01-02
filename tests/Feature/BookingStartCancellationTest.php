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

class BookingStartCancellationTest extends TestCase
{
    use RefreshDatabase;

    private const CUSTOMER = ['customer_name' => 'نور', 'customer_phone' => '01000000005'];
    private const PARTNER = '/api/v1/partner';
    private User $owner;
    private PitchSlot $first;
    private PitchSlot $last;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 6)->setTime(18, 0));
        $venue = Tenant::factory()->create([
            'status' => 'active', 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'phone' => '01000000230',
            'online_payment_mode' => 'percentage', 'online_payment_value' => 25,
            'commission_type' => 'percentage', 'commission_rate' => 10,
        ]);
        $this->owner = User::factory()->for($venue)->create()->assignRole('tenant_owner');
        $venue->update(['owner_id' => $this->owner->id]);
        $pitch = Pitch::factory()->for($venue)->create([
            'status' => 'active', 'opening_time' => '23:00:00', 'closing_time' => '01:00:00',
            'slot_duration_minutes' => 60,
        ]);
        $slots = PitchSlot::factory()->for($pitch);
        $terms = ['date' => '2030-01-06', 'manual_price' => 200, 'online_price' => 200];
        // Midnight has the smaller ID but belongs to the next calendar day.
        $this->last = $slots->create($terms + ['start_time' => '00:00:00', 'end_time' => '01:00:00']);
        $this->first = $slots->create($terms + ['start_time' => '23:00:00', 'end_time' => '00:00:00']);
        Sanctum::actingAs($this->owner);
    }

    public function test_neither_owner_nor_on_duty_manager_can_cancel_or_refund_from_first_second_even_via_later_slot(): void
    {
        $id = $this->postJson(self::PARTNER."/slots/{$this->last->id}/manual-book", self::CUSTOMER + [
            'slot_ids' => [$this->last->id, $this->first->id], 'deposit_amount' => 100,
        ])->assertCreated()->assertJsonPath('data.booking.pitch_slot_id', $this->first->id)->json('data.booking.id');
        $manager = User::factory()->for($this->owner->tenant)->create()->assignRole('tenant_staff')
            ->givePermissionTo(['shifts.manage', 'bookings.cancel']);
        Sanctum::actingAs($manager);
        $this->postJson(self::PARTNER.'/shifts')->assertCreated();

        $this->travelTo(now('Africa/Cairo')->setTime(23, 0)->utc());
        foreach ([$manager, $this->owner] as $operator) {
            Sanctum::actingAs($operator);
            $this->postJson(self::PARTNER."/slots/{$this->first->id}/cancel-booking", ['refund_deposit' => true])
                ->assertUnprocessable();
            foreach ([true, false] as $refund) {
                $this->postJson(self::PARTNER."/slots/{$this->last->id}/cancel-booking", ['refund_deposit' => $refund])
                    ->assertUnprocessable();
            }
        }
        $this->assertDatabaseHas('bookings', [
            'id' => $id, 'paid_amount' => 100, 'remaining_amount' => 300, 'cancelled_at' => null, 'cancelled_by_actor' => null,
        ]);
        $this->assertSame(2, PitchSlot::where('status', 'booked')->count());
        $this->assertDatabaseCount('payments', 1);
        $this->assertDatabaseHas('payments', ['booking_id' => $id, 'payment_type' => 'deposit', 'amount' => 100]);
        $this->assertDatabaseMissing('partner_actions', ['action' => 'slot.cancel_booking']);
    }

    public function test_full_cash_refund_is_still_possible_one_second_before_a_midnight_start(): void
    {
        $slot = self::PARTNER."/slots/{$this->last->id}";
        $id = $this->postJson("$slot/manual-book", self::CUSTOMER + ['deposit_amount' => 200])
            ->assertCreated()->json('data.booking.id');
        $this->travelTo(now('Africa/Cairo')->setTime(23, 59, 59)->utc());
        $this->postJson("$slot/cancel-booking", ['refund_deposit' => true])
            ->assertOk()->assertJsonPath('data.booking.status', 'cancelled');
        $this->assertDatabaseHas('payments', [
            'booking_id' => $id, 'payment_type' => 'refund', 'status' => 'completed', 'amount' => 200,
        ]);
        $this->assertSame('available', $this->last->refresh()->status);
    }

    public function test_a_paid_week_cannot_be_released_or_refunded_once_play_starts(): void
    {
        $url = self::PARTNER.'/recurring-schedules';
        $schedule = $this->postJson($url, self::CUSTOMER + [
            'pitch_id' => $this->first->pitch_id, 'day_of_week' => 0, 'start_time' => '23:00',
        ])->assertCreated()->json('data.id');
        $this->postJson("$url/$schedule/payments", [
            'idempotency_key' => 'weekly-deposit', 'items' => [['date' => '2030-01-06', 'amount' => 50]],
        ])->assertCreated();
        $this->travelTo(now('Africa/Cairo')->setTime(23, 15)->utc());
        $this->postJson("$url/$schedule/release-date", ['date' => '2030-01-06'])->assertUnprocessable();
        $this->postJson(self::PARTNER."/slots/{$this->first->id}/cancel-booking", ['refund_deposit' => true])
            ->assertUnprocessable();
        $this->assertDatabaseCount('recurring_schedule_exceptions', 0);
        $this->assertDatabaseHas('pitch_slots', [
            'id' => $this->first->id, 'recurring_schedule_id' => $schedule, 'status' => 'booked',
        ]);
        $this->assertDatabaseMissing('payments', ['payment_type' => 'refund']);
    }

    public function test_a_confirmed_online_booking_cannot_be_cancelled_by_either_party_at_midnight_start(): void
    {
        $player = User::factory()->create()->assignRole(Role::findOrCreate('player', 'web'));
        $admin = User::factory()->create()->assignRole(Role::findOrCreate('super_admin', 'web'));
        Sanctum::actingAs($player);
        $id = $this->postJson("/api/v1/player/slots/{$this->last->id}/checkout")->assertCreated()->json('data.id');
        $proof = ['payment_method' => 'instapay', 'transaction_id' => 'ONLINE-MIDNIGHT'];
        $this->postJson("/api/v1/player/bookings/$id/payment", $proof)->assertCreated();
        $payment = Payment::sole();
        Sanctum::actingAs($admin);
        $this->postJson("/api/v1/admin/booking-payments/{$payment->id}/confirm", $proof)
            ->assertOk()->assertJsonPath('data.booking_status', 'confirmed');

        $this->travelTo(now('Africa/Cairo')->addDay()->startOfDay()->utc());
        Sanctum::actingAs($player);
        $this->postJson("/api/v1/player/bookings/$id/cancel")->assertConflict();
        Sanctum::actingAs($this->owner);
        $this->postJson(self::PARTNER."/slots/{$this->last->id}/cancel-booking", ['refund_deposit' => true])
            ->assertUnprocessable();
        $this->assertDatabaseHas('bookings', ['id' => $id, 'paid_amount' => 50, 'cancelled_at' => null]);
        $this->assertSame('booked', $this->last->refresh()->status);
        $this->assertDatabaseCount('payments', 1);
    }
}
