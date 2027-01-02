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

class PaymentActorTest extends TestCase
{
    use RefreshDatabase;

    private Tenant $venue;
    private User $owner;
    private PitchSlot $slot;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(12, 0));
        $this->venue = Tenant::factory()->create([
            'status' => 'active', 'phone' => '01000000888', 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
            'online_payment_mode' => 'fixed', 'online_payment_value' => 50,
        ]);
        $this->owner = User::factory()->for($this->venue)->create(['name' => 'أحمد'])->assignRole('tenant_owner');
        $pitch = Pitch::factory()->for($this->venue)->create([
            'status' => 'active', 'opening_time' => '08:00:00', 'closing_time' => '23:00:00', 'slot_duration_minutes' => 60,
        ]);
        $this->slot = PitchSlot::factory()->for($pitch)->create([
            'date' => '2030-01-06', 'start_time' => '12:00:00', 'end_time' => '13:00:00',
            'manual_price' => 200, 'online_price' => 200,
        ]);
    }

    public function test_owner_deposit_staff_collection_and_cash_refund_keep_separate_actors_and_shifts(): void
    {
        Sanctum::actingAs($this->owner);
        $slotUrl = "/api/v1/partner/slots/{$this->slot->id}";
        $booking = $this->postJson($slotUrl.'/manual-book', [
            'customer_name' => 'عميل', 'customer_phone' => '01000000002', 'deposit_amount' => 15,
        ])->assertCreated()->json('data.booking.id');
        $bookingUrl = "/api/v1/partner/bookings/$booking";
        $deposit = Payment::sole();
        $this->assertSame($this->owner->id, $deposit->recorded_by_actor['id']);
        $this->assertNull($deposit->recorded_by_actor['shift_id']);
        $this->assertArrayNotHasKey('recorded_by_actor', $deposit->toArray());

        [$collector, $shift] = $this->onDuty('محمد', 'bookings.collect');
        $this->getJson("/api/v1/partner/payments/{$deposit->id}/receipt")->assertNotFound();
        $request = ['amount' => 20, 'idempotency_key' => 'staff-payment'];
        $id = $this->postJson($bookingUrl.'/payments', $request)->assertCreated()
            ->assertJsonPath('data.0.recorded_by_actor.id', $collector->id)
            ->assertJsonPath('data.0.recorded_by_actor.shift_id', $shift)->json('data.0.id');
        $this->postJson("/api/v1/partner/shifts/$shift/close", ['declared_cash' => 20])->assertOk();
        $collector->update(['name' => 'اسم جديد']);
        $this->postJson('/api/v1/partner/shifts')->assertCreated();
        $this->postJson($bookingUrl.'/payments', $request)->assertOk()->assertJsonPath('replayed', true)
            ->assertJsonPath('data.0.recorded_by_actor.name', 'محمد')->assertJsonPath('data.0.recorded_by_actor.shift_id', $shift);
        $this->getJson("/api/v1/partner/payments/$id/receipt")->assertOk()
            ->assertJsonPath('data.payment.recorded_by_actor.name', 'محمد')->assertJsonMissingPath('data.created_by_actor');

        [$refunder, $refundShift] = $this->onDuty('منى', 'bookings.cancel');
        $this->postJson($slotUrl.'/cancel-booking', ['refund_deposit' => true])->assertOk();
        Sanctum::actingAs($this->owner);
        $this->getJson($bookingUrl.'/receipt')->assertOk()
            ->assertJsonPath('data.created_by_actor.id', $this->owner->id)
            ->assertJsonPath('data.cancelled_by_actor.id', $refunder->id)
            ->assertJsonPath('data.payments.0.recorded_by_actor.role', 'tenant_owner')
            ->assertJsonPath('data.payments.1.recorded_by_actor.name', 'محمد')
            ->assertJsonPath('data.payments.2.recorded_by_actor.shift_id', $refundShift)
            ->assertJsonPath('data.payments.2.recorded_by_actor.id', $refunder->id);
        $this->getJson('/api/v1/partner/finance/transactions')->assertOk()->assertJsonCount(3, 'data')
            ->assertJsonPath('data.0.recorded_by_actor.name', 'منى')
            ->assertJsonPath('data.1.staff_name', 'محمد')->assertJsonPath('data.1.recorded_by_actor.shift_id', $shift)
            ->assertJsonPath('data.2.recorded_by_actor.name', 'أحمد');
    }

    public function test_transfer_reviewer_is_audited_but_never_credited_to_requester_or_exposed_to_players(): void
    {
        $player = User::factory()->create()->assignRole(Role::findOrCreate('player', 'web'));
        $admin = User::factory()->create(['name' => 'Private Reviewer'])->assignRole(Role::findOrCreate('super_admin', 'web'));
        Sanctum::actingAs($player);
        $id = $this->postJson("/api/v1/player/slots/{$this->slot->id}/checkout")->assertCreated()->json('data.id');
        $url = "/api/v1/player/bookings/$id";
        $proof = ['payment_method' => 'instapay', 'transaction_id' => 'ACTOR100'];
        $this->postJson($url.'/payment', $proof)->assertCreated();
        $deposit = Payment::sole();
        $this->assertNull($deposit->recorded_by_actor);
        Sanctum::actingAs($admin);
        $this->postJson("/api/v1/admin/booking-payments/{$deposit->id}/confirm", $proof)->assertOk();
        $this->assertSame($admin->id, $deposit->refresh()->recorded_by_actor['id']);

        [$requester] = $this->onDuty('سارة', 'bookings.cancel', 'bookings.collect');
        $this->postJson("/api/v1/partner/slots/{$this->slot->id}/cancel-booking", ['refund_deposit' => true])->assertOk();
        $refund = Payment::where('payment_type', 'refund')->sole();
        $this->assertNull($refund->recorded_by_actor);
        Sanctum::actingAs($admin);
        $this->postJson("/api/v1/admin/booking-payments/{$refund->id}/confirm", ['transaction_id' => 'RETURN100'])->assertOk();
        $this->assertSame('Private Reviewer', $refund->refresh()->recorded_by_actor['name']);
        $this->assertNull($refund->recorded_by_actor['shift_id']);

        $partner = "/api/v1/partner/payments/{$refund->id}/receipt";
        Sanctum::actingAs($requester);
        $this->getJson($partner)->assertNotFound();
        Sanctum::actingAs($this->owner);
        $this->getJson($partner)->assertOk()->assertJsonPath('data.cancelled_by_actor.id', $requester->id)
            ->assertJsonPath('data.payment.recorded_by_actor.id', null)
            ->assertJsonPath('data.payment.recorded_by_actor.name', 'المنصة')->assertDontSee('Private Reviewer');
        $this->getJson('/api/v1/partner/finance/transactions')->assertOk()->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.staff_id', null)->assertJsonPath('data.0.staff_name', null)
            ->assertJsonPath('data.0.recorded_by_actor.role', 'system')->assertDontSee('Private Reviewer');
        $this->getJson('/api/v1/partner/finance/transactions?staff_id='.$requester->id)->assertOk()->assertJsonCount(0, 'data');

        Sanctum::actingAs($player);
        foreach ([$url, $url.'/receipt', "/api/v1/player/payments/{$refund->id}/receipt"] as $path) {
            $this->getJson($path)->assertOk()->assertDontSee('recorded_by_actor')->assertDontSee('created_by_actor')
                ->assertDontSee('cancelled_by_actor')->assertDontSee('Private Reviewer');
        }
    }

    private function onDuty(string $name, string ...$permissions): array
    {
        $staff = User::factory()->for($this->venue)->create(['name' => $name])->assignRole('tenant_staff');
        $staff->givePermissionTo(['shifts.self', ...$permissions]);
        Sanctum::actingAs($staff);

        return [$staff, $this->postJson('/api/v1/partner/shifts')->assertCreated()->json('data.id')];
    }
}
