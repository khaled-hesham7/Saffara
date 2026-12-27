<?php

namespace Tests\Feature;

use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use App\Services\BookingService;
use App\Services\PitchSlotService;
use App\Services\RecurringScheduleService;
use App\Support\VenueTime;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RollingBookingWindowTest extends TestCase
{
    use RefreshDatabase;

    private Tenant $tenant;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(21, 30));
        $this->tenant = Tenant::factory()->create([
            'phone' => '01000000888', 'status' => 'active', 'timezone' => 'Africa/Cairo',
        ]);
        Sanctum::actingAs(User::factory()->for($this->tenant)->create()->assignRole('tenant_owner'));
    }

    private function pitch(string $status = 'active'): Pitch
    {
        return Pitch::factory()->for($this->tenant)->create([
            'status' => $status, 'opening_time' => '15:00:00',
            'closing_time' => '17:00:00', 'slot_duration_minutes' => 60,
        ]);
    }

    public function test_creation_generates_exactly_sixty_operating_days_and_search_is_consistent(): void
    {
        $this->postJson('/api/v1/partner/pitches', [
            'name' => 'Cairo', 'sport_type' => 'football', 'night_start_at' => '16:00',
            'opening_time' => '15:00', 'closing_time' => '17:00', 'slot_duration_minutes' => 60,
            'manual_day_price' => 250, 'manual_night_price' => 300,
            'online_day_price' => 200, 'online_night_price' => 270,
        ])->assertCreated();

        $pitch = Pitch::sole();
        $this->assertSame(120, $pitch->slots()->count());
        $this->assertSame(60, $pitch->slots()->distinct()->count('date'));
        $this->assertSame('2030-01-04', $pitch->slots()->min('date'));
        $this->assertSame('2030-03-04', $pitch->slots()->max('date'));
        $this->getJson('/api/v1/player/explore?date=2030-02-18')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson("/api/v1/player/pitches/{$pitch->id}/available-slots?date=2030-03-04")
            ->assertOk()->assertJsonPath('data.available_count', 2);
        $this->getJson("/api/v1/partner/pitches/{$pitch->id}/slots?date=2030-03-04")
            ->assertOk()->assertJsonCount(2, 'data.slots');
        $this->artisan('slots:generate --days=90')->assertExitCode(2);
        $this->assertDatabaseCount('pitch_slots', 120);
    }

    public function test_rollover_adds_only_one_day_per_local_midnight_preserving_history_and_overrides(): void
    {
        $pitch = $this->pitch();
        $other = Tenant::factory()->create(['phone' => '01000000889', 'status' => 'active', 'timezone' => 'Asia/Kuwait']);
        $kuwait = $this->pitch();
        $kuwait->update(['tenant_id' => $other->id]);
        $inactive = $this->pitch('inactive');
        $this->artisan('slots:generate')->assertSuccessful();
        $this->assertSame(0, $inactive->slots()->count());
        $this->assertSame('2030-03-05', $kuwait->slots()->max('date'));
        $custom = $pitch->slots()->where('date', '2030-02-10')->firstOrFail();
        $custom->update(['status' => 'blocked_all', 'manual_price' => 875]);
        $this->travel(30)->minutes();
        $this->artisan('slots:generate --rollover')->assertSuccessful();
        $this->assertSame(122, $pitch->slots()->count());
        $this->assertSame(120, $kuwait->slots()->count());
        $this->assertSame(60, $pitch->slots()->where('date', '>=', '2030-01-05')->distinct()->count('date'));
        $this->assertSame('2030-03-05', $pitch->slots()->max('date'));
        $this->artisan('slots:generate --rollover')->assertSuccessful();
        $this->assertSame(122, $pitch->slots()->count());
        $this->assertSame('blocked_all', $custom->refresh()->status);
        $this->assertEquals(875, $custom->manual_price);

        // Restart a sleeping scheduler well after both local midnights.
        $this->travel(2)->days();
        $this->travel(6)->hours();
        $this->artisan('slots:generate --rollover')->assertSuccessful();
        $this->assertSame(126, $pitch->slots()->count());
        $this->artisan('slots:generate --rollover')->expectsOutput('Process completed successfully! Total new slots generated: 0')->assertSuccessful();
        $this->assertSame('2030-03-07', $pitch->slots()->max('date'));
        $this->patchJson("/api/v1/partner/pitches/{$inactive->id}/toggle-status", ['status' => 'active'])->assertOk();
        $this->assertSame(120, $inactive->slots()->count());
    }

    public function test_recurring_rule_covers_the_last_day_respects_exceptions_and_never_extends_inventory(): void
    {
        $pitch = $this->pitch();
        $this->artisan('slots:generate')->assertSuccessful();
        $recurring = app(RecurringScheduleService::class);
        $last = VenueTime::lastBookableDate($this->tenant);
        $schedule = $recurring->createRecurringSchedule($this->tenant, $pitch, [
            'day_of_week' => $last->dayOfWeek, 'start_time' => '15:00',
            'customer_name' => 'Regular', 'customer_phone' => '01000000005',
        ]);
        $this->assertSame(9, $schedule->slots()->count());
        $this->assertSame('booked', $schedule->slots()->where('date', $last->toDateString())->sole()->status);
        $released = $recurring->releaseRecurringByDate($schedule, $last->toDateString());
        $this->artisan('schedules:apply --weeks=20')->assertSuccessful();
        $this->assertSame('available', $released->refresh()->status);
        $future = $last->copy()->addWeek()->toDateString();
        $this->postJson("/api/v1/partner/recurring-schedules/{$schedule->id}/release-date", ['date' => $future])
            ->assertUnprocessable();
        $this->assertDatabaseCount('pitch_slots', 120);
        $this->travel(7)->days();
        $this->artisan('slots:generate')->assertSuccessful();
        $this->assertSame('booked', $schedule->slots()->where('date', $future)->sole()->status);
        $this->assertSame('available', $released->refresh()->status);
    }

    public function test_expired_unpaid_checkout_reopens_without_overwriting_confirmed_bookings(): void
    {
        $pitch = $this->pitch();
        $this->artisan('slots:generate')->assertSuccessful();
        $slot = $pitch->slots()->where('date', '2030-01-05')->firstOrFail();
        $player = User::factory()->create();
        $booking = app(BookingService::class)->createOnlineBooking($slot, $player);
        $this->assertTrue($slot->refresh()->isLocked());
        $this->assertFalse(app(PitchSlotService::class)->lockSlotForCheckout($slot, $player));
        $this->assertFalse(PitchSlot::whereKey($slot->id)->bookableOnline($this->tenant)->exists());
        $this->travel(5)->minutes();
        $this->assertFalse(PitchSlot::whereKey($slot->id)->bookableOnline($this->tenant)->exists());
        $this->patchJson("/api/v1/partner/slots/{$slot->id}/toggle-block")->assertUnprocessable();
        $this->postJson("/api/v1/partner/pitches/{$pitch->id}/slots/toggle-day", [
            'date' => '2030-01-05', 'action' => 'block',
        ])->assertOk();
        $this->assertNotNull($slot->refresh()->locked_until);
        $this->artisan('slots:release-locks')->assertSuccessful();
        $this->assertSame('cancelled', $booking->refresh()->status);
        $this->assertTrue(PitchSlot::whereKey($slot->id)->bookableOnline($this->tenant)->exists());
        $confirmed = app(BookingService::class)->createOnlineBooking($slot, $player);
        $confirmed->update(['status' => 'confirmed']);
        $slot->update(['status' => 'booked']);
        $this->travel(6)->minutes();
        $this->artisan('slots:release-locks')->assertSuccessful();
        $this->assertSame('confirmed', $confirmed->refresh()->status);
        $this->assertSame('booked', $slot->refresh()->status);
    }
}
