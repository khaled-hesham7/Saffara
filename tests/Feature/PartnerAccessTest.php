<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\RecurringSchedule;
use App\Models\Tenant;
use App\Models\User;
use App\Support\PartnerPermissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PartnerAccessTest extends TestCase
{
    use RefreshDatabase;

    private Tenant $tenant;
    private User $owner;
    private User $staff;

    protected function setUp(): void
    {
        parent::setUp();
        $this->tenant = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000810']);
        $this->owner = User::factory()->for($this->tenant)->create()->assignRole('tenant_owner');
        $this->tenant->update(['owner_id' => $this->owner->id]);
        $this->staff = User::factory()->for($this->tenant)->create()->assignRole('tenant_staff');
    }

    public function test_every_partner_route_has_an_owner_bypass_and_an_assignable_permission(): void
    {
        $used = [];
        foreach (Route::getRoutes() as $route) {
            if (!str_starts_with($route->uri(), 'api/v1/partner/')) {
                continue;
            }
            $middleware = $route->gatherMiddleware();
            $this->assertContains('role:tenant_owner|tenant_staff', $middleware, $route->uri());
            $gate = collect($middleware)->first(fn ($name) => str_starts_with($name, 'role_or_permission:tenant_owner|'));
            $this->assertNotNull($gate, $route->uri());
            $used = array_merge($used, explode('|', Str::after($gate, 'tenant_owner|')));
        }

        $expected = array_keys(PartnerPermissions::catalog());
        $this->assertEqualsCanonicalizing($expected, array_unique($used));
        $this->assertEqualsCanonicalizing($expected, $this->owner->getAllPermissions()->pluck('name')->all());
        $this->assertTrue($this->staff->getAllPermissions()->isEmpty());
        Sanctum::actingAs($this->owner);
        $items = $this->getJson('/api/v1/partner/staff/permissions-list')->assertOk()->json('data');
        $this->assertEqualsCanonicalizing($expected, array_column($items, 'name'));
    }

    public function test_real_staff_token_follows_grants_and_revocation_and_never_reads_other_clubs(): void
    {
        $pitch = Pitch::factory()->for($this->tenant)->create(['status' => 'active']);
        $other = Pitch::factory()->for(Tenant::factory()->create(['phone' => '01000000811']))->create();
        $url = "/api/v1/partner/pitches/{$pitch->id}";
        $account = "/api/v1/partner/staff/{$this->staff->id}";
        $ownerToken = $this->owner->createToken('owner')->plainTextToken;
        $login = $this->postJson('/api/v1/auth/login', ['login' => $this->staff->email, 'password' => 'password'])
            ->assertOk()->assertJsonPath('data.permissions', [])->assertJsonMissingPath('data.tenant.subscription_price');
        $staffToken = $login->json('data.token');
        $this->withToken($staffToken)->getJson($url)->assertForbidden();
        $this->getJson('/api/v1/partner/shifts')->assertForbidden();
        $this->getJson('/api/v1/auth/me')->assertOk()->assertJsonMissingPath('data.tenant.commission_rate');

        $this->app['auth']->forgetGuards();
        $this->withToken($ownerToken)->patchJson($account, ['permissions' => ['pitches.view']])->assertOk();
        $this->app['auth']->forgetGuards();
        $this->withToken($staffToken)->getJson($url)->assertOk();
        $this->getJson("/api/v1/partner/pitches/{$other->id}")->assertForbidden();
        $this->getJson('/api/v1/auth/me')->assertOk()->assertJsonPath('data.permissions', ['pitches.view']);
        $this->postJson($url, ['name' => 'Forbidden'])->assertForbidden();
        $this->deleteJson($url)->assertForbidden();

        $this->app['auth']->forgetGuards();
        $this->withToken($ownerToken)->patchJson($account, ['permissions' => []])->assertOk();
        $this->app['auth']->forgetGuards();
        $this->withToken($staffToken)->getJson($url)->assertForbidden();
        $this->getJson('/api/v1/auth/me')->assertOk()->assertJsonPath('data.permissions', []);
    }

    public function test_viewing_the_calendar_does_not_reveal_individual_or_recurring_customer_details(): void
    {
        $pitch = Pitch::factory()->for($this->tenant)->create();
        $date = now()->addDay()->toDateString();
        $slot = PitchSlot::factory()->for($pitch)->booked()->create([
            'date' => $date, 'start_time' => '18:00', 'end_time' => '19:00',
        ]);
        $booking = Booking::factory()->for($this->tenant)->for($pitch)->create(['pitch_slot_id' => $slot->id]);
        $schedule = RecurringSchedule::factory()->for($this->tenant)->for($pitch)->create();
        PitchSlot::factory()->for($pitch)->booked()->create([
            'date' => $date, 'start_time' => '20:00', 'end_time' => '21:00',
            'is_recurring' => true, 'recurring_schedule_id' => $schedule->id,
        ]);
        $url = "/api/v1/partner/pitches/{$pitch->id}/slots?date={$date}";
        $this->staff->givePermissionTo('slots.view');
        Sanctum::actingAs($this->staff);
        $this->getJson($url)->assertOk()
            ->assertJsonPath('data.slots.0.status', 'booked')->assertJsonMissingPath('data.slots.0.booking')
            ->assertJsonPath('data.slots.1.is_recurring', true)->assertJsonMissingPath('data.slots.1.recurring');

        $this->staff->givePermissionTo('bookings.view');
        $this->getJson($url)->assertOk()->assertJsonPath('data.slots.0.booking.id', $booking->id)
            ->assertJsonMissingPath('data.slots.1.recurring');
        $this->staff->syncPermissions(['slots.view', 'recurring.view']);
        $this->getJson($url)->assertOk()->assertJsonMissingPath('data.slots.0.booking')
            ->assertJsonPath('data.slots.1.recurring.schedule_id', $schedule->id);
        Sanctum::actingAs($this->owner);
        $this->getJson($url)->assertOk()->assertJsonPath('data.slots.0.booking.id', $booking->id)
            ->assertJsonPath('data.slots.1.recurring.schedule_id', $schedule->id);
    }

    public function test_editing_a_pitch_or_recurring_contact_cannot_bypass_separate_action_permissions(): void
    {
        $pitch = Pitch::factory()->for($this->tenant)->create(['status' => 'active']);
        $schedule = RecurringSchedule::factory()->for($this->tenant)->for($pitch)->create();
        $url = "/api/v1/partner/pitches/{$pitch->id}";
        $scheduleUrl = "/api/v1/partner/recurring-schedules/{$schedule->id}";
        $this->staff->givePermissionTo(['pitches.update', 'recurring.update', 'shifts.self']);
        Sanctum::actingAs($this->staff);
        $this->postJson('/api/v1/partner/shifts')->assertCreated();
        $this->postJson($url, ['name' => 'Updated'])->assertOk();
        $this->postJson($url, ['status' => 'inactive'])->assertForbidden();
        $this->postJson($url, ['manual_day_price' => 999])->assertForbidden();
        $this->patchJson("$url/toggle-status")->assertForbidden();
        $this->deleteJson($url)->assertForbidden();
        $this->patchJson($scheduleUrl, ['customer_name' => 'New name', 'status' => 'active'])->assertOk();
        $this->patchJson($scheduleUrl, ['status' => 'paused'])->assertForbidden();
        $this->patchJson($scheduleUrl, ['status' => 'cancelled'])->assertForbidden();
        $this->assertSame('active', $pitch->refresh()->status);
        $this->assertSame('active', $schedule->refresh()->status);
        $this->staff->givePermissionTo('pitches.toggle_status');
        $this->patchJson("$url/toggle-status", ['status' => 'maintenance'])->assertOk();
    }
}
