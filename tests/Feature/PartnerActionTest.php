<?php

namespace Tests\Feature;

use App\Http\Middleware\PartnerAction;
use App\Models\PartnerActivity;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Middleware\RoleOrPermissionMiddleware;
use Tests\TestCase;

class PartnerActionTest extends TestCase
{
    use RefreshDatabase;

    private const API = '/api/v1/partner';
    private const CUSTOMER = ['customer_name' => 'ليلى', 'customer_phone' => '01000000008'];
    private Tenant $venue;
    private User $owner;
    private User $staff;
    private PitchSlot $slot;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(22, 30));
        $this->venue = Tenant::factory()->create([
            'status' => 'active', 'phone' => '01000000801', 'timezone' => 'Africa/Cairo', 'currency' => 'EGP',
        ]);
        $this->owner = User::factory()->for($this->venue)->create(['name' => 'عمر'])->assignRole('tenant_owner');
        $this->venue->update(['owner_id' => $this->owner->id]);
        $this->staff = User::factory()->for($this->venue)->create(['name' => 'سامح'])->assignRole('tenant_staff')
            ->givePermissionTo(['shifts.self', 'slots.view', 'slots.update_price', 'expenses.create',
                'bookings.view', 'bookings.manual_create', 'bookings.collect']);
        $pitch = Pitch::factory()->for($this->venue)->create([
            'status' => 'active', 'opening_time' => '14:00:00', 'closing_time' => '15:00:00',
            'slot_duration_minutes' => 60,
        ]);
        $this->slot = PitchSlot::factory()->for($pitch)->create([
            'date' => '2030-01-06', 'start_time' => '14:00:00', 'end_time' => '15:00:00',
            'manual_price' => 100, 'online_price' => 100,
        ]);
    }

    public function test_every_partner_write_requires_permission_before_the_shift_guard(): void
    {
        $checked = [];
        foreach (Route::getRoutes() as $route) {
            if (!str_starts_with($route->uri(), 'api/v1/partner/')
                || !array_intersect(['POST', 'PUT', 'PATCH', 'DELETE'], $route->methods())) {
                continue;
            }

            $pipeline = array_map(fn ($middleware) => explode(':', $middleware)[0],
                app('router')->gatherRouteMiddleware($route));
            $this->assertContains(PartnerAction::class, $pipeline, $route->uri());
            $this->assertContains(RoleOrPermissionMiddleware::class, $pipeline, $route->uri());
            $this->assertLessThan(array_search(PartnerAction::class, $pipeline),
                array_search(RoleOrPermissionMiddleware::class, $pipeline), $route->uri());
            $checked[] = $route->uri();
        }
        $this->assertContains('api/v1/partner/slots/{slot}/manual-book', $checked);
    }

    public function test_staff_cannot_borrow_a_shift_or_act_after_closing_and_reads_still_require_permission(): void
    {
        $other = User::factory()->for($this->venue)->create()->assignRole('tenant_staff');
        $shifts = self::API.'/shifts';
        $slot = self::API."/slots/{$this->slot->id}";
        Sanctum::actingAs($this->owner);
        $otherShift = $this->postJson($shifts, ['staff_id' => $other->id])->assertCreated()->json('data.id');
        $event = PartnerActivity::sole();
        $this->assertSame('عمر', $event->actor_name);
        $this->assertNull($event->shift_id);
        $this->assertSame($otherShift, $event->targets['shift_id']);
        $this->assertSame($other->id, $event->targets['staff_id']);

        Sanctum::actingAs($this->staff);
        $this->getJson(self::API.'/bookings')->assertOk();
        $this->getJson(self::API.'/activity')->assertForbidden();
        $this->patchJson("$slot/toggle-block")->assertForbidden();
        $this->postJson($shifts, ['staff_id' => $other->id])->assertForbidden();
        $fake = ['staff_id' => $other->id, 'shift_id' => $otherShift, 'actor_id' => $this->owner->id];
        $this->postJson("$slot/manual-book", self::CUSTOMER + $fake)
            ->assertConflict()->assertJsonPath('code', 'shift_required');
        $this->patchJson("$slot/update-price", ['manual_price' => 80] + $fake)
            ->assertConflict()->assertJsonPath('code', 'shift_required');
        $this->postJson(self::API.'/expenses', ['category' => 'rent', 'amount' => 50] + $fake)
            ->assertConflict()->assertJsonPath('code', 'shift_required');
        $this->assertDatabaseCount('bookings', 0);
        $this->assertDatabaseCount('expenses', 0);
        $this->assertDatabaseCount('partner_actions', 1);
        $this->assertSame(100.0, (float) $this->slot->refresh()->manual_price);

        $this->staff->givePermissionTo('shifts.manage');
        $this->postJson("$shifts/$otherShift/close", ['declared_cash' => 0])
            ->assertConflict()->assertJsonPath('code', 'shift_required');
        $this->postJson($shifts, ['staff_id' => $other->id])
            ->assertConflict()->assertJsonPath('code', 'shift_required');
        $own = $this->postJson($shifts)->assertCreated()->json('data.id');
        $this->postJson($shifts)->assertConflict();
        $this->patchJson("$slot/update-price", ['manual_price' => -1])->assertUnprocessable();
        $this->patchJson("$slot/update-price", ['manual_price' => 80] + $fake)->assertOk();
        $this->postJson("$shifts/$own/close", ['declared_cash' => 0])->assertOk();
        $this->patchJson("$slot/update-price", ['manual_price' => 90, 'shift_id' => $own])
            ->assertConflict()->assertJsonPath('code', 'shift_required');
        $this->assertSame(80.0, (float) $this->slot->refresh()->manual_price);
        $this->assertDatabaseCount('partner_actions', 4);
        $this->assertSame(['shift.store', 'slot.update_price', 'shift.close'],
            PartnerActivity::where('actor_id', $this->staff->id)->where('shift_id', $own)->orderBy('id')->pluck('action')->all());
    }

    public function test_owner_shift_is_optional_and_a_one_day_release_keeps_both_schedule_and_slot_ids(): void
    {
        Sanctum::actingAs($this->owner);
        $url = self::API.'/recurring-schedules';
        $id = $this->postJson($url, self::CUSTOMER + [
            'pitch_id' => $this->slot->pitch_id, 'day_of_week' => 0, 'start_time' => '14:00',
        ])->assertCreated()->json('data.id');
        $shift = $this->postJson(self::API.'/shifts')->assertCreated()->json('data.id');
        $this->postJson("$url/$id/release-date", ['date' => '2030-01-06'])->assertOk();
        $this->getJson(self::API.'/activity')->assertOk()->assertJsonPath('meta.total', 3)
            ->assertJsonPath('data.0.actor.shift_id', $shift)
            ->assertJsonPath('data.0.action', 'recurring_schedule.release_date')
            ->assertJsonPath('data.0.targets.recurring_schedule_id', $id)
            ->assertJsonPath('data.0.targets.slot_id', $this->slot->id)
            ->assertJsonPath('data.0.targets.date', '2030-01-06')
            ->assertJsonPath('data.2.actor.name', 'عمر')
            ->assertJsonPath('data.2.actor.shift_id', null);
    }

    public function test_history_filters_and_receipts_keep_the_authenticated_actor_without_duplicate_or_sensitive_data(): void
    {
        Sanctum::actingAs($this->staff);
        $shift = $this->postJson(self::API.'/shifts')->assertCreated()->json('data.id');
        $id = $this->postJson(self::API."/slots/{$this->slot->id}/manual-book", self::CUSTOMER)
            ->assertCreated()->json('data.booking.id');
        $pay = self::API."/bookings/$id/payments";
        $data = ['amount' => 80, 'notes' => 'private-note', 'idempotency_key' => 'private-key'];
        $receipt = $this->postJson($pay, $data)->assertCreated()->json('data.0.id');
        $this->postJson($pay, $data)->assertOk()->assertJsonPath('replayed', true);
        $this->postJson(self::API."/shifts/$shift/close", ['declared_cash' => 80])->assertOk();
        $this->staff->update(['name' => 'اسم جديد']);
        $this->staff->givePermissionTo('activity.view');
        $history = self::API.'/activity';
        $this->getJson($history.'?action=collection.collect')->assertOk()->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.targets.payment_ids', [$receipt])->assertJsonPath('data.0.targets.booking_ids', [$id]);

        Sanctum::actingAs($this->owner);
        $this->getJson(self::API."/pitches/{$this->slot->pitch_id}/slots?date=2030-01-06")
            ->assertOk()->assertJsonPath('data.slots.0.booking.created_by_actor.name', 'سامح');
        $this->getJson($history."?actor_id={$this->staff->id}&shift_id=$shift&date_from=2030-01-05&date_to=2030-01-05")
            ->assertOk()->assertJsonPath('meta.total', 4)
            ->assertJsonPath('data.2.action', 'slot.manual_book')
            ->assertJsonPath('data.2.targets.slot_ids', [$this->slot->id])
            ->assertJsonPath('data.2.targets.booking_id', $id)
            ->assertJsonPath('data.2.actor.name', 'سامح')
            ->assertJsonPath('data.2.actor.role', 'tenant_staff')
            ->assertJsonPath('data.2.actor.shift_id', $shift)
            ->assertDontSee('private-note')->assertDontSee('private-key')->assertDontSee(self::CUSTOMER['customer_phone']);
        $this->getJson($history.'?date_to=2030-01-04')->assertOk()->assertJsonPath('meta.total', 0);
        $this->getJson($history.'?date_from=2030-01-05&date_to=2030-01-04')->assertUnprocessable();

        $other = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000802']);
        $outsider = User::factory()->for($other)->create()->assignRole('tenant_owner');
        $other->update(['owner_id' => $outsider->id]);
        Sanctum::actingAs($outsider);
        $this->getJson($history."?shift_id=$shift")->assertOk()->assertJsonPath('meta.total', 0);
    }
}
