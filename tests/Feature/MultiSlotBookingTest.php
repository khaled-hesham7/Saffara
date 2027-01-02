<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class MultiSlotBookingTest extends TestCase
{
    use RefreshDatabase;

    private const CUSTOMER = ['customer_name' => 'Regular', 'customer_phone' => '01000000005'];
    private const DATE = '2030-01-06';

    private User $owner;
    private User $player;
    private Pitch $pitch;
    private PitchSlot $first;
    private PitchSlot $middle;
    private PitchSlot $last;
    private array $ids;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 6)->setTime(10, 0));
        $tenant = Tenant::factory()->create([
            'status' => 'active', 'timezone' => 'Africa/Cairo', 'phone' => '01000000009',
            'online_payment_mode' => 'fixed', 'online_payment_value' => 40,
            'commission_type' => 'fixed', 'commission_rate' => 30,
        ]);
        $this->owner = User::factory()->for($tenant)->create()->assignRole('tenant_owner');
        $tenant->update(['owner_id' => $this->owner->id]);
        $this->player = User::factory()->create()->assignRole(Role::findOrCreate('player', 'web'));
        $this->pitch = Pitch::factory()->for($tenant)->create([
            'status' => 'active', 'opening_time' => '22:00:00', 'closing_time' => '01:00:00',
            'slot_duration_minutes' => 60,
        ]);
        // Neither ID order nor wall-clock order equals the operating order.
        $this->last = $this->period('00:00:00', '01:00:00', 280, 175);
        $this->middle = $this->period('23:00:00', '00:00:00', 240, 320);
        $this->first = $this->period('22:00:00', '23:00:00', 160, 200);
        $this->ids = [$this->first->id, $this->middle->id, $this->last->id];
        Sanctum::actingAs($this->owner);
    }

    public function test_manual_group_has_one_balance_and_can_be_cancelled_from_a_secondary_period(): void
    {
        $this->middle->update(['status' => 'blocked_online']);
        $id = $this->postJson("/api/v1/partner/slots/{$this->last->id}/manual-book", self::CUSTOMER + [
            'slot_ids' => [$this->middle->id, $this->last->id, $this->first->id], 'deposit_amount' => 300,
        ])->assertCreated()->assertJsonPath('data.booking.pitch_slot_id', $this->first->id)
            ->assertJsonPath('data.booking.slot_ids', $this->ids)->assertJsonCount(3, 'data.booking.slots')
            ->assertJsonPath('data.booking.period_count', 3)->assertJsonPath('data.booking.duration_minutes', 180)
            ->assertJsonPath('data.booking.total_price', 680)->assertJsonPath('data.booking.paid_amount', 300)
            ->assertJsonPath('data.booking.remaining_amount', 380)->assertJsonPath('data.booking.commission_amount', 0)
            ->json('data.booking.id');
        $this->assertDatabaseCount('bookings', 1);
        $this->assertDatabaseCount('payments', 1);
        $this->assertDatabaseHas('payments', ['booking_id' => $id, 'amount' => 300, 'payment_type' => 'deposit']);
        $this->getJson('/api/v1/partner/bookings')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.slot_ids', $this->ids)->assertJsonPath('data.0.duration_minutes', 180);
        $this->postJson("/api/v1/partner/bookings/$id/payments", ['amount' => 80, 'idempotency_key' => 'balance'])
            ->assertCreated()->assertJsonPath('data.0.remaining_amount', '300.00');
        $calendar = "/api/v1/partner/pitches/{$this->pitch->id}/slots?date=".self::DATE;
        $grid = $this->getJson($calendar)->assertOk()->assertJsonPath('data.stats.booked_slots', 3)
            ->assertJsonPath('data.stats.booked_value', 680)->assertJsonPath('data.stats.collected_amount', 380)
            ->assertJsonPath('data.stats.outstanding_amount', 300);
        foreach ($this->ids as $index => $slotId) {
            $grid->assertJsonPath("data.slots.$index.id", $slotId)->assertJsonPath("data.slots.$index.booking.id", $id);
        }
        $this->getJson('/api/v1/partner/finance/summary')->assertOk()->assertJsonPath('data.bookings.booking_count', 1)
            ->assertJsonPath('data.bookings.booked_value', 680)->assertJsonPath('data.bookings.outstanding_amount', 300)
            ->assertJsonPath('data.cash_flow.cash_collected', 380);
        $this->patchJson("/api/v1/partner/slots/{$this->middle->id}/update-price", ['manual_price' => 10])
            ->assertUnprocessable();
        $this->postJson("/api/v1/partner/slots/{$this->middle->id}/cancel-booking", ['refund_deposit' => true])->assertOk();
        $this->assertSame('blocked_online', $this->middle->refresh()->status);
        $this->assertSame('available', $this->first->refresh()->status);
        $this->assertSame('available', $this->last->refresh()->status);
        $this->assertDatabaseHas('payments', ['booking_id' => $id, 'payment_type' => 'refund', 'amount' => 380]);
        $this->postJson("/api/v1/partner/slots/{$this->first->id}/cancel-booking", ['refund_deposit' => true])
            ->assertUnprocessable();
        $this->assertDatabaseCount('payments', 3);
        $this->getJson($calendar)->assertOk()->assertJsonPath('data.stats.booked_slots', 0)
            ->assertJsonPath('data.stats.booked_value', 0)->assertJsonPath('data.stats.day_revenue', 0);
    }

    public function test_two_hours_allow_no_deposit_or_full_payment_but_not_more_than_the_combined_price(): void
    {
        $url = "/api/v1/partner/slots/{$this->first->id}/manual-book";
        $data = self::CUSTOMER + ['slot_ids' => [$this->first->id, $this->middle->id]];
        $this->postJson($url, $data + ['deposit_amount' => 400.01])->assertUnprocessable();
        $this->assertDatabaseCount('bookings', 0);
        $this->postJson($url, $data)->assertCreated()->assertJsonPath('data.booking.duration_minutes', 120)
            ->assertJsonPath('data.booking.paid_amount', 0)->assertJsonPath('data.booking.remaining_amount', 400);
        $this->assertDatabaseCount('payments', 0);
        $this->postJson("/api/v1/partner/slots/{$this->middle->id}/cancel-booking")->assertOk();
        $this->postJson($url, $data + ['deposit_amount' => 400])->assertCreated()
            ->assertJsonPath('data.booking.paid_amount', 400)->assertJsonPath('data.booking.remaining_amount', 0);
        $this->assertDatabaseCount('payments', 1);
        $this->assertDatabaseHas('payments', ['payment_type' => 'full', 'amount' => 400]);
        $this->assertSame('available', $this->last->refresh()->status);
    }

    public function test_a_later_slot_cannot_be_used_to_cancel_an_in_progress_booking(): void
    {
        $this->postJson("/api/v1/partner/slots/{$this->first->id}/manual-book", self::CUSTOMER + [
            'slot_ids' => $this->ids,
        ])->assertCreated();
        $this->travelTo(now('Africa/Cairo')->setTime(22, 15)->utc());
        $this->postJson("/api/v1/partner/slots/{$this->last->id}/cancel-booking")->assertUnprocessable();
        $this->assertSame('confirmed', Booking::sole()->status);
        $this->assertSame(3, $this->pitch->slots()->where('status', 'booked')->count());
    }

    public function test_staff_permissions_apply_to_the_whole_booking_and_history_keeps_the_original_periods(): void
    {
        $staff = User::factory()->for($this->pitch->tenant)->create()->assignRole('tenant_staff');
        $staff->givePermissionTo('slots.view');
        Sanctum::actingAs($staff);
        $url = "/api/v1/partner/slots/{$this->first->id}/manual-book";
        $data = self::CUSTOMER + ['slot_ids' => $this->ids];
        $this->postJson($url, $data)->assertForbidden();
        $staff->givePermissionTo(['bookings.manual_create', 'shifts.self']);
        $this->postJson('/api/v1/partner/shifts')->assertCreated();
        $this->postJson($url, $data)->assertCreated();
        $this->getJson("/api/v1/partner/pitches/{$this->pitch->id}/slots?date=".self::DATE)->assertOk()
            ->assertJsonMissingPath('data.slots.0.booking')->assertJsonMissingPath('data.slots.1.booking')
            ->assertJsonMissingPath('data.slots.2.booking');
        $cancel = "/api/v1/partner/slots/{$this->last->id}/cancel-booking";
        $this->postJson($cancel)->assertForbidden();
        Sanctum::actingAs($this->owner);
        $this->postJson($cancel)->assertOk();
        $this->first->update(['end_time' => '22:30:00', 'manual_price' => 1000]);
        $this->middle->delete();
        $this->getJson('/api/v1/partner/bookings?status=cancelled')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.total_price', 680)->assertJsonPath('data.0.duration_minutes', 180)
            ->assertJsonPath('data.0.slot_ids', $this->ids)->assertJsonCount(3, 'data.0.slots');
    }

    public function test_online_quote_and_checkout_use_one_reference_and_the_last_period_end(): void
    {
        Sanctum::actingAs($this->player);
        $data = ['slot_ids' => array_reverse($this->ids)];
        $url = "/api/v1/player/slots/{$this->middle->id}";
        $this->getJson($url.'/quote?'.http_build_query($data))->assertOk()
            ->assertJsonPath('data.slot_ids', $this->ids)->assertJsonPath('data.duration_minutes', 180)
            ->assertJsonPath('data.total_price', '695.00')->assertJsonPath('data.deposit_amount', '120.00')
            ->assertJsonPath('data.remaining_amount', '575.00')->assertJsonMissingPath('data.commission_amount');
        $this->assertDatabaseCount('bookings', 0);
        $this->assertSame(0, $this->pitch->slots()->whereNotNull('locked_until')->count());
        $this->postJson("$url/checkout", $data + ['deposit_amount' => 1])->assertUnprocessable();
        $id = $this->postJson("$url/checkout", $data)->assertCreated()->assertJsonPath('data.status', 'pending_payment')
            ->assertJsonPath('data.total_price', 695)->assertJsonPath('data.deposit_amount', 120)
            ->assertJsonPath('data.remaining_amount', 695)->assertJsonPath('data.period_count', 3)
            ->assertJsonPath('data.slot_ids', $this->ids)->assertJsonMissingPath('data.commission_amount')->json('data.id');
        $booking = Booking::sole();
        $this->assertSame($this->first->id, $booking->pitch_slot_id);
        $this->assertEquals(90, $booking->commission_amount);
        $this->assertSame('2030-01-06 23:00:00', $booking->settles_at->utc()->toDateTimeString());
        $this->assertSame(3, $this->pitch->slots()->where('locked_by_user_id', $this->player->id)->count());
        $this->getJson('/api/v1/player/bookings')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.slot_ids', $this->ids);
        $this->getJson("/api/v1/player/bookings/$id")->assertOk()->assertJsonCount(3, 'data.slots')
            ->assertJsonPath('data.duration_minutes', 180)->assertJsonMissingPath('data.slots.0.commission_amount');
        $this->getJson("/api/v1/player/pitches/{$this->pitch->id}/available-slots?date=".self::DATE)
            ->assertOk()->assertJsonPath('data.available_count', 0);
        $this->postJson("/api/v1/player/slots/{$this->last->id}/checkout")->assertUnprocessable();
        Sanctum::actingAs($this->owner);
        $this->postJson("/api/v1/partner/slots/{$this->middle->id}/manual-book", self::CUSTOMER)->assertUnprocessable();
        $this->assertDatabaseCount('bookings', 1);
        $this->assertDatabaseCount('payments', 0);
    }

    public function test_non_hourly_periods_and_commission_floor_are_calculated_per_period(): void
    {
        $this->pitch->tenant->update(['commission_type' => 'percentage', 'commission_rate' => 20]);
        $this->pitch->update(['slot_duration_minutes' => 75]);
        $this->first->update(['end_time' => '23:15:00', 'online_price' => 100]);
        $this->middle->update(['start_time' => '23:15:00', 'end_time' => '00:30:00']);
        $this->last->delete();
        Sanctum::actingAs($this->player);
        $this->postJson("/api/v1/player/slots/{$this->first->id}/checkout", [
            'slot_ids' => [$this->first->id, $this->middle->id],
        ])->assertCreated()->assertJsonPath('data.duration_minutes', 150)
            ->assertJsonPath('data.total_price', 420)->assertJsonPath('data.deposit_amount', 104);
        // First period requires 40 (flat deposit), second requires 64 (commission floor).
        $this->assertEquals(84, Booking::sole()->commission_amount);
    }

    public function test_selections_must_be_unique_contiguous_and_within_one_pitch_and_operating_date(): void
    {
        $otherTenant = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000123']);
        $otherPitch = Pitch::factory()->for($this->pitch->tenant)->create(['status' => 'active']);
        $foreign = Pitch::factory()->for($otherTenant)->create(['status' => 'active']);
        $anchor = $this->first->id;
        $middle = $this->middle->id;
        $last = $this->last->id;
        $otherDate = $this->middle->replicate();
        $otherDate->date = '2030-01-07';
        $otherDate->save();
        $invalid = [
            [], [$anchor, $anchor], [$anchor, $last], [$middle, $last], [$anchor, 99999999],
            [$anchor, $otherDate->id],
        ];
        foreach ([$otherPitch, $foreign] as $pitch) {
            $other = $this->middle->replicate();
            $other->pitch_id = $pitch->id;
            $other->save();
            $invalid[] = [$anchor, $other->id];
        }
        foreach ($invalid as $ids) {
            Sanctum::actingAs($this->owner);
            $this->postJson("/api/v1/partner/slots/$anchor/manual-book", self::CUSTOMER + ['slot_ids' => $ids])
                ->assertUnprocessable();
            Sanctum::actingAs($this->player);
            $this->postJson("/api/v1/player/slots/$anchor/checkout", ['slot_ids' => $ids])->assertUnprocessable();
        }
        $this->assertDatabaseCount('bookings', 0);
        $this->assertDatabaseCount('payments', 0);
        $this->assertSame(0, PitchSlot::whereNotNull('locked_until')->orWhere('status', 'booked')->count());
    }

    public function test_a_conflict_on_one_period_leaves_the_others_untouched_on_both_channels(): void
    {
        $data = ['slot_ids' => $this->ids];
        $this->middle->update(['locked_by_user_id' => $this->player->id, 'locked_until' => now()->addMinutes(2)]);
        $this->postJson("/api/v1/partner/slots/{$this->first->id}/manual-book", self::CUSTOMER + $data + [
            'deposit_amount' => 200,
        ])->assertUnprocessable();
        Sanctum::actingAs($this->player);
        $url = "/api/v1/player/slots/{$this->first->id}";
        $this->getJson($url.'/quote?'.http_build_query($data))->assertUnprocessable();
        $this->postJson("$url/checkout", $data)->assertUnprocessable();
        $this->assertTrue($this->middle->refresh()->locked_until->equalTo(now()->addMinutes(2)));
        $this->middle->update(['locked_by_user_id' => null, 'locked_until' => null, 'status' => 'blocked_online']);
        $this->postJson("$url/checkout", $data)->assertUnprocessable();
        $this->assertDatabaseCount('bookings', 0);
        $this->assertDatabaseCount('payments', 0);
        $this->assertSame(0, PitchSlot::whereNotNull('locked_until')->orWhere('status', 'booked')->count());
    }

    private function period(string $start, string $end, int $manual, int $online): PitchSlot
    {
        return PitchSlot::factory()->for($this->pitch)->create([
            'date' => self::DATE, 'start_time' => $start, 'end_time' => $end,
            'manual_price' => $manual, 'online_price' => $online,
        ]);
    }
}
