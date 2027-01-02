<?php

namespace Tests\Feature;

use App\Models\PartnerActivity;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Shift;
use App\Models\Tenant;
use App\Models\User;
use App\Services\BookingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class ShiftDrawerTest extends TestCase
{
    use RefreshDatabase;

    private const API = '/api/v1/partner';
    private const SHIFTS = self::API.'/shifts';
    private const EXPENSES = self::API.'/expenses';
    private const COST = ['category' => 'water', 'amount' => '4.125', 'paid_from_drawer' => true];
    private Tenant $venue;
    private User $owner;
    private User $staff;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 5)->setTime(7, 0));
        $this->venue = Tenant::factory()->create([
            'status' => 'active', 'currency' => 'KWD', 'timezone' => 'Asia/Kuwait',
            'country_code' => 'KW', 'phone' => '01000000301',
        ]);
        $this->owner = User::factory()->for($this->venue)->create()->assignRole('tenant_owner');
        $this->venue->update(['owner_id' => $this->owner->id]);
        $this->staff = User::factory()->for($this->venue)->create()->assignRole('tenant_staff')
            ->givePermissionTo(['shifts.self', 'expenses.create', 'expenses.void']);
        Sanctum::actingAs($this->owner);
    }

    public function test_float_plus_receipts_minus_refunds_and_recorded_drawer_expenses_freezes_at_close(): void
    {
        Sanctum::actingAs($this->staff);
        $id = $this->postJson(self::SHIFTS, ['opening_cash' => '40.125'])->assertCreated()
            ->assertJsonPath('data.expected_cash', 40.125)->assertJsonPath('data.drawer_expenses', 0)->json('data.id');
        $url = self::SHIFTS."/$id";

        $pitch = Pitch::factory()->for($this->venue)->create([
            'status' => 'active', 'opening_time' => '12:00:00', 'closing_time' => '19:00:00',
        ]);
        $slot = PitchSlot::factory()->for($pitch)->create([
            'date' => '2030-01-06', 'start_time' => '14:00:00', 'end_time' => '15:00:00', 'manual_price' => 100,
        ]);
        $bookings = app(BookingService::class);
        $first = $bookings->createManualBooking($slot, 'Visitor', '01000000007', 10.375, $this->staff);
        $bookings->cancelBooking($first, 'Changed plans', $this->staff, true);
        $bookings->createManualBooking($slot, 'Visitor', '01000000008', 30.5, $this->staff);

        // A cash expense does not by itself establish that it came out of this drawer.
        $this->postJson(self::EXPENSES, ['amount' => 10, 'category' => 'rent'])->assertCreated()
            ->assertJsonPath('data.paid_from_drawer', false)->assertJsonPath('data.shift_id', null);
        $cost = $this->postJson(self::EXPENSES, self::COST)->assertCreated()
            ->assertJsonPath('data.paid_from_drawer', true)->assertJsonPath('data.shift_id', $id)->json('data.id');
        $duplicate = $this->postJson(self::EXPENSES, self::COST)->assertCreated()->json('data.id');
        $this->getJson($url)->assertOk()->assertJsonPath('data.drawer_expenses', 8.25);
        $this->deleteJson(self::EXPENSES."/$duplicate", ['reason' => 'Duplicate'])->assertOk();

        Sanctum::actingAs($this->owner);
        $this->postJson(self::EXPENSES, ['amount' => '3.25', 'shift_id' => $id] + self::COST)
            ->assertCreated()->assertJsonPath('data.created_by_user_id', $this->owner->id);
        $action = PartnerActivity::where('actor_id', $this->owner->id)->where('action', 'expense.store')->sole();
        $this->assertNull($action->shift_id);
        $this->assertSame($id, $action->targets['shift_id']);
        $this->getJson(self::EXPENSES."?shift_id=$id&status=recorded")->assertOk()->assertJsonCount(2, 'data');
        $this->getJson(self::EXPENSES.'?paid_from_drawer=0')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson(self::EXPENSES.'?paid_from_drawer=1')->assertOk()->assertJsonCount(3, 'data');
        $this->getJson(self::SHIFTS)->assertOk()->assertJsonPath('data.0.expected_cash', 63.25);
        $this->getJson(self::API.'/finance/summary')->assertOk()
            ->assertJsonPath('data.cash_flow.expenses', 17.375)
            ->assertJsonPath('data.cash_flow.operating_profit', 13.125);

        Sanctum::actingAs($this->staff);
        $this->postJson("$url/close", ['declared_cash' => 63.2, 'opening_cash' => 200, 'drawer_expenses' => 0])
            ->assertOk()->assertJsonPath('data.close_type', 'self')->assertJsonPath('data.opening_cash', 40.125)
            ->assertJsonPath('data.collected_cash', 40.875)->assertJsonPath('data.refunded_cash', 10.375)
            ->assertJsonPath('data.drawer_expenses', 7.375)->assertJsonPath('data.expected_cash', 63.25)
            ->assertJsonPath('data.declared_variance', -0.05);
        Sanctum::actingAs($this->owner);
        $this->deleteJson(self::EXPENSES."/$cost", ['reason' => 'Too late'])->assertConflict();
        $this->postJson(self::EXPENSES, ['shift_id' => $id] + self::COST)->assertConflict();
        $this->postJson("$url/confirm", ['received_cash' => 63.15])->assertOk()
            ->assertJsonPath('data.variance', -0.1)->assertJsonPath('data.expected_cash', 63.25);
    }

    public function test_drawer_requires_real_cash_in_an_open_shift_of_this_club_and_cannot_be_reassigned(): void
    {
        $this->postJson(self::SHIFTS, ['opening_cash' => -1])->assertUnprocessable();
        $this->postJson(self::SHIFTS, ['opening_cash' => '1.0001'])->assertUnprocessable();
        $this->postJson(self::EXPENSES, self::COST)->assertConflict();
        $id = $this->postJson(self::SHIFTS, ['staff_id' => $this->staff->id])->assertCreated()->json('data.id');
        $this->postJson(self::EXPENSES, ['paid_from_drawer' => false, 'shift_id' => $id] + self::COST)->assertUnprocessable();
        Sanctum::actingAs($this->staff);
        $this->postJson(self::EXPENSES, self::COST + ['payment_method' => 'card'])->assertUnprocessable();
        $this->postJson(self::EXPENSES, self::COST + ['spent_at' => '2030-01-05 09:59:59'])->assertUnprocessable();
        $this->postJson(self::EXPENSES, self::COST + ['shift_id' => 1234])->assertForbidden();
        $cost = $this->postJson(self::EXPENSES, self::COST)->assertCreated()->json('data.id');
        Sanctum::actingAs($this->owner);
        $this->patchJson(self::EXPENSES."/$cost", ['shift_id' => null])->assertUnprocessable();
        $this->patchJson(self::EXPENSES."/$cost", ['paid_from_drawer' => false])->assertUnprocessable();
        $foreign = Tenant::factory()->create(['status' => 'active', 'currency' => 'KWD', 'phone' => '01000000302']);
        Sanctum::actingAs(User::factory()->for($foreign)->create()->assignRole('tenant_owner'));
        $this->postJson(self::EXPENSES, self::COST + ['shift_id' => $id])->assertNotFound();
        $this->postJson(self::SHIFTS."/$id/force-close", ['reason' => 'Wrong club'])->assertNotFound();
        $this->assertDatabaseCount('expenses', 1);
    }

    public function test_a_manager_can_resolve_a_forgotten_shift_but_not_claim_a_handover_or_force_their_own(): void
    {
        $id = $this->postJson(self::SHIFTS, ['staff_id' => $this->staff->id, 'opening_cash' => 100])
            ->assertCreated()->json('data.id');
        $url = self::SHIFTS."/$id";
        $this->travel(13)->hours();
        $owner = $this->postJson(self::SHIFTS)->assertCreated()->json('data.id');
        $this->getJson(self::SHIFTS.'?open_for_hours=12')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $id)->assertJsonPath('data.0.open_minutes', 780);

        $manager = User::factory()->for($this->venue)->create()->assignRole('tenant_staff')->givePermissionTo('shifts.manage');
        Sanctum::actingAs($manager);
        $reason = ['reason' => 'Staff left without counting the drawer'];
        $this->postJson("$url/force-close", $reason)->assertConflict()->assertJsonPath('code', 'shift_required');
        $own = $this->postJson(self::SHIFTS)->assertCreated()->json('data.id');
        $this->postJson(self::SHIFTS."/$own/force-close", $reason)->assertForbidden();
        $this->postJson(self::SHIFTS."/$owner/force-close", $reason)->assertForbidden();
        $this->postJson(self::SHIFTS."/$owner/close", ['declared_cash' => 0])->assertForbidden();
        $this->postJson("$url/close", $reason)->assertUnprocessable();
        $this->postJson("$url/force-close")->assertUnprocessable();
        $this->postJson("$url/force-close", $reason + ['declared_cash' => 100])->assertUnprocessable();
        $this->postJson("$url/force-close", $reason)->assertOk()
            ->assertJsonPath('data.status', 'closed')->assertJsonPath('data.close_type', 'forced')
            ->assertJsonPath('data.closing_notes', $reason['reason'])->assertJsonPath('data.closed_by_user_id', $manager->id)
            ->assertJsonPath('data.expected_cash', 100)->assertJsonPath('data.declared_cash', null)
            ->assertJsonPath('data.declared_variance', null)->assertJsonPath('data.received_cash', null);
        $this->postJson("$url/force-close", $reason)->assertConflict();
        $this->postJson("$url/confirm", ['received_cash' => 95])->assertForbidden();
        $action = PartnerActivity::where('action', 'shift.force_close')->sole();
        $this->assertSame($own, $action->shift_id);
        $this->assertSame($id, $action->targets['shift_id']);
        $this->assertSame($this->staff->id, $action->targets['staff_id']);
        $this->assertStringNotContainsString($reason['reason'], json_encode($action->targets));
        Sanctum::actingAs($this->staff);
        $this->postJson(self::EXPENSES, self::COST)->assertConflict();
        $this->postJson(self::SHIFTS)->assertCreated();
        Sanctum::actingAs($this->owner);
        $this->getJson(self::SHIFTS.'?open_for_hours=12')->assertOk()->assertJsonCount(0, 'data');
        $this->postJson("$url/confirm", ['received_cash' => 95])->assertOk()->assertJsonPath('data.variance', -5);
    }

    public function test_preexisting_orphaned_drawer_is_not_resumed_when_the_employee_is_reactivated(): void
    {
        $id = $this->postJson(self::SHIFTS, ['staff_id' => $this->staff->id, 'opening_cash' => 15])
            ->assertCreated()->json('data.id');
        $this->staff->update(['status' => 'inactive']);
        $this->patchJson(self::API."/staff/{$this->staff->id}/toggle-status")->assertOk()
            ->assertJsonPath('data.status', 'active')->assertJsonPath('data.closed_shift_id', $id);
        $this->assertDatabaseHas('shifts', [
            'id' => $id, 'status' => 'closed', 'expected_cash' => 15, 'declared_cash' => null,
        ]);
        Sanctum::actingAs($this->staff->fresh());
        $this->postJson(self::EXPENSES, self::COST)->assertConflict()->assertJsonPath('code', 'shift_required');
    }

    public static function accountChanges(): array
    {
        return [
            'disabled in edit' => ['staff.update', 'staff_disabled'],
            'disabled by toggle' => ['staff.toggle_status', 'staff_disabled'],
            'soft-deleted' => ['staff.destroy', 'staff_deleted'],
        ];
    }

    #[DataProvider('accountChanges')]
    public function test_disabling_or_deleting_staff_freezes_their_open_drawer_without_fabricating_a_count(string $action, string $type): void
    {
        Sanctum::actingAs($this->staff);
        $id = $this->postJson(self::SHIFTS, ['opening_cash' => 50])->assertCreated()->json('data.id');
        $this->postJson(self::EXPENSES, self::COST)->assertCreated();
        $this->staff->createToken('staff-session');
        Sanctum::actingAs($this->owner);
        $url = self::API."/staff/{$this->staff->id}";
        $response = match ($action) {
            'staff.destroy' => $this->deleteJson($url),
            'staff.update' => $this->patchJson($url, ['status' => 'inactive']),
            'staff.toggle_status' => $this->patchJson("$url/toggle-status"),
        };
        $response->assertOk()->assertJsonPath('data.closed_shift_id', $id);
        $this->assertSame(0, $this->staff->tokens()->count());
        $this->assertSame($id, PartnerActivity::where('action', $action)->sole()->targets['shift_id']);
        $this->getJson(self::SHIFTS."/$id")->assertOk()->assertJsonPath('data.staff_name', $this->staff->name)
            ->assertJsonPath('data.status', 'closed')->assertJsonPath('data.close_type', $type)
            ->assertJsonPath('data.closed_by_user_id', $this->owner->id)
            ->assertJsonPath('data.declared_cash', null)->assertJsonPath('data.received_cash', null)
            ->assertJsonPath('data.drawer_expenses', 4.125)->assertJsonPath('data.expected_cash', 45.875);
        $this->postJson(self::SHIFTS, ['staff_id' => $this->staff->id])->assertNotFound();
        $this->postJson(self::SHIFTS."/$id/confirm", ['received_cash' => '45.750'])
            ->assertOk()->assertJsonPath('data.variance', -0.125);
        if ($type === 'staff_disabled') {
            $this->patchJson("$url/toggle-status")->assertOk()->assertJsonPath('data.closed_shift_id', null);
            $this->postJson(self::SHIFTS, ['staff_id' => $this->staff->id])->assertCreated();
            $this->assertSame('confirmed', Shift::findOrFail($id)->status);
        }
    }
}
