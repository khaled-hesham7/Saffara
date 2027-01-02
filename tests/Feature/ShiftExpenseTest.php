<?php

namespace Tests\Feature;

use App\Models\Expense;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use App\Services\BookingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ShiftExpenseTest extends TestCase
{
    use RefreshDatabase;

    private const SHIFTS = '/api/v1/partner/shifts';
    private const EXPENSES = '/api/v1/partner/expenses';

    private Tenant $venue;
    private User $owner;
    private User $staff;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(21, 30));
        $this->venue = Tenant::factory()->create([
            'phone' => '01000000001', 'status' => 'active', 'country_code' => 'KW',
            'timezone' => 'Asia/Kuwait', 'currency' => 'KWD',
        ]);
        $this->owner = User::factory()->for($this->venue)->create()->assignRole('tenant_owner');
        $this->staff = User::factory()->for($this->venue)->create()->assignRole('tenant_staff');
        $this->staff->givePermissionTo('shifts.self');
        Sanctum::actingAs($this->owner);
    }

    public function test_cash_receipts_and_refunds_are_snapshotted_once_at_close_and_counted_on_handover(): void
    {
        Sanctum::actingAs($this->staff);
        $id = $this->postJson(self::SHIFTS)->assertCreated()->assertJsonPath('data.expected_cash', 0)->json('data.id');
        $url = self::SHIFTS.'/'.$id;
        $this->postJson(self::SHIFTS)->assertConflict();

        $pitch = Pitch::factory()->for($this->venue)->create([
            'status' => 'active', 'opening_time' => '12:00:00', 'closing_time' => '19:00:00',
        ]);
        $slot = PitchSlot::factory()->for($pitch)->create([
            'date' => '2030-01-06', 'start_time' => '14:00:00', 'end_time' => '15:00:00',
        ]);
        $bookings = app(BookingService::class);
        $first = $bookings->createManualBooking($slot, 'Visitor', '01000000007', 10.125, $this->staff);
        $bookings->cancelBooking($first, 'Cancelled', $this->staff, true);
        $second = $bookings->createManualBooking($slot, 'Visitor', '01000000008', 31.025, $this->staff);
        $this->assertSame(3, Payment::where('shift_id', $id)->count());

        foreach ([['cash', 'pending'], ['instapay', 'completed']] as [$method, $status]) {
            Payment::create([
                'booking_id' => $second->id, 'tenant_id' => $this->venue->id, 'created_by_user_id' => $this->staff->id,
                'shift_id' => $id, 'status' => $status, 'payment_type' => 'remaining',
                'payment_method' => $method, 'amount' => 10, 'currency' => 'KWD',
            ]);
        }
        $this->getJson($url)->assertOk()->assertJsonPath('data.collected_cash', 41.15)
            ->assertJsonPath('data.refunded_cash', 10.125)->assertJsonPath('data.expected_cash', 31.025);
        $this->getJson(self::SHIFTS.'?status=open&date_from=2030-01-05')->assertOk()
            ->assertJsonPath('data.0.expected_cash', 31.025);
        $this->getJson(self::SHIFTS.'?date_to=2030-01-04')->assertOk()->assertJsonCount(0, 'data');
        $this->postJson($url.'/close', ['declared_cash' => '30.1234'])->assertUnprocessable();
        $this->postJson($url.'/close', ['declared_cash' => -1])->assertUnprocessable();
        $this->postJson($url.'/close', ['declared_cash' => '31.000', 'expected_cash' => 99])
            ->assertOk()->assertJsonPath('data.status', 'closed')->assertJsonPath('data.declared_variance', -0.025);
        // Exercise the closed-shift conflict, not the no-active-shift guard.
        $secondShift = $this->postJson(self::SHIFTS)->assertCreated()->json('data.id');
        $this->postJson($url.'/close', ['declared_cash' => 0])->assertConflict();
        $this->postJson($url.'/confirm', ['received_cash' => 31])->assertForbidden();

        $bookings->cancelBooking($second, 'Other shift refund', $this->staff, true);
        $this->getJson(self::SHIFTS.'/'.$secondShift)->assertOk()->assertJsonPath('data.expected_cash', -31.025);
        Sanctum::actingAs($this->owner);
        $this->postJson(self::SHIFTS.'/'.$secondShift.'/confirm', ['received_cash' => 0])->assertConflict();
        $this->postJson(self::SHIFTS.'/'.$secondShift.'/close', ['declared_cash' => -31.025])->assertOk();
        $this->postJson(self::SHIFTS.'/'.$secondShift.'/confirm', ['received_cash' => -31.025])
            ->assertOk()->assertJsonPath('data.variance', 0);
        $this->postJson($url.'/confirm', ['received_cash' => '30.000', 'notes' => 'Short'])
            ->assertOk()->assertJsonPath('data.status', 'confirmed')->assertJsonPath('data.variance', -1.025)
            ->assertJsonPath('data.expected_cash', 31.025)->assertJsonPath('data.confirmed_by_user_id', $this->owner->id);
        $this->postJson($url.'/confirm', ['received_cash' => 40])->assertConflict();
        $this->assertDatabaseHas('shifts', ['id' => $id, 'received_cash' => 30, 'variance' => -1.025]);
    }

    public function test_shift_visibility_and_actions_are_limited_to_staff_member_or_their_owner(): void
    {
        $id = $this->postJson(self::SHIFTS, ['staff_id' => $this->staff->id])->assertCreated()->json('data.id');
        $url = self::SHIFTS.'/'.$id;
        $other = User::factory()->for($this->venue)->create()->assignRole('tenant_staff');
        $other->givePermissionTo('shifts.self');
        Sanctum::actingAs($other);
        $this->getJson($url)->assertNotFound();
        $this->getJson(self::SHIFTS)->assertOk()->assertJsonCount(0, 'data');
        $this->postJson(self::SHIFTS)->assertCreated();
        $this->postJson($url.'/close', ['declared_cash' => 5])->assertNotFound();
        $this->postJson(self::SHIFTS, ['staff_id' => $this->owner->id])->assertForbidden();

        $venue = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000003']);
        Sanctum::actingAs(User::factory()->for($venue)->create()->assignRole('tenant_owner'));
        $this->postJson(self::SHIFTS, ['staff_id' => $this->staff->id])->assertNotFound();
        $this->getJson($url)->assertNotFound();
        $this->postJson($url.'/confirm', ['received_cash' => 5])->assertNotFound();

        Sanctum::actingAs($this->owner);
        $this->postJson($url.'/close', ['declared_cash' => 2])->assertOk();
        $this->postJson($url.'/confirm', ['received_cash' => -1])->assertUnprocessable();
        $this->postJson($url.'/confirm', ['received_cash' => 2])->assertOk()->assertJsonPath('data.variance', 2);
    }

    public function test_expenses_use_local_days_and_can_only_be_corrected_by_their_owner_without_erasing_history(): void
    {
        $venue = Tenant::factory()->create(['phone' => '01000000002', 'status' => 'active']);
        $foreignPitch = Pitch::factory()->for($venue)->create();
        $pitch = Pitch::factory()->for($this->venue)->create();
        $data = ['category' => 'rent', 'amount' => '31.125'];
        $this->postJson(self::EXPENSES, $data + ['pitch_id' => $foreignPitch->id])->assertUnprocessable();
        $this->postJson(self::EXPENSES, $data + ['spent_at' => '2030-01-06'])->assertUnprocessable();
        $this->postJson(self::EXPENSES, ['amount' => '1.2345'] + $data)->assertUnprocessable();
        $id = $this->postJson(self::EXPENSES, $data + [
            'spent_at' => '2030-01-05 00:10:00', 'pitch_id' => $pitch->id, 'tenant_id' => $venue->id,
            'currency' => 'EGP', 'status' => 'voided',
        ])->assertCreated()->assertJsonPath('data.amount', 31.125)->assertJsonPath('data.currency', 'KWD')
            ->assertJsonPath('data.status', 'recorded')->json('data.id');
        $this->assertDatabaseHas('expenses', [
            'id' => $id, 'tenant_id' => $this->venue->id, 'spent_at' => '2030-01-04 21:10:00',
        ]);
        $this->getJson(self::EXPENSES.'?date_from=2030-01-05&date_to=2030-01-05')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.created_by_user_id', $this->owner->id);
        $this->getJson(self::EXPENSES.'?date_to=2030-01-04')->assertOk()->assertJsonCount(0, 'data');
        $url = self::EXPENSES.'/'.$id;
        $this->patchJson($url, ['amount' => 18])->assertUnprocessable();
        $this->patchJson($url, ['category' => 'maintenance'])->assertOk()->assertJsonPath('data.category', 'maintenance');
        $this->deleteJson($url)->assertUnprocessable();

        Sanctum::actingAs($this->staff);
        $this->postJson(self::EXPENSES, $data)->assertForbidden();
        $this->getJson($url)->assertForbidden();

        Sanctum::actingAs(User::factory()->for($venue)->create()->assignRole('tenant_owner'));
        $this->getJson(self::EXPENSES)->assertOk()->assertJsonCount(0, 'data');
        $this->getJson($url)->assertNotFound();
        $this->deleteJson($url, ['reason' => 'Forbidden'])->assertNotFound();

        Sanctum::actingAs($this->owner);
        $this->deleteJson($url, ['reason' => 'Duplicate invoice'])->assertOk()->assertJsonPath('data.status', 'voided')
            ->assertJsonPath('data.voided_by_user_id', $this->owner->id);
        $this->deleteJson($url, ['reason' => 'Again'])->assertConflict();
        $this->patchJson($url, ['notes' => 'Revised'])->assertConflict();
        $this->getJson(self::EXPENSES.'?status=recorded')->assertOk()->assertJsonCount(0, 'data');
        $this->assertSame('Duplicate invoice', Expense::findOrFail($id)->void_reason);
    }
}
