<?php

namespace Tests\Feature;

use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PlayerAvailabilityTest extends TestCase
{
    use RefreshDatabase;

    public function test_reading_a_day_without_slots_never_generates_inventory(): void
    {
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(10, 0));
        $pitch = $this->pitch('Africa/Cairo');

        $this->getJson('/api/v1/player/explore?date=2030-01-04')
            ->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/player/pitches/{$pitch->id}/available-slots")
            ->assertOk()
            ->assertJsonPath('data.date', '2030-01-04')
            ->assertJsonPath('data.available_count', 0)
            ->assertJsonCount(0, 'data.slots');

        $this->assertDatabaseCount('pitch_slots', 0);
    }

    public function test_search_and_availability_apply_the_sixty_day_limit_per_venue_even_with_existing_slots(): void
    {
        // Local date is January 4 in Cairo and January 5 in Kuwait.
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(21, 30));
        $cairo = $this->pitch('Africa/Cairo');
        $kuwait = $this->pitch('Asia/Kuwait');
        $this->slot($cairo, '2030-03-04');
        $this->slot($cairo, '2030-03-05');
        $last = $this->slot($kuwait, '2030-03-05');
        $this->slot($kuwait, '2030-03-06');

        $this->getJson("/api/v1/player/pitches/{$cairo->id}/available-slots?date=2030-03-04")
            ->assertOk()->assertJsonPath('data.available_count', 1);
        $this->getJson("/api/v1/player/pitches/{$cairo->id}/available-slots?date=2030-03-05")
            ->assertUnprocessable();
        $this->getJson("/api/v1/player/pitches/{$kuwait->id}/available-slots?date=2030-03-05")
            ->assertOk()->assertJsonPath('data.slots.0.id', $last->id);
        $this->getJson('/api/v1/player/explore?filter[date]=2030-03-05&filter[time]=20:00&filter[search]=Arena')
            ->assertOk()
            ->assertJsonPath('meta.pagination.total', 1)
            ->assertJsonPath('data.0.pitches.0.id', $kuwait->id);
        $this->getJson('/api/v1/player/explore?date=2030-03-06')
            ->assertOk()->assertJsonCount(0, 'data');

        $this->assertDatabaseCount('pitch_slots', 4);
    }

    public function test_only_upcoming_overnight_slots_from_yesterdays_operating_day_are_visible(): void
    {
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(21, 30));
        $pitch = $this->pitch('Asia/Kuwait');
        $this->slot($pitch, '2030-01-04');
        $upcoming = $this->slot($pitch, '2030-01-04', '01:00:00', '02:00:00');

        $this->getJson("/api/v1/player/pitches/{$pitch->id}/available-slots?date=2030-01-04")
            ->assertOk()->assertJsonCount(1, 'data.slots')->assertJsonPath('data.slots.0.id', $upcoming->id);
        $this->getJson('/api/v1/player/explore?date=2030-01-04&time=01:00')
            ->assertOk()->assertJsonPath('data.0.pitches.0.id', $pitch->id);
        $this->getJson('/api/v1/player/explore?date=2030-01-04&time=20:00')
            ->assertOk()->assertJsonCount(0, 'data');
    }

    private function pitch(string $timezone): Pitch
    {
        $kuwait = $timezone === 'Asia/Kuwait';
        $venue = Tenant::factory()->create([
            'status' => 'active',
            'phone' => $kuwait ? '01000000001' : '01000000002',
            'timezone' => $timezone,
            'country_code' => $kuwait ? 'KW' : 'EG',
            'currency' => $kuwait ? 'KWD' : 'EGP',
        ]);

        return Pitch::factory()->for($venue)->create([
            'name' => 'Arena',
            'status' => 'active',
            'opening_time' => '20:00:00',
            'closing_time' => '02:00:00',
            'slot_duration_minutes' => 60,
        ]);
    }

    private function slot(Pitch $pitch, string $date, string $start = '20:00:00', string $end = '21:00:00'): PitchSlot
    {
        return PitchSlot::factory()->for($pitch)->create([
            'date' => $date,
            'start_time' => $start,
            'end_time' => $end,
        ]);
    }
}
