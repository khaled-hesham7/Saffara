<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\RecurringSchedule;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class OccupancyReportTest extends TestCase
{
    use RefreshDatabase;

    private const API = '/api/v1/partner/analytics/';
    private Tenant $venue;
    private Pitch $pitch;
    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(Carbon::parse('2030-05-15 12:00:00', 'UTC'));
        $this->venue = Tenant::factory()->create([
            'status' => 'active', 'timezone' => 'Asia/Kuwait', 'phone' => '01000000901',
        ]);
        $this->owner = User::factory()->for($this->venue)->create()->assignRole('tenant_owner');
        $this->venue->update(['owner_id' => $this->owner->id]);
        Sanctum::actingAs($this->owner);
        $this->pitch = Pitch::factory()->for($this->venue)->create([
            'name' => 'Court A', 'status' => 'active', 'opening_time' => '08:00:00', 'closing_time' => '02:00:00',
        ]);
    }

    public function test_hours_and_types_use_actual_slot_minutes_not_payment_count_or_creation_date(): void
    {
        $slot = $this->slot('11:30', '13:00', 'booked');
        $this->booking($slot, ['status' => 'cancelled', 'paid_amount' => 0]); // Abandoned online checkout.
        $this->booking($slot, ['status' => 'cancelled']);
        $this->booking($slot, ['booking_type' => 'manual', 'paid_amount' => 0, 'deposit_amount' => 0]);
        $this->booking($this->slot('15:15', '16:00', 'booked'), ['status' => 'completed']);
        $this->slot('17:00', '18:00', 'blocked_online');
        $this->slot('18:00', '19:00', 'blocked_all');
        $this->booking($this->slot('19:00', '19:30'), ['status' => 'pending_payment']);
        $this->slot('23:30', '01:00');
        $removed = $this->slot('10:00', '11:30');
        $this->booking($removed, ['status' => 'cancelled', 'booking_type' => 'manual', 'paid_amount' => 0]);
        $removed->delete();

        foreach ([20, 21] as $hour) {
            $schedule = RecurringSchedule::factory()->for($this->venue)->for($this->pitch)->create([
                'customer_phone' => '01022222222', 'start_time' => "$hour:00:00", 'end_time' => ($hour + 1).':00:00',
                'start_date' => '2030-05-01', 'end_date' => null, 'day_of_week' => 1,
            ]);
            $fixed = $this->slot("$hour:00", ($hour + 1).':00', 'booked');
            $fixed->update(['is_recurring' => true, 'recurring_schedule_id' => $schedule->id]);
            if ($hour === 21) {
                $this->booking($fixed, ['booking_type' => 'manual', 'recurring_schedule_id' => $schedule->id]);
            }
        }

        $this->getJson(self::API.'summary')->assertOk()
            ->assertJsonPath('data.total_minutes', 495)->assertJsonPath('data.capacity_minutes', 435)
            ->assertJsonPath('data.booked_hours', 4.25)->assertJsonPath('data.free_hours', 2.5)
            ->assertJsonPath('data.blocked_hours', 1)->assertJsonPath('data.held_minutes', 30)
            ->assertJsonPath('data.occupancy_rate', 58.62)->assertJsonPath('data.booking_count', 4)
            ->assertJsonPath('data.cancelled_count', 2)->assertJsonPath('data.operating_days', 1)
            ->assertJsonPath('data.average_booked_hours', 4.25)->assertJsonPath('data.previous.occupancy_rate', null)
            ->assertJsonPath('data.change.occupancy_points', null)->assertJsonPath('data.change.booked_minutes_percent', null);
        $this->getJson(self::API.'booking-types')->assertOk()
            ->assertJsonPath('data.booking_count', 4)->assertJsonPath('data.booked_minutes', 255)
            ->assertJsonPath('data.types.manual.booked_minutes', 90)->assertJsonPath('data.types.online.booked_minutes', 45)
            ->assertJsonPath('data.types.recurring.booked_minutes', 120)->assertJsonPath('data.types.recurring.share_percent', 47.06)
            ->assertJsonPath('data.current_weekly.customer_count', 1)->assertJsonPath('data.current_weekly.schedule_count', 2)
            ->assertJsonPath('data.current_weekly.weekly_minutes', 120)->assertDontSee('01022222222');
        $this->assertDatabaseCount('pitch_slots', 9);
    }

    public function test_today_and_previous_are_cut_at_the_same_local_time_and_forecast_is_disjoint(): void
    {
        $this->booking($this->slot('10:00', '11:00', 'booked', '2030-05-14'));
        $this->slot('11:00', '12:00', 'available', '2030-05-14');
        $this->booking($this->slot('18:00', '19:00', 'booked', '2030-05-14'));
        $this->booking($this->slot('13:00', '14:30', 'booked', '2030-05-15'));
        $this->slot('14:30', '15:00', 'blocked_manual', '2030-05-15');
        $this->booking($this->slot('16:00', '17:00', 'booked', '2030-05-15'));
        $this->getJson(self::API.'summary?period=today')->assertOk()
            ->assertJsonPath('data.booked_hours', 1.5)->assertJsonPath('data.occupancy_rate', 75)
            ->assertJsonPath('data.previous.booked_minutes', 60)->assertJsonPath('data.previous.occupancy_rate', 50)
            ->assertJsonPath('data.previous.cutoff_local', '2030-05-14T15:00:00+03:00')
            ->assertJsonPath('data.change.occupancy_points', 25)->assertJsonPath('data.change.booked_minutes_percent', 50);
        $this->getJson(self::API.'forecast')->assertOk()->assertJsonPath('data.windows.0.booked_minutes', 60);
        $this->getJson(self::API.'summary?period=yesterday')->assertOk()->assertJsonPath('data.booked_minutes', 120);
    }

    public function test_overnight_clock_buckets_monthly_trends_and_pitch_rankings_share_the_operating_date(): void
    {
        $b = Pitch::factory()->for($this->venue)->create(['status' => 'active', 'name' => 'Court B']);
        $this->booking($this->slot('23:30', '01:00', 'booked', '2030-04-30'));
        $this->slot('21:00', '22:00', 'available', '2030-04-30');
        $this->booking($this->slot('19:00', '20:00', 'booked', '2030-05-01', $b));
        $this->slot('18:00', '19:00', 'available', '2030-05-01', $b);
        $this->getJson(self::API.'peak-times')->assertOk()
            ->assertJsonPath('data.busiest_month.month', '2030-04')->assertJsonPath('data.quietest_month.month', '2030-05')
            ->assertJsonPath('data.busiest_date.date', '2030-04-30')->assertJsonPath('data.busiest_weekday.day_of_week', 2)
            ->assertJsonPath('data.busiest_pitch.name', 'Court A')->assertJsonPath('data.busiest_hour.hour', 0);
        $this->getJson(self::API.'heatmap?period=year')->assertOk()->assertJsonCount(7, 'data.rows')
            ->assertJsonCount(24, 'data.rows.2.hours')->assertJsonPath('data.rows.2.hours.23.booked_minutes', 30)
            ->assertJsonPath('data.rows.2.hours.0.booked_minutes', 60)->assertJsonPath('data.rows.3.hours.0.occupancy_rate', null);
        $this->getJson(self::API.'trends?period=year&group_by=month')->assertOk()
            ->assertJsonCount(2, 'data.items')->assertJsonPath('data.items.0.date', '2030-04')
            ->assertJsonPath('data.items.0.booked_minutes', 90)->assertJsonPath('data.items.1.booked_minutes', 60);
        $this->getJson(self::API.'trends?period=year&group_by=year')->assertOk()
            ->assertJsonPath('data.items.0.date', '2030')->assertJsonPath('data.items.0.booked_minutes', 150);
        $b->delete();
        $this->getJson(self::API.'pitches?period=year')->assertOk()->assertJsonCount(2, 'data.items')
            ->assertJsonPath('data.items.0.occupancy_rate', 60)->assertJsonPath('data.items.1.occupancy_rate', 50)
            ->assertJsonPath('data.items.1.archived', true);
        $this->getJson(self::API."summary?period=year&pitch_id={$b->id}")->assertOk()
            ->assertJsonPath('data.booked_minutes', 60)->assertJsonPath('data.operating_days', 1);
    }

    public function test_reopening_preserves_only_the_actual_closed_slots_and_not_earlier_free_hours(): void
    {
        $this->slot('14:00', '15:00', 'available', '2030-05-15');
        $this->slot('15:00', '16:00', 'available', '2030-05-15');
        $this->slot('16:00', '17:00', 'available', '2030-05-15');
        $this->pitch->update(['status' => 'maintenance']);
        $this->travel(30)->minutes();
        $this->pitch->update(['status' => 'inactive']);
        $this->travel(30)->minutes();
        $this->pitch->update(['status' => 'active']);
        $this->assertDatabaseCount('pitch_closures', 1);
        $this->getJson(self::API.'summary?period=today')->assertOk()->assertJsonPath('data.blocked_minutes', 60)
            ->assertJsonPath('data.free_minutes', 120)->assertJsonPath('data.capacity_minutes', 120);
        $this->assertDatabaseCount('pitch_slots', 3);
    }

    public function test_changing_to_night_hours_does_not_move_elapsed_daytime_slots_into_the_forecast(): void
    {
        $this->travelTo(Carbon::parse('2030-05-15 18:00:00', 'UTC')); // 21:00 local
        $this->slot('10:00', '11:00', 'available', '2030-05-15');
        $this->pitch->update(['opening_time' => '20:00:00', 'closing_time' => '04:00:00']);
        $this->slot('01:00', '02:00', 'available', '2030-05-15');
        $this->getJson(self::API.'summary?period=today')->assertOk()->assertJsonPath('data.free_minutes', 60);
        $this->getJson(self::API.'forecast')->assertOk()->assertJsonPath('data.windows.0.free_minutes', 60)
            ->assertJsonPath('data.next_available_slot.starts_at_local', '2030-05-16T01:00:00+03:00');
    }

    public function test_operational_reporting_is_separate_from_finance_and_customer_access(): void
    {
        $staff = User::factory()->for($this->venue)->create()->assignRole('tenant_staff');
        $this->booking($this->slot('11:00', '12:00', 'booked'), ['customer_phone' => '01012349876']);
        $metrics = ['summary', 'peak-times', 'heatmap', 'trends', 'booking-types', 'pitches', 'forecast'];
        $staff->givePermissionTo('reports.financial_view');
        $this->app['auth']->forgetGuards();
        $this->withToken($staff->createToken('staff')->plainTextToken);
        foreach ($metrics as $metric) {
            $this->getJson(self::API.$metric)->assertForbidden();
        }

        $staff->syncPermissions(['reports.occupancy_view']);
        $this->app['auth']->forgetGuards();
        foreach ($metrics as $metric) {
            $this->getJson(self::API.$metric)->assertOk()->assertDontSee('01012349876')
                ->assertDontSee('commission')->assertDontSee('total_price')->assertDontSee('paid_amount');
        }
        $this->getJson('/api/v1/partner/finance/summary')->assertForbidden();
        $this->getJson('/api/v1/partner/bookings')->assertForbidden();
        $this->venue->update(['status' => 'suspended']);
        $this->app['auth']->forgetGuards();
        $this->getJson(self::API.'summary')->assertForbidden();
    }

    private function slot(string $start, string $end, string $status = 'available', string $date = '2030-05-13', ?Pitch $pitch = null): PitchSlot
    {
        return PitchSlot::factory()->for($pitch ?? $this->pitch)->create([
            'date' => $date, 'start_time' => $start.':00', 'end_time' => $end.':00', 'status' => $status,
        ]);
    }

    private function booking(PitchSlot $slot, array $extra = []): Booking
    {
        return Booking::factory()->for($this->venue)->create($extra + [
            'pitch_id' => $slot->pitch_id, 'pitch_slot_id' => $slot->id, 'user_id' => null,
        ]);
    }
}
