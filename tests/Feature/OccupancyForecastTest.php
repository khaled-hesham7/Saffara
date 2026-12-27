<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\RecurringSchedule;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class OccupancyForecastTest extends TestCase
{
    use RefreshDatabase;

    private const URL = '/api/v1/partner/analytics/forecast';

    private Tenant $tenant;
    private Pitch $pitch;

    protected function setUp(): void
    {
        parent::setUp();
        // Saturday, 5 January 2030 at 00:30 in Kuwait.
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(21, 30));
        $this->tenant = Tenant::factory()->create([
            'status' => 'active', 'phone' => '01000000701',
            'country_code' => 'KW', 'timezone' => 'Asia/Kuwait', 'currency' => 'KWD',
        ]);
        $owner = User::factory()->for($this->tenant)->create()->assignRole('tenant_owner');
        $this->tenant->update(['owner_id' => $owner->id]);
        Sanctum::actingAs($owner);
        $this->pitch = $this->pitch($this->tenant);
    }

    public function test_windows_use_real_published_inventory_through_day_sixty_and_count_unpaid_weekly_holds_once(): void
    {
        $this->book('2030-01-05');
        $schedule = RecurringSchedule::factory()->for($this->tenant)->for($this->pitch)->create();
        $this->slot('2030-01-11')->update([
            'status' => 'booked', 'is_recurring' => true, 'recurring_schedule_id' => $schedule->id,
        ]);
        $this->slot('2030-01-11', 21)->update(['status' => 'blocked_all']);
        $this->slot('2030-01-12');
        $this->book('2030-02-03');
        $this->slot('2030-02-04');
        $this->book('2030-03-05');
        $this->slot('2030-03-05', 21);
        $this->book('2030-03-06'); // Day 61, even though a row already exists.

        $this->getJson(self::URL)->assertOk()
            ->assertJsonCount(3, 'data.windows')
            ->assertJsonPath('data.windows.0.date_from', '2030-01-05')
            ->assertJsonPath('data.windows.0.date_to', '2030-01-11')
            ->assertJsonPath('data.windows.0.days_with_slots', 2)
            ->assertJsonPath('data.windows.0.recurring_hours', 1)
            ->assertJsonPath('data.windows.0.booked_hours', 2)
            ->assertJsonPath('data.windows.0.blocked_hours', 1)
            ->assertJsonPath('data.windows.0.occupancy_rate', 100)
            ->assertJsonPath('data.windows.1.date_to', '2030-02-03')
            ->assertJsonPath('data.windows.1.booked_hours', 3)
            ->assertJsonPath('data.windows.1.occupancy_rate', 75)
            ->assertJsonPath('data.windows.2.date_to', '2030-03-05')
            ->assertJsonPath('data.windows.2.days_with_slots', 6)
            ->assertJsonPath('data.windows.2.booked_hours', 4)
            ->assertJsonPath('data.windows.2.recurring_minutes', 60)
            ->assertJsonPath('data.windows.2.free_hours', 3)
            ->assertJsonPath('data.windows.2.occupancy_rate', 57.14)
            ->assertJsonPath('data.next_available_date', '2030-01-12')
            ->assertJsonPath('data.fully_booked_dates', ['2030-01-05', '2030-01-11', '2030-02-03']);
        $this->assertDatabaseCount('pitch_slots', 9);
        $this->assertDatabaseCount('bookings', 4);
    }

    public function test_overnight_tail_is_upcoming_but_under_its_original_operating_date_and_pending_is_not_sold(): void
    {
        $this->book('2030-01-04');
        $this->slot('2030-01-04', 0); // Already started.
        $this->book('2030-01-05');
        $this->slot('2030-01-05', 21)->update(['locked_until' => now()->addMinutes(5)]);
        $pending = $this->slot('2030-01-05', 22);
        Booking::factory()->for($this->tenant)->for($this->pitch)->create([
            'pitch_slot_id' => $pending->id, 'status' => 'pending_payment',
        ]);
        $this->slot('2030-01-06')->update(['status' => 'blocked_all']);
        $this->slot('2030-01-07')->update(['status' => 'blocked_online']);
        $this->slot('2030-01-04', 1);

        $this->getJson(self::URL)->assertOk()
            ->assertJsonPath('data.windows.0.days_with_slots', 3)
            ->assertJsonPath('data.windows.0.booked_hours', 1)
            ->assertJsonPath('data.windows.0.free_hours', 2)
            ->assertJsonPath('data.windows.0.held_hours', 2)
            ->assertJsonPath('data.windows.0.blocked_hours', 1)
            ->assertJsonPath('data.fully_booked_dates', [])
            ->assertJsonPath('data.carryover_date', '2030-01-04')
            ->assertJsonPath('data.next_available_date', '2030-01-04')
            ->assertJsonPath('data.next_available_slot.pitch_id', $this->pitch->id)
            ->assertJsonPath('data.next_available_slot.starts_at_local', '2030-01-05T01:00:00+03:00');
    }

    public function test_earliest_slot_uses_real_start_time_then_pitch_id_not_the_first_clock_time(): void
    {
        $this->slot('2030-01-05', 1); // On the 6th at 01:00 local time.
        $this->slot('2030-01-05', 20, $this->pitch($this->tenant));
        $this->slot('2030-01-05', 20);

        $this->getJson(self::URL)->assertOk()
            ->assertJsonPath('data.next_available_slot.pitch_id', $this->pitch->id)
            ->assertJsonPath('data.next_available_slot.operating_date', '2030-01-05')
            ->assertJsonPath('data.next_available_slot.starts_at_local', '2030-01-05T20:00:00+03:00')
            ->assertJsonPath('data.next_available_slot.duration_minutes', 60);
    }

    public function test_missing_inventory_is_not_free_or_sold_out_and_foreign_inventory_never_counts(): void
    {
        $other = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000702']);
        $foreignPitch = $this->pitch($other);
        $this->slot('2030-01-05', 20, $foreignPitch);
        $this->getJson(self::URL.'?pitch_id='.$foreignPitch->id)->assertUnprocessable()
            ->assertJsonValidationErrors('pitch_id');
        $this->getJson(self::URL.'?period=year')->assertUnprocessable()
            ->assertJsonValidationErrors('period');
        $this->getJson(self::URL)->assertOk()
            ->assertJsonPath('data.windows.2.days_with_slots', 0)
            ->assertJsonPath('data.windows.2.total_minutes', 0)
            ->assertJsonPath('data.windows.2.occupancy_rate', null)
            ->assertJsonPath('data.next_available_slot', null)
            ->assertJsonPath('data.fully_booked_dates', []);
        $this->assertDatabaseCount('pitch_slots', 1);

        $this->book('2030-01-05');
        $this->slot('2030-01-05', 20, $this->pitch($this->tenant));
        $this->slot('2030-01-06', 20, $this->pitch($this->tenant, 'maintenance'));
        $this->getJson(self::URL)->assertOk()
            ->assertJsonPath('data.windows.0.occupancy_rate', 50)
            ->assertJsonPath('data.windows.0.blocked_minutes', 60)
            ->assertJsonPath('data.fully_booked_dates', []);
        $this->getJson(self::URL.'?pitch_id='.$this->pitch->id)->assertOk()
            ->assertJsonPath('data.windows.0.occupancy_rate', 100)
            ->assertJsonPath('data.fully_booked_dates', ['2030-01-05'])
            ->assertJsonPath('data.next_available_date', null);
    }

    private function pitch(Tenant $tenant, string $status = 'active'): Pitch
    {
        return Pitch::factory()->for($tenant)->create([
            'status' => $status, 'opening_time' => '20:00:00', 'closing_time' => '02:00:00',
        ]);
    }

    private function book(string $date): void
    {
        $slot = $this->slot($date);
        $slot->update(['status' => 'booked']);
        Booking::factory()->for($this->tenant)->for($this->pitch)->create(['pitch_slot_id' => $slot->id]);
    }

    private function slot(string $date, int $hour = 20, ?Pitch $pitch = null): PitchSlot
    {
        return PitchSlot::factory()->for($pitch ?? $this->pitch)->create([
            'date' => $date,
            'start_time' => sprintf('%02d:00:00', $hour),
            'end_time' => sprintf('%02d:00:00', $hour + 1),
        ]);
    }
}
