<?php

namespace Tests\Feature;

use App\Models\Pitch;
use App\Models\Tenant;
use App\Models\User;
use App\Services\Analytics\OccupancyPeriod;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class OccupancyPeriodTest extends TestCase
{
    use RefreshDatabase;

    private const API = '/api/v1/partner/analytics/';
    private Tenant $venue;

    protected function setUp(): void
    {
        parent::setUp();
        // Sunday, March 31 in the venue, but still March 30 on the server.
        $this->travelTo(Carbon::parse('2030-03-30 22:15:00', 'UTC'));
        $this->venue = Tenant::factory()->create([
            'status' => 'active', 'timezone' => 'Asia/Kuwait', 'phone' => '01000000990',
        ]);
        $owner = User::factory()->for($this->venue)->create(['status' => 'active'])->assignRole('tenant_owner');
        $this->venue->update(['owner_id' => $owner->id]);
        Sanctum::actingAs($owner);
    }

    public function test_summary_uses_local_operating_dates_and_reports_the_comparison_window(): void
    {
        $periods = [
            'today' => ['2030-03-31', '2030-03-31', '2030-03-30', '2030-03-30'],
            'yesterday' => ['2030-03-30', '2030-03-30', '2030-03-29', '2030-03-29'],
            'week' => ['2030-03-25', '2030-03-31', '2030-03-18', '2030-03-24'],
            'last_week' => ['2030-03-18', '2030-03-24', '2030-03-11', '2030-03-17'],
            'month' => ['2030-03-01', '2030-03-31', '2030-02-01', '2030-02-28'],
            'last_month' => ['2030-02-01', '2030-02-28', '2030-01-01', '2030-01-31'],
            'last_3_months' => ['2030-01-01', '2030-03-31', '2029-10-01', '2029-12-31'],
            'last_6_months' => ['2029-10-01', '2030-03-31', '2029-04-01', '2029-09-30'],
            'last_12_months' => ['2029-04-01', '2030-03-31', '2028-04-01', '2029-03-31'],
            'year' => ['2030-01-01', '2030-03-31', '2029-01-01', '2029-03-31'],
        ];

        foreach ($periods as $period => [$from, $to, $previousFrom, $previousTo]) {
            $this->getJson(self::API."summary?period={$period}")->assertOk()
                ->assertJsonPath('data.period', $period)
                ->assertJsonPath('data.date_from', $from)->assertJsonPath('data.date_to', $to)
                ->assertJsonPath('data.previous.date_from', $previousFrom)
                ->assertJsonPath('data.previous.date_to', $previousTo);
        }
    }

    public function test_partial_periods_compare_only_elapsed_days_and_clamp_leap_day(): void
    {
        $today = Carbon::parse('2028-02-29', 'Asia/Kuwait');
        $week = new OccupancyPeriod($today, ['period' => 'week']);
        $this->assertSame(['2028-02-21', '2028-02-22'], [$week->previousFrom, $week->previousTo]);
        $year = new OccupancyPeriod($today, ['period' => 'year']);
        $this->assertSame(['2027-01-01', '2027-02-28'], [$year->previousFrom, $year->previousTo]);

        $this->getJson(self::API.'summary?date_from=2028-02-28&date_to=2028-03-01')->assertOk()
            ->assertJsonPath('data.period', 'custom')
            ->assertJsonPath('data.previous.date_from', '2028-02-25')
            ->assertJsonPath('data.previous.date_to', '2028-02-27');
    }

    public function test_defaults_and_grouping_are_specific_to_the_requested_report(): void
    {
        $this->getJson(self::API.'summary')->assertOk()->assertJsonPath('data.period', 'month');
        $this->getJson(self::API.'peak-times')->assertOk()->assertJsonPath('data.period', 'last_12_months');
        $this->getJson(self::API.'trends')->assertOk()->assertJsonPath('data.group_by', 'day');
        foreach (['month', 'year'] as $group) {
            $this->getJson(self::API."trends?group_by={$group}")->assertOk()->assertJsonPath('data.group_by', $group);
        }
    }

    public function test_invalid_dates_and_irrelevant_filters_are_rejected(): void
    {
        foreach ([
            'summary?period=unknown' => 'period',
            'summary?date_from=2030-03-01' => 'date_to',
            'summary?date_from=2030-02-29&date_to=2030-03-01' => 'date_from',
            'summary?date_from[]=2030-03-01&date_to=2030-03-31' => 'date_from',
            'summary?date_from=2030-03-31&date_to=2030-03-30' => 'date_to',
            'summary?date_from=2030-03-31&date_to=2030-04-01' => 'date_to',
            'summary?period=month&date_from=2030-01-01' => 'date_from',
            'heatmap?group_by=month' => 'group_by',
            'trends?group_by=hour' => 'group_by',
            'forecast?period=today' => 'period',
            'forecast?date_to=2030-03-31' => 'date_to',
        ] as $query => $key) {
            $this->getJson(self::API.$query)->assertUnprocessable()->assertJsonValidationErrors($key);
        }
    }

    public function test_pitch_filters_never_reveal_other_tenants_and_archives_are_history_only(): void
    {
        $other = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000991']);
        $foreign = Pitch::factory()->for($other)->create(['status' => 'active']);
        $archived = Pitch::factory()->for($this->venue)->create(['status' => 'active']);
        $archived->delete();
        $unknown = $this->getJson(self::API.'summary?pitch_id=99999')->assertUnprocessable()
            ->assertJsonValidationErrors('pitch_id')->json('errors.pitch_id');
        $this->getJson(self::API."summary?pitch_id={$foreign->id}")->assertUnprocessable()
            ->assertJsonPath('errors.pitch_id', $unknown);
        $this->getJson(self::API."summary?pitch_id={$archived->id}")->assertOk();
        $this->getJson(self::API."forecast?pitch_id={$archived->id}")->assertUnprocessable()
            ->assertJsonValidationErrors('pitch_id');
    }
}
