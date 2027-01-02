<?php

namespace Tests\Feature;

use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use App\Services\PitchSlotService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

final class SlotGenerationRecoveryTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(Carbon::parse('2030-01-04 01:00', 'UTC'));
    }

    public function test_a_partial_last_open_day_is_repaired_even_before_a_holiday_and_with_a_stray_start(): void
    {
        $pitch = $this->pitch(['date_exceptions' => [
            '2030-03-04' => ['date' => '2030-03-04', 'closed' => true],
        ]]);
        $this->artisan('slots:generate')->assertSuccessful();
        $this->assertSame(59 * 2, $pitch->slots()->count());
        $last = $pitch->slots()->where('date', '2030-03-03')->orderBy('start_time')->get();
        $last[0]->update(['status' => 'blocked_all', 'manual_price' => 895]);
        $last[1]->delete();
        PitchSlot::factory()->for($pitch)->create([
            'date' => '2030-03-03', 'start_time' => '14:00:00', 'end_time' => '15:00:00', 'status' => 'blocked_all',
        ]);

        $this->artisan('slots:generate --rollover')
            ->expectsOutput('Process completed successfully! Total new slots generated: 1')->assertSuccessful();
        $this->assertFalse($last[1]->refresh()->trashed());
        $this->assertSame('blocked_all', $last[0]->refresh()->status);
        $this->assertEquals(895, $last[0]->manual_price);
        $this->assertSame(0, $pitch->slots()->where('date', '2030-03-04')->count());
        $this->artisan('slots:generate --rollover')
            ->expectsOutput('Process completed successfully! Total new slots generated: 0')->assertSuccessful();

        $this->travel(1)->day();
        $this->artisan('slots:generate --rollover')
            ->expectsOutput('Process completed successfully! Total new slots generated: 2')->assertSuccessful();
        $this->assertSame('2030-03-05', $pitch->slots()->max('date'));
    }

    public function test_full_repair_finds_an_interior_gap_despite_an_equal_row_count_and_leaves_a_live_lock_alone(): void
    {
        $pitch = $this->pitch();
        $this->artisan('slots:generate')->assertSuccessful();
        $slots = $pitch->slots()->where('date', '2030-01-10')->orderBy('start_time')->get();
        $user = User::factory()->create();
        $this->assertTrue(app(PitchSlotService::class)->lockSlotForCheckout($slots[0], $user));
        $slots[1]->forceDelete();
        PitchSlot::factory()->for($pitch)->create([
            'date' => '2030-01-10', 'start_time' => '15:00:00', 'end_time' => '16:00:00', 'status' => 'booked',
        ]);

        $this->artisan('slots:generate')->expectsOutput('Process completed successfully! Total new slots generated: 1')->assertSuccessful();
        $this->assertSame($user->id, $slots[0]->refresh()->locked_by_user_id);
        $this->assertTrue($slots[0]->isLocked());
        $this->assertSame(1, $pitch->slots()->where('date', '2030-01-10')->where('start_time', '09:00:00')->count());
        $this->assertSame('booked', $pitch->slots()->where('date', '2030-01-10')->where('start_time', '15:00:00')->sole()->status);
        $this->artisan('slots:generate')->expectsOutput('Process completed successfully! Total new slots generated: 0')->assertSuccessful();
    }

    public function test_only_operational_venues_generate_and_reactivation_catches_up(): void
    {
        $suspended = $this->pitch(venue: ['status' => 'suspended']);
        $expired = $this->pitch(venue: ['subscription_price' => 10, 'subscription_expires_at' => now()->subDay()]);
        $deleted = $this->pitch();
        $deleted->tenant->delete();
        $inactive = $this->pitch(['status' => 'inactive']);
        $this->artisan('slots:generate')->assertSuccessful();
        foreach ([$suspended, $expired, $deleted, $inactive] as $pitch) {
            $this->assertSame(0, app(PitchSlotService::class)->syncBookingWindow($pitch));
        }
        $this->assertDatabaseCount('pitch_slots', 0);

        $suspended->tenant->update(['status' => 'active']);
        $this->artisan('slots:generate --rollover')->assertSuccessful();
        $this->assertSame(120, $suspended->slots()->count());
        $this->assertDatabaseCount('pitch_slots', 120);
    }

    public function test_bad_calendar_does_not_stop_later_venues_or_generate_a_minute_grid(): void
    {
        $broken = $this->pitch(['slot_duration_minutes' => 0]);
        $good = $this->pitch();
        $this->artisan('slots:generate --rollover')
            ->expectsOutputToContain("Pitch #{$broken->id} (venue #{$broken->tenant_id}) failed: Invalid calendar: slot_duration_minutes")
            ->expectsOutput('Failed pitches: 1. Total new slots generated: 120')->assertFailed();
        $this->assertSame(0, $broken->slots()->count());
        $this->assertSame(120, $good->slots()->count());

        $broken->update(['slot_duration_minutes' => 90]);
        $this->artisan('slots:generate')->assertSuccessful();
        $this->assertSame(60, $broken->slots()->count());
        $this->assertSame(120, $good->slots()->count());
    }

    public function test_single_pitch_retry_is_scoped_and_never_reopens_a_retired_reserved_period(): void
    {
        $pitch = $this->pitch();
        $other = $this->pitch();
        $this->artisan('slots:generate --pitch=invalid')->assertExitCode(2);
        $this->artisan('slots:generate --pitch=99999999')->assertFailed();
        $this->artisan("slots:generate --pitch={$pitch->id}")->assertSuccessful();
        $this->assertSame(0, $other->slots()->count());
        $retired = $pitch->slots()->where('date', '2030-01-20')->firstOrFail();
        $retired->update(['status' => 'booked']);
        $retired->delete();
        $this->artisan("slots:generate --pitch={$pitch->id}")
            ->expectsOutputToContain("pitch_slots.{$retired->id}")->assertFailed();
        $this->assertTrue($retired->refresh()->trashed());
        $this->assertSame('booked', $retired->status);
        $this->assertSame(0, $other->slots()->count());
    }

    private function pitch(array $changes = [], array $venue = []): Pitch
    {
        $tenant = Tenant::factory()->create($venue + [
            'status' => 'active', 'timezone' => 'Africa/Cairo', 'subscription_price' => 0,
            'phone' => '010'.fake()->unique()->numerify('########'),
        ]);

        return Pitch::factory()->for($tenant)->create($changes + [
            'status' => 'active', 'opening_time' => '08:00:00', 'closing_time' => '10:00:00', 'slot_duration_minutes' => 60,
        ]);
    }
}
