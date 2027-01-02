<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class LinkedPlayerHistoryTest extends TestCase
{
    use RefreshDatabase;

    private const PARTNER = '/api/v1/partner';
    private const PLAYER = '/api/v1/player';
    private const PHONE = '01000008511';
    private User $owner;
    private User $player;
    private Pitch $pitch;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(11, 0));
        $club = Tenant::factory()->create([
            'phone' => '01000008510', 'country_code' => 'EG', 'status' => 'active', 'currency' => 'EGP',
            'timezone' => 'Africa/Cairo', 'online_payment_mode' => 'fixed', 'online_payment_value' => 50,
        ]);
        $this->owner = User::factory()->for($club)->create(['name' => 'Private operator'])->assignRole('tenant_owner');
        $club->update(['owner_id' => $this->owner->id]);
        $this->pitch = Pitch::factory()->for($club)->create([
            'status' => 'active', 'opening_time' => '18:00:00', 'closing_time' => '23:00:00', 'slot_duration_minutes' => 60,
        ]);
        $this->player = User::factory()->create(['phone' => '+201000008511'])->assignRole(Role::findOrCreate('player', 'web'));
        Sanctum::actingAs($this->owner);
    }

    public function test_only_selected_manual_bookings_join_my_online_history_and_receipts_after_acceptance(): void
    {
        [$id, $payment] = $this->manual(18);
        [$hidden, $hiddenPayment] = $this->manual(19);
        $invite = $this->invite([$id]);
        $list = self::PLAYER.'/bookings';
        $cash = self::PLAYER."/payments/$payment/receipt";
        Sanctum::actingAs($this->player);
        $slot = $this->slot(20);
        $online = $this->postJson(self::PLAYER."/slots/{$slot->id}/checkout")->assertCreated()->json('data.id');
        $this->getJson($list)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $online);
        $this->getJson("$list/$id")->assertNotFound();
        $this->getJson("$list/$id/receipt")->assertNotFound();
        $this->getJson($cash)->assertNotFound();

        $this->accept($invite);
        $this->getJson("$list?per_page=1")->assertOk()->assertJsonPath('meta.total', 2)
            ->assertJsonPath('data.0.id', $online)->assertJsonPath('data.0.booking_type', 'online');
        $this->getJson("$list?per_page=1&page=2")->assertOk()->assertJsonPath('data.0.id', $id)
            ->assertJsonPath('data.0.booking_type', 'manual')->assertJsonPath('data.0.payments.0.id', $payment);
        $this->getJson("$list/$id")->assertOk()->assertJsonPath('data.remaining_amount', 70)
            ->assertJsonMissingPath('data.notes')->assertJsonMissingPath('data.created_by_actor')
            ->assertJsonMissingPath('data.payments.0.payload')->assertJsonMissingPath('data.payments.0.recorded_by_actor')
            ->assertDontSee('Private note')->assertDontSee('Private operator')->assertDontSee($invite['token']);
        $this->getJson("$list/$id/receipt")->assertOk()->assertJsonPath('data.payments.0.id', $payment)
            ->assertJsonMissingPath('data.created_by_actor')->assertJsonMissingPath('data.payments.0.recorded_by_actor');
        $this->getJson($cash)->assertOk()->assertJsonPath('data.payment.amount', '30.00')
            ->assertJsonPath('data.payment.payment_method', 'cash')->assertJsonMissingPath('data.payment.recorded_by_actor');
        $this->getJson("$list/$hidden")->assertNotFound();
        $this->getJson("$list/$hidden/receipt")->assertNotFound();
        $this->getJson(self::PLAYER."/payments/$hiddenPayment/receipt")->assertNotFound();
        $this->postJson("$list/$id/cancel")->assertNotFound();
        $this->postJson("$list/$id/payment", ['payment_method' => 'instapay', 'transaction_id' => 'NOT-ONLINE'])->assertNotFound();
        $this->assertDatabaseHas('bookings', ['id' => $id, 'booking_type' => 'manual', 'user_id' => null, 'status' => 'confirmed']);
        $this->assertDatabaseCount('payments', 2);

        // Another account with the same normalized contact has no access, even to receipts.
        Sanctum::actingAs(User::factory()->create(['phone' => self::PHONE])->assignRole('player'));
        $this->getJson($list)->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("$list/$id")->assertNotFound();
        $this->getJson("$list/$id/receipt")->assertNotFound();
        $this->getJson($cash)->assertNotFound();
    }

    public function test_link_follows_the_booking_through_moves_and_new_payments_not_changes_to_phone_or_other_visits(): void
    {
        [$id, $deposit] = $this->manual(18);
        $invite = $this->invite([$id]);
        $this->accept($invite);
        $this->player->update(['phone' => '01000008513']);
        Sanctum::actingAs($this->owner);
        $newSlot = $this->slot(21);
        $this->postJson(self::PARTNER."/bookings/$id/move", ['slot_ids' => [$newSlot->id]])->assertOk();
        $this->postJson(self::PARTNER."/bookings/$id/payments", ['amount' => 70, 'idempotency_key' => 'linked-final'])
            ->assertCreated();
        $this->manual(19);
        Sanctum::actingAs($this->player->fresh());
        $this->getJson(self::PLAYER.'/bookings')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $id)->assertJsonPath('data.0.slot.start_time', '21:00')
            ->assertJsonPath('data.0.attendance_status', 'attended')->assertJsonCount(2, 'data.0.payments');
        $this->getJson(self::PLAYER."/payments/$deposit/receipt")->assertOk()->assertJsonPath('data.slots.0.start_time', '18:00');
        $this->getJson(self::PLAYER."/bookings/$id/receipt")->assertOk()->assertJsonPath('data.paid_amount', '100.00')
            ->assertJsonPath('data.customer_name', 'Local name')->assertJsonPath('data.slots.0.start_time', '21:00');
        $this->assertSame(self::PHONE, Booking::findOrFail($id)->customer_phone);
    }

    public function test_linking_a_collected_week_does_not_grant_the_rest_of_the_recurring_schedule(): void
    {
        $this->slot(18);
        $this->slot(18, '2030-01-13');
        $url = self::PARTNER.'/recurring-schedules';
        $schedule = $this->postJson($url, [
            'pitch_id' => $this->pitch->id, 'day_of_week' => 0, 'start_time' => '18:00',
            'customer_name' => 'Weekly', 'customer_phone' => self::PHONE,
        ])->assertCreated()->json('data.id');
        $payments = $this->postJson("$url/$schedule/payments", [
            'idempotency_key' => 'two-weeks', 'items' => [['date' => '2030-01-06', 'amount' => 25], ['date' => '2030-01-13', 'amount' => 25]],
        ])->assertCreated()->json('data');
        $id = $payments[0]['booking_id'];
        $this->accept($this->invite([$id]));
        $this->getJson(self::PLAYER.'/bookings')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $id);
        $this->getJson(self::PLAYER."/bookings/$id/receipt")->assertOk()->assertJsonPath('data.booking_type', 'recurring');
        $this->getJson(self::PLAYER.'/payments/'.$payments[1]['id'].'/receipt')->assertNotFound();
    }

    public function test_inconsistent_legacy_ledger_rows_are_not_exposed_by_a_link(): void
    {
        [$id, $deposit] = $this->manual(18);
        $this->accept($this->invite([$id]));
        $other = Tenant::factory()->create(['phone' => '01000008519']);
        $wrongClub = Payment::factory()->create(['booking_id' => $id, 'tenant_id' => $other->id, 'payment_code' => 'FOREIGN-CLUB']);
        Payment::factory()->create([
            'booking_id' => $id, 'tenant_id' => $this->pitch->tenant_id, 'currency' => 'KWD', 'payment_code' => 'WRONG-CURRENCY',
        ]);

        $url = self::PLAYER."/bookings/$id";
        $this->getJson($url)->assertOk()->assertJsonCount(1, 'data.payments')
            ->assertJsonPath('data.payments.0.id', $deposit)->assertDontSee('FOREIGN-CLUB')->assertDontSee('WRONG-CURRENCY');
        // Older manual bookings predate currency snapshots; only the club's currency applies.
        Booking::whereKey($id)->update(['currency' => null]);
        $this->getJson($url)->assertOk()->assertJsonPath('data.currency', 'EGP')
            ->assertJsonCount(1, 'data.payments')->assertJsonPath('data.payments.0.id', $deposit);
        $this->getJson("$url/receipt")->assertOk()->assertJsonCount(1, 'data.payments')->assertJsonPath('data.paid_amount', '30.00');
        $this->getJson(self::PLAYER."/payments/{$wrongClub->id}/receipt")->assertNotFound();
    }

    private function slot(int $hour, string $date = '2030-01-06'): PitchSlot
    {
        return PitchSlot::factory()->for($this->pitch)->create([
            'date' => $date, 'start_time' => "$hour:00:00", 'end_time' => ($hour + 1).':00:00',
            'manual_price' => 100, 'online_price' => 100,
        ]);
    }

    private function manual(int $hour): array
    {
        $slot = $this->slot($hour);
        $data = $this->postJson(self::PARTNER."/slots/{$slot->id}/manual-book", [
            'customer_name' => 'Local name', 'customer_phone' => self::PHONE, 'notes' => 'Private note', 'deposit_amount' => 30,
        ])->assertCreated()->json('data');

        return [$data['booking']['id'], $data['payment_id']];
    }

    private function invite(array $ids): array
    {
        return $this->postJson(self::PARTNER.'/booking-links', [
            'booking_ids' => $ids, 'customer_phone' => self::PHONE,
        ])->assertCreated()->json('data');
    }

    private function accept(array $invite): void
    {
        Sanctum::actingAs($this->player);
        $this->postJson(self::PLAYER.'/booking-links/accept', ['token' => $invite['token']])->assertOk();
    }
}
