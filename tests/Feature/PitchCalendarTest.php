<?php

namespace Tests\Feature;

use App\Models\Pitch;
use App\Models\Tenant;
use App\Models\User;
use App\Services\PitchSlotService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PitchCalendarTest extends TestCase
{
    use RefreshDatabase;

    private const URL = '/api/v1/partner/pitches';

    private const PITCH = [
        'name' => 'Court', 'sport_type' => 'padel', 'opening_time' => '06:00', 'closing_time' => '08:00',
        'night_start_at' => '17:00', 'manual_day_price' => 400, 'manual_night_price' => 500,
        'online_day_price' => 450, 'online_night_price' => 550,
    ];

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(3, 0)); // Friday 05:00 Cairo
        $tenant = Tenant::factory()->create(['status' => 'active', 'timezone' => 'Africa/Cairo', 'phone' => '01000000952']);
        Sanctum::actingAs(User::factory()->for($tenant)->create()->assignRole('tenant_owner'));
    }

    public function test_date_over_weekday_over_default_in_availability_forecast_and_rollover(): void
    {
        $id = $this->postJson(self::URL, self::PITCH + [
            'weekly_hours' => [
                ['day_of_week' => 5, 'closed' => true],
                ['day_of_week' => 6, 'opening_time' => '22:30', 'closing_time' => '02:30'],
            ],
            'date_exceptions' => [
                ['date' => '2030-01-05', 'closed' => true],
                ['date' => '2030-01-11', 'opening_time' => '10:00', 'closing_time' => '12:00'],
                ['date' => '2030-01-13', 'opening_time' => '14:00', 'closing_time' => '17:00'],
                ['date' => '2030-03-05', 'closed' => true],
            ],
        ])->assertCreated()->assertJsonPath('data.schedule.slots_per_window', 119)->json('data.id');
        $pitch = Pitch::findOrFail($id);
        $this->assertSame(119, $pitch->slots()->count());
        $this->getJson("/api/v1/player/pitches/$id")->assertOk()
            ->assertJsonPath('data.weekly_hours.0.closed', true)->assertJsonCount(4, 'data.date_exceptions');
        foreach (['2030-01-04', '2030-01-05', '2030-01-18'] as $date) {
            $this->getJson("/api/v1/player/pitches/$id/available-slots?date=$date")
                ->assertOk()->assertJsonPath('data.operating_hours.closed', true)->assertJsonCount(0, 'data.slots');
            $this->getJson("/api/v1/player/explore?date=$date")->assertOk()->assertJsonCount(0, 'data');
        }
        $this->getJson(self::URL."/$id/slots?date=2030-01-05")->assertOk()->assertJsonPath('data.pitch.schedule.slots_per_day', 0);
        $this->getJson(self::URL."/$id/slots?date=2030-01-11")->assertOk()->assertJsonPath('data.slots.0.start_time', '10:00');
        $this->getJson(self::URL."/$id/slots?date=2030-01-13")->assertOk()->assertJsonCount(3, 'data.slots');
        foreach ([self::URL."/$id/slots", "/api/v1/player/pitches/$id/available-slots"] as $url) {
            $slots = $this->getJson($url.'?date=2030-01-12')->assertOk()->json('data.slots');
            $this->assertSame(['22:30', '23:30', '00:30', '01:30'], array_column($slots, 'start_time'));
            $this->assertEquals(550, $slots[3]['online_price']);
        }
        $this->getJson('/api/v1/player/explore?date=2030-01-12&time=01:30')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/partner/analytics/forecast')->assertOk()
            ->assertJsonPath('data.windows.0.capacity_hours', 10)->assertJsonPath('data.windows.2.capacity_hours', 119);
        $this->travel(1)->day();
        $this->artisan('slots:generate --rollover')->assertSuccessful();
        $this->assertSame('2030-03-04', $pitch->slots()->max('date'));
        $this->travel(1)->day();
        $this->artisan('slots:generate --rollover')->assertSuccessful();
        $this->assertSame('2030-03-06', $pitch->slots()->max('date'));
        $this->assertSame(121, $pitch->slots()->count());
        $this->assertSame(0, app(PitchSlotService::class)->syncBookingWindow($pitch));
    }

    public function test_attendance_uses_effective_close_for_the_operating_date_without_rewriting_played_sessions(): void
    {
        $id = $this->postJson(self::URL, self::PITCH + [
            'weekly_hours' => [['day_of_week' => 0, 'opening_time' => '06:00', 'closing_time' => '10:00']],
        ])->assertCreated()->json('data.id');
        $slot = Pitch::findOrFail($id)->slots()->where('date', '2030-01-06')->where('start_time', '06:00:00')->sole();
        $this->postJson("/api/v1/partner/slots/{$slot->id}/manual-book", [
            'customer_name' => 'Player', 'customer_phone' => '01000000954', 'deposit_amount' => 30,
        ])->assertCreated()->assertJsonPath('data.booking.attendance_deadline', '2030-01-06T10:00:00+02:00');
        $this->postJson(self::URL."/$id", ['date_exceptions' => [
            ['date' => '2030-01-06', 'opening_time' => '06:00', 'closing_time' => '09:15'],
        ]])->assertOk();
        $this->getJson('/api/v1/partner/bookings')->assertOk()
            ->assertJsonPath('data.0.attendance_deadline', '2030-01-06T09:15:00+02:00');
        $this->travelTo(now('UTC')->setDate(2030, 1, 6)->setTime(7, 14, 59));
        $this->getJson('/api/v1/partner/bookings')->assertOk()->assertJsonPath('data.0.attendance_status', 'pending');
        $this->travel(1)->second();
        $this->postJson(self::URL."/$id", ['date_exceptions' => []])->assertOk();
        $this->getJson('/api/v1/partner/bookings')->assertOk()
            ->assertJsonPath('data.0.attendance_status', 'no_show')
            ->assertJsonPath('data.0.attendance_deadline', '2030-01-06T09:15:00+02:00');
    }

    public function test_replacement_rebuilds_only_affected_dates_and_rolls_back_on_holds_or_bookings(): void
    {
        $id = $this->postJson(self::URL, self::PITCH)->assertCreated()->json('data.id');
        $pitch = Pitch::findOrFail($id);
        $url = self::URL."/$id";
        $first = $pitch->slots()->where('date', '2030-01-05')->firstOrFail();
        $next = $pitch->slots()->where('date', '2030-01-06')->firstOrFail();
        $holiday = ['date_exceptions' => [['date' => '2030-01-05', 'closed' => true]]];
        $this->postJson($url, $holiday)->assertOk();
        $this->assertSoftDeleted($first);
        $this->postJson($url, ['name' => 'Renamed'])->assertOk()->assertJsonCount(1, 'data.date_exceptions');
        $this->postJson($url, ['date_exceptions' => []])->assertOk()->assertJsonCount(0, 'data.date_exceptions');
        $this->assertFalse($first->refresh()->trashed());
        $this->assertTrue(app(PitchSlotService::class)->lockSlotForCheckout($next, User::factory()->create()));
        $both = ['date_exceptions' => [...$holiday['date_exceptions'], ['date' => '2030-01-06', 'closed' => true]]];
        $this->postJson($url, $both)->assertUnprocessable();
        $this->assertTrue($next->refresh()->isLocked());
        $this->assertFalse($first->refresh()->trashed());
        $this->postJson("/api/v1/partner/slots/$first->id/manual-book", [
            'customer_name' => 'Player', 'customer_phone' => '01000000953',
        ])->assertCreated();
        $this->postJson($url, $holiday)->assertUnprocessable();
        $this->assertSame('booked', $first->refresh()->status);
        $this->assertSame(120, $pitch->slots()->count());
        $this->assertEmpty($pitch->refresh()->date_exceptions);
    }

    public function test_weekly_holds_use_the_weekday_grid_and_skip_preexisting_holidays(): void
    {
        $id = $this->postJson(self::URL, self::PITCH + [
            'weekly_hours' => [['day_of_week' => 0, 'opening_time' => '09:30', 'closing_time' => '11:30']],
            'date_exceptions' => [['date' => '2030-01-06', 'closed' => true]],
        ])->assertCreated()->json('data.id');
        $schedule = [
            'pitch_id' => $id, 'day_of_week' => 0, 'customer_name' => 'Player', 'customer_phone' => '01000000953',
            'start_date' => '2030-01-06', 'end_date' => '2030-01-20',
        ];
        $this->postJson('/api/v1/partner/recurring-schedules', ['start_time' => '06:00'] + $schedule)->assertUnprocessable();
        $this->postJson('/api/v1/partner/recurring-schedules', ['start_time' => '09:30'] + $schedule)->assertCreated();
        $pitch = Pitch::findOrFail($id);
        $this->assertSame(['2030-01-13', '2030-01-20'], $pitch->slots()->where('is_recurring', true)->orderBy('date')->toBase()->pluck('date')->all());
        $this->postJson(self::URL."/$id", ['weekly_hours' => []])->assertUnprocessable();
        $this->postJson(self::URL."/$id", ['date_exceptions' => []])->assertOk();
        $this->assertSame(3, $pitch->slots()->where('is_recurring', true)->count());
    }

    public function test_replacing_exceptions_does_not_remove_yesterdays_after_midnight_periods(): void
    {
        $id = $this->postJson(self::URL, self::PITCH + [
            'date_exceptions' => [['date' => '2030-01-04', 'opening_time' => '21:30', 'closing_time' => '02:30']],
        ])->assertCreated()->json('data.id');
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(22, 10)); // Saturday 00:10 Cairo
        $this->postJson(self::URL."/$id", ['date_exceptions' => [['date' => '2030-01-05', 'closed' => true]]])
            ->assertOk()->assertJsonCount(1, 'data.date_exceptions');
        $slots = $this->getJson("/api/v1/player/pitches/$id/available-slots?date=2030-01-04")
            ->assertOk()->assertJsonCount(2, 'data.slots')->json('data.slots');
        $this->assertSame(['00:30', '01:30'], array_column($slots, 'start_time'));
        $this->getJson('/api/v1/partner/analytics/forecast')->assertOk()
            ->assertJsonPath('data.next_available_slot.starts_at_local', '2030-01-05T00:30:00+02:00');
        $this->postJson('/api/v1/partner/slots/'.$slots[0]['id'].'/manual-book', [
            'customer_name' => 'Player', 'customer_phone' => '01000000953', 'slot_ids' => array_column($slots, 'id'),
        ])->assertCreated()->assertJsonPath('data.booking.total_price', 1000);
    }

    public function test_invalid_overlapping_and_past_rules_are_rejected_before_any_slots_are_published(): void
    {
        foreach ([
            ['weekly_hours' => [['day_of_week' => 7, 'closed' => true]]],
            ['weekly_hours' => [['day_of_week' => 2, 'closed' => true], ['day_of_week' => '2', 'closed' => true]]],
            ['weekly_hours' => [['day_of_week' => 1, 'opening_time' => '06:30']]],
            ['weekly_hours' => [['day_of_week' => 0, 'opening_time' => '20:00', 'closing_time' => '07:00']]],
            ['date_exceptions' => [['date' => '2030-01-09', 'opening_time' => '06:00', 'closing_time' => '06:30']]],
            ['date_exceptions' => [['date' => '2030-01-03', 'closed' => true]]],
            ['date_exceptions' => [['date' => '2030-01-09', 'closed' => true, 'closing_time' => '06:30']]],
            ['date_exceptions' => [
                ['date' => '2030-01-09', 'opening_time' => '20:00', 'closing_time' => '05:00'],
                ['date' => '2030-01-10', 'opening_time' => '03:30', 'closing_time' => '08:00'],
            ]],
        ] as $invalid) {
            $this->postJson(self::URL, self::PITCH + $invalid)->assertUnprocessable();
        }
        $this->assertDatabaseCount('pitches', 0);
        $this->assertDatabaseCount('pitch_slots', 0);
    }

    public function test_an_elapsed_booking_cannot_be_cancelled_or_refunded_after_changing_to_overnight_hours(): void
    {
        $id = $this->postJson(self::URL, ['opening_time' => '00:00', 'closing_time' => '06:00'] + self::PITCH)
            ->assertCreated()->json('data.id');
        $pitch = Pitch::findOrFail($id);
        $early = $pitch->slots()->where('date', '2030-01-05')->orderBy('start_time')->get();
        $url = '/api/v1/partner/slots/'.$early[0]->id;
        $this->postJson($url.'/manual-book', [
            'customer_name' => 'Player', 'customer_phone' => '01000000953', 'deposit_amount' => 50,
        ])->assertCreated();
        $this->travelTo(now('UTC')->setDate(2030, 1, 5)->setTime(10, 0)); // Noon in Cairo
        foreach (['30', '45'] as $minute) {
            $this->postJson(self::URL."/$id", ['date_exceptions' => [
                ['date' => '2030-01-05', 'opening_time' => "20:$minute", 'closing_time' => "02:$minute"],
                ['date' => '2030-01-06', 'closed' => true],
            ]])->assertOk();
        }
        $this->assertSame('2030-01-05', $early[0]->refresh()->startsAt($pitch->refresh())->toDateString());
        $this->postJson($url.'/cancel-booking', ['refund_deposit' => true])->assertUnprocessable();
        $this->patchJson('/api/v1/partner/slots/'.$early[1]->id.'/toggle-block')->assertUnprocessable();
        $this->patchJson('/api/v1/partner/slots/'.$early[1]->id.'/update-price', ['manual_price' => 25])->assertUnprocessable();
        $this->assertSame('confirmed', $early[0]->booking->status);
        $this->assertDatabaseMissing('payments', ['payment_type' => 'refund']);
        $this->getJson("/api/v1/player/pitches/$id/available-slots?date=2030-01-05")->assertOk()
            ->assertJsonCount(6, 'data.slots')->assertJsonPath('data.slots.0.start_time', '20:45');
    }

    public function test_reopening_today_never_backfills_elapsed_slots_even_after_a_full_resync(): void
    {
        $id = $this->postJson(self::URL, self::PITCH + ['date_exceptions' => [
            ['date' => '2030-01-04', 'closed' => true], ['date' => '2030-01-05', 'closed' => true],
        ]])->assertCreated()->json('data.id');
        $pitch = Pitch::findOrFail($id);
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(10, 0));
        $this->postJson(self::URL."/$id", ['date_exceptions' => [['date' => '2030-01-05', 'closed' => true]]])->assertOk();
        $this->assertSame(0, app(PitchSlotService::class)->syncBookingWindow($pitch));
        $this->assertSame(0, $pitch->slots()->where('date', '2030-01-04')->count());
        $this->travelTo(now('UTC')->setDate(2030, 1, 5)->setTime(4, 30));
        $this->postJson(self::URL."/$id", ['date_exceptions' => []])->assertOk();
        $this->assertSame(0, app(PitchSlotService::class)->syncBookingWindow($pitch));
        $this->assertSame('07:00:00', $pitch->slots()->where('date', '2030-01-05')->sole()->start_time);
    }

    public function test_paused_weekly_hold_cannot_resume_on_a_different_calendar_day(): void
    {
        $weekly = fn ($open) => ['weekly_hours' => [['day_of_week' => 0, 'opening_time' => $open, 'closing_time' => '02:00']]];
        $id = $this->postJson(self::URL, self::PITCH + $weekly('22:00'))->assertCreated()->json('data.id');
        $schedule = $this->postJson('/api/v1/partner/recurring-schedules', [
            'pitch_id' => $id, 'day_of_week' => 0, 'start_time' => '01:00',
            'customer_name' => 'Player', 'customer_phone' => '01000000953',
        ])->assertCreated()->json('data.id');
        $pause = "/api/v1/partner/recurring-schedules/$schedule/toggle-pause";
        $this->patchJson($pause)->assertOk();
        $this->postJson(self::URL."/$id", $weekly('00:00'))->assertOk();
        $this->patchJson($pause)->assertUnprocessable();
        $this->assertDatabaseHas('recurring_schedules', ['id' => $schedule, 'status' => 'paused']);
        $this->postJson(self::URL."/$id", $weekly('21:00'))->assertOk();
        $this->patchJson($pause)->assertOk()->assertJsonPath('data.status', 'active');
    }
}
