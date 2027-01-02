<?php

namespace Tests\Feature;

use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

final class PlayerExploreFiltersTest extends TestCase
{
    use RefreshDatabase;

    private const ENDPOINT = '/api/v1/player/explore/filters';

    public function test_public_options_are_distinct_live_values_from_all_pages_and_only_visible_clubs(): void
    {
        $cairo = Tenant::factory()->create(['city' => 'القاهرة']);
        $alex = Tenant::factory()->create(['city' => 'الإسكندرية']);
        Pitch::factory()->count(2)->for($cairo)->create();
        $custom = Pitch::factory()->for($alex)->create([
            'sport_type' => 'ريشة طائرة', 'court_size' => '  ', 'surface_type' => null, 'is_indoor' => true,
        ]);
        Tenant::factory()->create(['city' => 'نادي بلا ملاعب']);
        foreach (['pending', 'suspended', 'awaiting_payment', 'rejected'] as $status) {
            Pitch::factory()->for(Tenant::factory()->create(['status' => $status, 'city' => $status]))->create();
        }
        $expired = Tenant::factory()->create(['subscription_expires_at' => now()->subMinute(), 'city' => 'expired']);
        Pitch::factory()->for($expired)->create();
        $deleted = Tenant::factory()->create(['city' => 'deleted']);
        Pitch::factory()->for($deleted)->create();
        $deleted->delete();
        Pitch::factory()->for($cairo)->create(['sport_type' => 'deleted'])->delete();
        foreach (['maintenance', 'inactive'] as $status) {
            Pitch::factory()->for($cairo)->create(['sport_type' => $status, 'status' => $status]);
        }

        $result = $this->getJson(self::ENDPOINT.'?page=5&per_page=1')->assertOk()->assertJsonPath('success', true)
            ->assertJsonCount(2, 'data.city')->assertJsonCount(2, 'data.sport_type')
            ->assertJsonPath('data.court_size', [['value' => '5v5', 'label' => '5v5']])
            ->assertJsonPath('data.surface_type.0.value', 'Artificial Grass')->assertJsonCount(1, 'data.surface_type')
            ->assertJsonPath('data.is_indoor', [['value' => 0, 'label' => 'مفتوح'], ['value' => 1, 'label' => 'مغطى']]);
        $this->assertEqualsCanonicalizing(['القاهرة', 'الإسكندرية'], array_column($result->json('data.city'), 'value'));
        $this->assertEqualsCanonicalizing(['football', 'ريشة طائرة'], array_column($result->json('data.sport_type'), 'value'));
        $custom->update(['status' => 'maintenance']);
        $this->getJson(self::ENDPOINT)->assertOk()->assertJsonCount(1, 'data.city')
            ->assertJsonPath('data.city.0.value', 'القاهرة')->assertJsonCount(1, 'data.sport_type')
            ->assertJsonPath('data.is_indoor', [['value' => 0, 'label' => 'مفتوح']]);
        $this->assertDatabaseCount('pitch_slots', 0);
    }

    public function test_options_follow_city_and_same_pitch_filters_and_can_be_sent_back_to_explore(): void
    {
        $club = Tenant::factory()->create(['city' => 'Giza']);
        Pitch::factory()->for($club)->create(['court_size' => '7v7']);
        $padel = Pitch::factory()->padel()->for($club)->create(['name' => 'Glass Arena', 'is_indoor' => true, 'surface_type' => 'Glass']);
        Pitch::factory()->for(Tenant::factory()->create(['city' => 'Cairo']))->create(['sport_type' => 'tennis']);
        $this->getJson(self::ENDPOINT.'?city=Giza')->assertOk()->assertJsonCount(2, 'data.sport_type');
        $this->getJson(self::ENDPOINT.'?search=Glass%20Arena')->assertOk()
            ->assertJsonCount(1, 'data.sport_type')->assertJsonPath('data.sport_type.0.value', 'padel');
        $response = $this->getJson(self::ENDPOINT.'?filter[city]=Giza&filter[sport_type]=padel')
            ->assertOk()->assertJsonCount(1, 'data.court_size')->assertJsonPath('data.court_size.0.value', 'Standard')
            ->assertJsonPath('data.sport_type.0.label', 'بادل')->assertJsonPath('data.surface_type.0.value', 'Glass')
            ->assertJsonPath('data.is_indoor', [['value' => 1, 'label' => 'مغطى']]);
        $query = array_map(fn ($items) => $items[0]['value'], $response->json('data'));
        $this->getJson('/api/v1/player/explore?'.http_build_query($query))->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonCount(1, 'data.0.pitches')->assertJsonPath('data.0.pitches.0.id', $padel->id);

        $empty = $this->getJson(self::ENDPOINT.'?city=Giza&sport_type=padel&is_indoor=0')->assertOk();
        foreach (['city', 'sport_type', 'court_size', 'surface_type', 'is_indoor', 'country_code', 'currency'] as $field) {
            $empty->assertJsonPath('data.'.$field, []);
        }
    }

    public function test_options_use_real_available_slot_prices_and_never_generate_more_dates(): void
    {
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(10, 0));
        $club = Tenant::factory()->create(['country_code' => null, 'currency' => 'EGP', 'timezone' => 'Africa/Cairo']);
        foreach ([['tennis', 90, 'available'], ['padel', 170, 'available'], ['football', 80, 'blocked_online']] as [$sport, $price, $status]) {
            $pitch = Pitch::factory()->for($club)->create(['sport_type' => $sport, 'online_day_price' => 200, 'online_night_price' => 250]);
            PitchSlot::factory()->for($pitch)->create([
                'date' => '2030-01-05', 'start_time' => '18:00:00', 'end_time' => '19:00:00',
                'online_price' => $price, 'status' => $status,
            ]);
        }
        $this->getJson(self::ENDPOINT.'?country_code=eg&date=2030-01-05&time=18:00&max_price=100')
            ->assertOk()->assertJsonCount(1, 'data.sport_type')->assertJsonPath('data.sport_type.0.value', 'tennis')
            ->assertJsonPath('data.country_code.0.value', 'EG')->assertJsonPath('data.currency.0.value', 'EGP');
        $this->getJson(self::ENDPOINT.'?date=2030-04-05')->assertOk()->assertJsonPath('data.city', []);
        $this->getJson(self::ENDPOINT.'?filter[is_indoor]=9')->assertUnprocessable();
        $this->assertDatabaseCount('pitch_slots', 3);
    }

    public function test_options_and_cards_agree_on_location_and_text_search(): void
    {
        foreach ([['Near', 30.001], ['Far', 31], ['Unknown', null]] as [$city, $latitude]) {
            $venue = Tenant::factory()->create(['city' => $city, 'latitude' => $latitude, 'longitude' => 31]);
            Pitch::factory()->for($venue)->create(['name' => 'Arena '.$city]);
        }
        $query = '?filter[latitude]=30&filter[longitude]=31&max_distance=5&search=Arena';
        $this->getJson(self::ENDPOINT.$query)->assertOk()->assertJsonPath('data.city', [['value' => 'Near', 'label' => 'Near']]);
        $this->getJson('/api/v1/player/explore'.$query)->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.city', 'Near');
        $this->getJson(self::ENDPOINT.'?search=Arena%20Far')->assertOk()->assertJsonPath('data.city.0.value', 'Far');
    }
}
