<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\RecurringSchedule;
use App\Models\Tenant;
use App\Models\User;
use App\Services\PitchSlotService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class BookingActorTest extends TestCase
{
    use RefreshDatabase;

    private const PARTNER = '/api/v1/partner';
    private const CUSTOMER = ['customer_name' => 'سارة', 'customer_phone' => '01000000008'];
    private Tenant $venue;
    private User $owner;
    private Pitch $pitch;
    private PitchSlot $first;
    private PitchSlot $second;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(12, 0));
        $this->venue = Tenant::factory()->create([
            'status' => 'active', 'phone' => '01000000001', 'timezone' => 'Africa/Cairo',
            'currency' => 'EGP', 'online_payment_mode' => 'fixed', 'online_payment_value' => 50,
        ]);
        $this->owner = User::factory()->for($this->venue)->create(['name' => 'عمر'])->assignRole('tenant_owner');
        $this->venue->update(['owner_id' => $this->owner->id]);
        $this->pitch = Pitch::factory()->for($this->venue)->create([
            'status' => 'active', 'opening_time' => '14:00:00', 'closing_time' => '16:00:00',
            'slot_duration_minutes' => 60,
        ]);
        $slots = PitchSlot::factory()->for($this->pitch);
        $terms = ['date' => '2030-01-06', 'manual_price' => 100, 'online_price' => 100];
        $this->first = $slots->create($terms + ['start_time' => '14:00:00', 'end_time' => '15:00:00']);
        $this->second = $slots->create($terms + ['start_time' => '15:00:00', 'end_time' => '16:00:00']);
    }

    private function onDuty(string $name, string $permission): array
    {
        $staff = User::factory()->for($this->venue)->create(['name' => $name])->assignRole('tenant_staff');
        $staff->givePermissionTo(['shifts.self', $permission]);
        Sanctum::actingAs($staff);
        $shift = $this->postJson(self::PARTNER.'/shifts')->assertCreated()->json('data.id');

        return [$staff, $shift];
    }

    public function test_unpaid_group_keeps_creator_separate_from_collector_and_owner_refund(): void
    {
        [$creator, $opened] = $this->onDuty('أحمد', 'bookings.manual_create');
        $id = $this->postJson(self::PARTNER."/slots/{$this->first->id}/manual-book", self::CUSTOMER + [
            'slot_ids' => [$this->first->id, $this->second->id],
            'created_by_actor' => ['id' => $this->owner->id], 'shift_id' => 9999,
        ])->assertCreated()->assertJsonPath('data.booking.period_count', 2)
            ->assertJsonPath('data.booking.created_by_actor.id', $creator->id)
            ->assertJsonPath('data.booking.created_by_actor.shift_id', $opened)
            ->assertJsonPath('data.booking.cancelled_by_actor', null)->json('data.booking.id');
        $this->assertDatabaseCount('payments', 0);
        $this->postJson(self::PARTNER."/shifts/$opened/close", ['declared_cash' => 0])->assertOk();
        $creator->update(['name' => 'اسم جديد']);

        [$collector, $cashShift] = $this->onDuty('محمد', 'bookings.collect');
        $this->postJson(self::PARTNER."/bookings/$id/payments", [
            'idempotency_key' => 'collected-by-another-staff', 'amount' => 60,
        ])->assertCreated();
        $collector->update(['name' => 'اسم آخر']);

        Sanctum::actingAs($this->owner);
        $this->postJson(self::PARTNER."/slots/{$this->second->id}/cancel-booking", [
            'refund_deposit' => true, 'cancelled_by_actor' => ['id' => $collector->id],
        ])->assertOk()->assertJsonPath('data.booking.cancelled_by_actor.id', $this->owner->id)
            ->assertJsonPath('data.booking.cancelled_by_actor.shift_id', null);
        $this->getJson(self::PARTNER.'/bookings?status=cancelled')->assertOk()
            ->assertJsonPath('data.0.created_by_actor.name', 'أحمد')
            ->assertJsonPath('data.0.created_by_actor.role', 'tenant_staff')
            ->assertJsonPath('data.0.created_by_actor.shift_id', $opened)
            ->assertJsonPath('data.0.cancelled_by_actor.name', 'عمر')
            ->assertJsonPath('data.0.cancelled_by_actor.role', 'tenant_owner');
        $this->getJson(self::PARTNER."/bookings/$id/receipt")->assertOk()
            ->assertJsonPath('data.payments.0.recorded_by_actor.id', $collector->id)
            ->assertJsonPath('data.payments.0.recorded_by_actor.name', 'محمد')
            ->assertJsonPath('data.payments.0.recorded_by_actor.shift_id', $cashShift)
            ->assertJsonPath('data.payments.1.payment_type', 'refund')
            ->assertJsonPath('data.payments.1.recorded_by_actor.id', $this->owner->id)
            ->assertJsonPath('data.payments.1.recorded_by_actor.shift_id', null);
    }

    public function test_owner_can_book_without_shift_and_employee_cancellation_records_own_shift_even_without_a_refund(): void
    {
        Sanctum::actingAs($this->owner);
        $this->postJson(self::PARTNER."/slots/{$this->first->id}/manual-book", self::CUSTOMER)
            ->assertCreated()->assertJsonPath('data.booking.created_by_actor.name', 'عمر')
            ->assertJsonPath('data.booking.created_by_actor.shift_id', null);
        [$staff, $shift] = $this->onDuty('مصطفى', 'bookings.cancel');
        $this->postJson(self::PARTNER."/slots/{$this->first->id}/cancel-booking")->assertOk()
            ->assertJsonPath('data.booking.cancelled_by_actor.id', $staff->id)
            ->assertJsonPath('data.booking.cancelled_by_actor.shift_id', $shift);
        $this->assertDatabaseCount('payments', 0);
    }

    public function test_weekly_booking_uses_original_creator_not_first_collector_and_does_not_rewrite_cancellation(): void
    {
        [$creator, $shift] = $this->onDuty('أحمد', 'recurring.create');
        $url = self::PARTNER.'/recurring-schedules';
        $id = $this->postJson($url, self::CUSTOMER + [
            'pitch_id' => $this->pitch->id, 'day_of_week' => 0, 'start_time' => '14:00',
        ])->assertCreated()->assertJsonPath('data.created_by_actor.id', $creator->id)->json('data.id');
        $this->assertDatabaseCount('bookings', 0);
        $this->postJson(self::PARTNER."/shifts/$shift/close", ['declared_cash' => 0])->assertOk();
        [$collector] = $this->onDuty('محمد', 'bookings.collect');
        $this->postJson("$url/$id/payments", [
            'idempotency_key' => 'weekly-collector',
            'items' => [['date' => '2030-01-06', 'amount' => 30]],
        ])->assertCreated();
        $this->assertSame($collector->id, Payment::sole()->created_by_user_id);
        $booking = Booking::sole();
        $this->assertSame($creator->id, $booking->created_by_actor['id']);
        $this->assertSame($shift, $booking->created_by_actor['shift_id']);
        Sanctum::actingAs($this->owner);
        $this->postJson(self::PARTNER."/slots/{$this->first->id}/cancel-booking", ['refund_deposit' => true])->assertOk();
        $this->patchJson("$url/$id", ['status' => 'cancelled'])->assertOk()
            ->assertJsonPath('data.cancelled_by_actor.id', $this->owner->id)
            ->assertJsonPath('data.created_by_actor.id', $creator->id);
        [$deleter] = $this->onDuty('علي', 'recurring.cancel');
        $this->deleteJson("$url/$id")->assertOk();
        $this->assertNotSame($deleter->id, $this->owner->id);
        $this->assertSame($this->owner->id, RecurringSchedule::withTrashed()->findOrFail($id)->cancelled_by_actor['id']);
    }

    public function test_player_cancellation_and_automatic_expiry_have_distinct_actors_not_exposed_to_players(): void
    {
        $player = User::factory()->create(['name' => 'ليلى'])->assignRole(Role::findOrCreate('player', 'web'));
        Sanctum::actingAs($player);
        $url = '/api/v1/player';
        $checkout = "$url/slots/{$this->first->id}/checkout";
        $id = $this->postJson($checkout)->assertCreated()->assertJsonMissingPath('data.created_by_actor')->json('data.id');
        $this->postJson("$url/bookings/$id/cancel")->assertOk()->assertJsonMissingPath('data.cancelled_by_actor');
        $booking = Booking::findOrFail($id);
        $this->assertSame($player->id, $booking->created_by_actor['id']);
        $this->assertSame('player', $booking->cancelled_by_actor['role']);
        $this->assertSame($player->id, $booking->cancelled_by_actor['id']);
        $expired = $this->postJson($checkout)->assertCreated()->json('data.id');
        $this->travel(6)->minutes();
        app(PitchSlotService::class)->releaseExpiredLocks();
        $this->assertSame('system', Booking::findOrFail($expired)->cancelled_by_actor['role']);
        $this->getJson("$url/bookings/$expired")->assertOk()->assertJsonMissingPath('data.cancelled_by_actor');
        Sanctum::actingAs($this->owner);
        $this->getJson(self::PARTNER.'/bookings?status=cancelled')->assertOk()
            ->assertJsonPath('data.0.created_by_actor.name', 'ليلى')
            ->assertJsonPath('data.0.cancelled_by_actor.role', 'system')
            ->assertJsonPath('data.1.cancelled_by_actor.role', 'player');
    }
}
