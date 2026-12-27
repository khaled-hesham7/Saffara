<?php

namespace Tests\Feature;

use App\Models\Pitch;
use App\Models\Tenant;
use App\Models\User;
use App\Services\PitchSlotService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PitchScheduleTest extends TestCase
{
    use RefreshDatabase;

    private const API = '/api/v1/partner/pitches';
    private const PITCH = [
        'name' => 'Court', 'sport_type' => 'padel', 'opening_time' => '06:00', 'closing_time' => '18:00',
        'night_start_at' => '17:00', 'manual_day_price' => 400, 'manual_night_price' => 500,
        'online_day_price' => 450, 'online_night_price' => 550,
    ];

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(Carbon::parse('2030-01-04 03:00:00', 'UTC')); // 05:00 Cairo
        $tenant = Tenant::factory()->create(['status' => 'active', 'timezone' => 'Africa/Cairo', 'phone' => '01000000954']);
        $owner = User::factory()->for($tenant)->create()->assignRole('tenant_owner');
        $tenant->update(['owner_id' => $owner->id]);
        Sanctum::actingAs($owner);
    }

    public function test_each_pitch_has_its_own_fixed_period_and_exactly_sixty_operating_days(): void
    {
        $this->postJson(self::API, self::PITCH)->assertCreated()
            ->assertJsonPath('data.slot_duration_minutes', 60)
            ->assertJsonPath('data.schedule.slots_per_day', 12)->assertJsonPath('data.schedule.slots_per_window', 720)
            ->assertJsonPath('data.schedule.warning', null);
        $first = Pitch::sole();
        $this->assertSame(720, $first->slots()->count());

        $id = $this->postJson(self::API, ['slot_duration_minutes' => '90'] + self::PITCH)->assertCreated()
            ->assertJsonPath('data.schedule.operating_minutes', 720)->assertJsonPath('data.schedule.slots_per_day', 8)
            ->assertJsonPath('data.schedule.unused_minutes', 0)->assertJsonPath('data.schedule.window_days', 60)
            ->assertJsonPath('data.schedule.slots_per_window', 480)->json('data.id');
        $second = Pitch::findOrFail($id);
        $this->assertSame(480, $second->slots()->count());
        $this->assertSame(60, $second->slots()->distinct()->count('date'));
        $this->assertSame('2030-03-04', $second->slots()->max('date'));
        $this->getJson(self::API."/$id/slots?date=2030-01-05")->assertOk()->assertJsonCount(8, 'data.slots')
            ->assertJsonPath('data.slots.0.start_time', '06:00')->assertJsonPath('data.slots.0.end_time', '07:30')
            ->assertJsonPath('data.slots.7.start_time', '16:30')->assertJsonPath('data.slots.7.end_time', '18:00')
            ->assertJsonPath('data.slots.7.duration_minutes', 90)->assertJsonPath('data.slots.7.manual_price', '400.00');
        $this->getJson("/api/v1/player/pitches/$id/available-slots?date=2030-03-05")->assertUnprocessable();
        $this->assertSame(480, $second->slots()->count());

        $this->travel(1)->day();
        $this->artisan('slots:generate --rollover')->assertSuccessful();
        $this->artisan('slots:generate --rollover')->assertSuccessful();
        $this->assertSame(8, $second->slots()->where('date', '2030-03-05')->count());
        $this->assertSame(480, $second->slots()->where('date', '>=', '2030-01-05')->count());
        $this->assertSame(488, $second->slots()->count());
        $this->assertSame(732, $first->slots()->count());
    }

    public function test_incomplete_tail_is_reported_not_sold_and_partial_edits_use_saved_hours(): void
    {
        $response = $this->postJson(self::API, ['slot_duration_minutes' => 90, 'closing_time' => '16:00'] + self::PITCH)
            ->assertCreated()->assertJsonPath('data.schedule.slots_per_day', 6)
            ->assertJsonPath('data.schedule.unused_minutes', 60);
        $this->assertStringContainsString('60', $response->json('data.schedule.warning'));
        $pitch = Pitch::sole();
        $this->assertSame(360, $pitch->slots()->count());
        $this->assertSame('15:00:00', $pitch->slots()->max('end_time'));

        $this->postJson(self::API."/$pitch->id", ['slot_duration_minutes' => 40])->assertOk()
            ->assertJsonPath('data.schedule.slots_per_day', 15)->assertJsonPath('data.schedule.warning', null);
        $this->assertSame(900, $pitch->slots()->count());
        $this->postJson(self::API."/$pitch->id", ['closing_time' => '06:30'])->assertUnprocessable()
            ->assertJsonValidationErrors('slot_duration_minutes');
        $this->postJson(self::API."/$pitch->id", ['slot_duration_minutes' => null])->assertUnprocessable();
        $this->assertSame(40, $pitch->refresh()->slot_duration_minutes);
        $this->assertSame(900, $pitch->slots()->count());
    }

    public function test_odd_overnight_periods_are_in_operating_order_for_owner_search_and_player(): void
    {
        $id = $this->postJson(self::API, [
            'sport_type' => 'squash', 'opening_time' => '22:30', 'closing_time' => '02:30', 'slot_duration_minutes' => 75,
        ] + self::PITCH)->assertCreated()->assertJsonPath('data.schedule.unused_minutes', 15)->json('data.id');
        foreach ([self::API."/$id/slots", "/api/v1/player/pitches/$id/available-slots"] as $path) {
            $slots = $this->getJson($path.'?date=2030-01-05')->assertOk()
                ->assertJsonPath('data.pitch.slot_duration_minutes', 75)->json('data.slots');
            $this->assertSame(['22:30', '23:45', '01:00'], array_column($slots, 'start_time'));
            $this->assertSame(['23:45', '01:00', '02:15'], array_column($slots, 'end_time'));
            $this->assertSame([75, 75, 75], array_column($slots, 'duration_minutes'));
        }
        $this->getJson('/api/v1/player/explore?date=2030-01-05&time_from=23:55&time_to=01:10')
            ->assertOk()->assertJsonPath('data.0.pitches.0.slot_duration_minutes', 75);
        $this->getJson('/api/v1/player/explore?date=2030-01-05&time=02:15')->assertOk()->assertJsonCount(0, 'data');
        $this->assertDatabaseCount('pitch_slots', 180);
    }

    public function test_invalid_and_oversized_periods_do_not_create_an_empty_pitch(): void
    {
        foreach ([0, -10, 1.5, '01:30', true, 721, 1441] as $duration) {
            $this->postJson(self::API, ['slot_duration_minutes' => $duration] + self::PITCH)
                ->assertUnprocessable()->assertJsonValidationErrors('slot_duration_minutes');
        }
        $this->assertDatabaseCount('pitches', 0);
        $this->assertDatabaseCount('pitch_slots', 0);
    }

    public function test_a_twenty_four_hour_period_has_one_slot_and_nonzero_analytics(): void
    {
        $id = $this->postJson(self::API, ['closing_time' => '06:00', 'slot_duration_minutes' => 1440] + self::PITCH)
            ->assertCreated()->assertJsonPath('data.schedule.slots_per_day', 1)->json('data.id');
        $this->assertDatabaseCount('pitch_slots', 60);
        $this->getJson("/api/v1/player/pitches/$id/available-slots?date=2030-01-05")
            ->assertOk()->assertJsonPath('data.slots.0.duration_minutes', 1440);
        $this->getJson('/api/v1/partner/analytics/forecast')->assertOk()->assertJsonPath('data.windows.0.capacity_hours', 168);
    }

    public function test_edits_do_not_create_elapsed_slots_or_overlap_the_current_period(): void
    {
        $this->postJson(self::API, ['closing_time' => '10:00'] + self::PITCH)->assertCreated();
        $pitch = Pitch::sole();
        $this->travelTo(Carbon::parse('2030-01-04 05:10:00', 'UTC')); // 07:10, during 07:00–08:00.
        $this->postJson(self::API."/$pitch->id", ['slot_duration_minutes' => 30])->assertOk();
        $this->assertSame(0, app(PitchSlotService::class)->syncBookingWindow($pitch->refresh()));
        $today = $pitch->slots()->where('date', '2030-01-04')->orderBy('start_time')->pluck('start_time')->all();
        $this->assertSame(['06:00:00', '07:00:00', '08:00:00', '08:30:00', '09:00:00', '09:30:00'], $today);
        $this->assertSame(8, $pitch->slots()->where('date', '2030-01-05')->count());
    }

    public function test_conflicting_edit_rolls_back_all_dates_and_preserves_the_booking(): void
    {
        $this->postJson(self::API, ['closing_time' => '09:00'] + self::PITCH)->assertCreated();
        $pitch = Pitch::sole();
        $slot = $pitch->slots()->where('date', '2030-01-07')->where('start_time', '07:00:00')->firstOrFail();
        $this->postJson("/api/v1/partner/slots/$slot->id/manual-book", [
            'customer_name' => 'Regular', 'customer_phone' => '01000000995',
        ])->assertCreated();
        $this->postJson(self::API."/$pitch->id", ['slot_duration_minutes' => 45])->assertUnprocessable();
        $this->assertSame(60, $pitch->refresh()->slot_duration_minutes);
        $this->assertSame(180, $pitch->slots()->count());
        $this->assertSame('booked', $slot->refresh()->status);
        $this->assertSame('08:00:00', $slot->end_time);
        $this->assertSame('confirmed', $slot->booking->status);
    }
}
