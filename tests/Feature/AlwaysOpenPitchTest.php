<?php

namespace Tests\Feature;

use App\Models\Pitch;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AlwaysOpenPitchTest extends TestCase
{
    use RefreshDatabase;

    private const API = '/api/v1/partner/pitches';
    private const COURT = [
        'name' => 'All day court', 'sport_type' => 'padel', 'night_start_at' => '18:00',
        'manual_day_price' => 100, 'manual_night_price' => 120,
        'online_day_price' => 110, 'online_night_price' => 130,
    ];

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(3, 0)); // Friday, 05:00 Cairo
        $venue = Tenant::factory()->create(['status' => 'active', 'timezone' => 'Africa/Cairo', 'phone' => '01000000824']);
        Sanctum::actingAs(User::factory()->for($venue)->create()->assignRole('tenant_owner'));
    }

    public function test_equal_midnights_create_a_full_sixty_day_window_of_hourly_bookable_slots(): void
    {
        $id = $this->postJson(self::API, self::COURT + [
            'opening_time' => '00:00', 'closing_time' => '00:00', 'slot_duration_minutes' => 60,
        ])->assertCreated()->assertJsonPath('data.schedule.operating_minutes', 1440)
            ->assertJsonPath('data.schedule.is_24_hours', true)
            ->assertJsonPath('data.schedule.slots_per_day', 24)
            ->assertJsonPath('data.schedule.slots_per_window', 1440)->json('data.id');
        $this->assertDatabaseCount('pitch_slots', 1440);
        $url = "/api/v1/player/pitches/$id/available-slots?date=2030-01-05";
        $slots = $this->getJson($url)->assertOk()->assertJsonCount(24, 'data.slots')
            ->assertJsonPath('data.slots.0.start_time', '00:00')
            ->assertJsonPath('data.slots.23.start_time', '23:00')
            ->assertJsonPath('data.slots.23.end_time', '00:00')->json('data.slots');
        $this->postJson('/api/v1/partner/slots/'.$slots[23]['id'].'/manual-book', [
            'customer_name' => 'Evening player', 'customer_phone' => '01000000825',
        ])->assertCreated()->assertJsonPath('data.booking.attendance_deadline', '2030-01-06T12:00:00+02:00')
            ->assertJsonMissingPath('data.booking.pitch')->assertJsonMissingPath('data.booking.slot');
        $this->getJson($url)->assertOk()->assertJsonCount(23, 'data.slots');
        $this->getJson("/api/v1/player/pitches/$id/available-slots?date=2030-01-06")
            ->assertOk()->assertJsonCount(24, 'data.slots')->assertJsonPath('data.slots.0.start_time', '00:00');
    }

    public function test_partial_edit_to_equal_non_midnight_times_keeps_the_overnight_tail_on_its_operating_date(): void
    {
        $id = $this->postJson(self::API, self::COURT + [
            'opening_time' => '06:00', 'closing_time' => '12:00', 'slot_duration_minutes' => 90,
        ])->assertCreated()->assertJsonPath('data.schedule.slots_per_day', 4)->json('data.id');
        $this->postJson(self::API."/$id", ['closing_time' => '06:00'])->assertOk()
            ->assertJsonPath('data.schedule.operating_minutes', 1440)
            ->assertJsonPath('data.schedule.slots_per_day', 16)
            ->assertJsonPath('data.schedule.slots_per_window', 960);
        $this->assertSame(960, Pitch::findOrFail($id)->slots()->count());
        $url = "/api/v1/player/pitches/$id/available-slots?date=2030-01-05";
        $this->getJson($url)->assertOk()->assertJsonCount(16, 'data.slots')
            ->assertJsonPath('data.slots.0.start_time', '06:00')
            ->assertJsonPath('data.slots.12.start_time', '00:00')
            ->assertJsonPath('data.slots.15.end_time', '06:00');

        $this->travelTo(now('UTC')->setDate(2030, 1, 5)->setTime(22, 20)); // Sunday 00:20 Cairo
        $slots = $this->getJson($url)->assertOk()->json('data.slots');
        $this->assertSame(['01:30', '03:00', '04:30'], array_column($slots, 'start_time'));
        $this->postJson('/api/v1/partner/slots/'.$slots[0]['id'].'/manual-book', [
            'customer_name' => 'Morning player', 'customer_phone' => '01000000826',
            'slot_ids' => array_column($slots, 'id'),
        ])->assertCreated()->assertJsonPath('data.booking.period_count', 3)
            ->assertJsonPath('data.booking.attendance_deadline', '2030-01-06T18:00:00+02:00');
        $this->getJson($url)->assertOk()->assertJsonCount(0, 'data.slots');
        $this->travelTo(now('UTC')->setDate(2030, 1, 6)->setTime(15, 59, 59));
        $this->getJson('/api/v1/partner/bookings')->assertOk()->assertJsonPath('data.0.attendance_status', 'pending');
        $this->travel(1)->second();
        $this->getJson('/api/v1/partner/bookings')->assertOk()->assertJsonPath('data.0.attendance_status', 'no_show');
    }

    public function test_all_day_weekdays_and_exceptions_are_distinct_from_closed_days(): void
    {
        $id = $this->postJson(self::API, self::COURT + [
            'opening_time' => '06:00', 'closing_time' => '12:00',
            'weekly_hours' => [['day_of_week' => 0, 'opening_time' => '06:00', 'closing_time' => '06:00']],
            'date_exceptions' => [
                ['date' => '2030-01-05', 'opening_time' => '00:00', 'closing_time' => '00:00'],
                ['date' => '2030-01-13', 'closed' => true],
            ],
        ])->assertCreated()->json('data.id');
        foreach (['2030-01-05' => 24, '2030-01-06' => 24, '2030-01-07' => 6, '2030-01-13' => 0] as $date => $count) {
            $this->getJson(self::API."/$id/slots?date=$date")->assertOk()
                ->assertJsonPath('data.pitch.schedule.is_24_hours', $count === 24)
                ->assertJsonPath('data.pitch.schedule.slots_per_day', $count)->assertJsonCount($count, 'data.slots');
            $this->getJson("/api/v1/player/pitches/$id/available-slots?date=$date")->assertOk()
                ->assertJsonCount($count, 'data.slots');
        }
    }

    public function test_overnight_weekly_hold_uses_its_24_hour_rule_and_same_cutoff_after_a_deposit(): void
    {
        $id = $this->postJson(self::API, self::COURT + [
            'opening_time' => '06:00', 'closing_time' => '14:00',
            'weekly_hours' => [['day_of_week' => 0, 'opening_time' => '06:00', 'closing_time' => '06:00']],
        ])->assertCreated()->json('data.id');
        $url = '/api/v1/partner/recurring-schedules';
        $schedule = $this->postJson($url, [
            'pitch_id' => $id, 'day_of_week' => 0, 'start_time' => '01:00',
            'customer_name' => 'Weekly', 'customer_phone' => '01000000827',
        ])->assertCreated()->json('data.id');
        $deadline = '2030-01-07T14:00:00+02:00';
        $this->getJson("$url/$schedule")->assertOk()
            ->assertJsonPath('data.occurrences.0.attendance_deadline', $deadline);
        $this->postJson("$url/$schedule/payments", [
            'idempotency_key' => 'weekly-advance', 'items' => [['date' => '2030-01-06', 'amount' => 30]],
        ])->assertCreated()->assertJsonPath('data.0.attendance_deadline', $deadline);
        $this->travelTo(now('UTC')->setDate(2030, 1, 7)->setTime(12, 0));
        $this->getJson(self::API."/$id/slots?date=2030-01-06")->assertOk()
            ->assertJsonPath('data.stats.no_show_count', 1)
            ->assertJsonPath('data.slots.19.recurring.attendance_status', 'no_show')
            ->assertJsonPath('data.slots.19.booking.attendance_deadline', $deadline);
    }

    public function test_twelve_hours_are_elapsed_time_even_when_cairo_skips_midnight(): void
    {
        $this->travelTo(now('UTC')->setDate(2027, 4, 28)->setTime(8, 0));
        $id = $this->postJson(self::API, self::COURT + [
            'opening_time' => '00:00', 'closing_time' => '00:00',
        ])->assertCreated()->json('data.id');
        $slot = Pitch::findOrFail($id)->slots()->where('date', '2027-04-29')->where('start_time', '20:00:00')->sole();
        // End 21:00 UTC+2, deadline 10:00 UTC+3. Wallet settlement must stay at 19:00 UTC.
        $this->postJson("/api/v1/partner/slots/{$slot->id}/manual-book", [
            'customer_name' => 'Evening', 'customer_phone' => '01000000828',
        ])->assertCreated()->assertJsonPath('data.booking.attendance_deadline', '2027-04-30T10:00:00+03:00');
        $this->assertSame('2027-04-29 19:00:00', $slot->booking->settles_at->utc()->toDateTimeString());
        $this->travelTo(now('UTC')->setDate(2027, 4, 30)->setTime(6, 59, 59));
        $this->getJson('/api/v1/partner/bookings')->assertOk()->assertJsonPath('data.0.attendance_status', 'pending');
        $this->travel(1)->second();
        $this->getJson('/api/v1/partner/bookings')->assertOk()->assertJsonPath('data.0.attendance_status', 'no_show');
    }
}
