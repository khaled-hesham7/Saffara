<?php

namespace Tests\Feature;

use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use App\Services\PitchSlotService;
use App\Support\VenueTime;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ClockChangeBookingTest extends TestCase
{
    use RefreshDatabase;

    private function pitch(string $timezone = 'Africa/Cairo', array $attributes = []): Pitch
    {
        $tenant = Tenant::factory()->create(['status' => 'active', 'timezone' => $timezone, 'phone' => '01000000960']);

        return Pitch::factory()->for($tenant)->create($attributes + [
            'status' => 'active', 'opening_time' => '20:00:00', 'closing_time' => '04:00:00',
            'slot_duration_minutes' => 60, 'night_start_at' => '01:00:00',
            'manual_day_price' => 250, 'online_day_price' => 260,
            'manual_night_price' => 500, 'online_night_price' => 510,
        ]);
    }

    public function test_price_switches_at_the_next_calendar_days_cutoff_not_at_opening(): void
    {
        $this->travelTo(Carbon::parse('2027-01-01 09:00', 'UTC'));
        $pitch = $this->pitch();
        $service = app(PitchSlotService::class);
        $service->syncBookingWindow($pitch);
        $slots = $pitch->slots()->where('date', '2027-01-02')->get()->keyBy('start_time');
        foreach (['20:00:00', '00:00:00', '01:00:00', '03:00:00'] as $time) {
            $night = in_array($time, ['01:00:00', '03:00:00'], true);
            $this->assertEquals($night ? 500 : 250, $slots[$time]->manual_price);
            $this->assertEquals($night ? 510 : 260, $slots[$time]->online_price);
        }
        $pitch->night_start_at = '17:00';
        foreach (['20:00:00', '00:00:00'] as $time) {
            $this->assertEquals(500, $service->slotPrices($pitch, collect(), $time)['manual_price']);
        }
    }

    public function test_spring_gap_is_not_generated_and_legacy_rows_are_not_bookable_on_either_channel(): void
    {
        $this->travelTo(Carbon::parse('2027-04-20 09:00', 'UTC'));
        $pitch = $this->pitch();
        $service = app(PitchSlotService::class);
        $this->assertSame(60 * 8 - 1, $service->syncBookingWindow($pitch));
        $this->assertSame(0, $service->syncBookingWindow($pitch));
        $day = '2027-04-29';
        $slots = $pitch->slots()->where('date', $day)->get()->keyBy('start_time');
        $this->assertCount(7, $slots);
        $this->assertFalse($slots->has('00:00:00'));
        $this->assertTrue($slots->has('01:00:00'));
        foreach ($slots as $slot) {
            $this->assertEquals(60, $pitch->slotStartsAt($slot->date, $slot->start_time)
                ->diffInMinutes($pitch->slotEndsAt($slot->date, $slot->start_time, $slot->end_time)));
        }
        $missing = PitchSlot::factory()->for($pitch)->create([
            'date' => $day, 'start_time' => '00:00:00', 'end_time' => '01:00:00',
        ]);
        $this->assertFalse(PitchSlot::whereKey($missing->id)->bookableOnline()->exists());
        $this->getJson("/api/v1/player/pitches/{$pitch->id}/available-slots?date={$day}")
            ->assertOk()->assertJsonPath('data.available_count', 7);
        $owner = User::factory()->for($pitch->tenant)->create()->assignRole('tenant_owner');
        Sanctum::actingAs($owner);
        $this->assertFalse($service->lockSlotForCheckout($missing, $owner));
        $this->postJson("/api/v1/partner/slots/{$missing->id}/manual-book", [
            'customer_name' => 'Customer', 'customer_phone' => '01000000986',
        ])->assertUnprocessable();
        $this->assertDatabaseCount('bookings', 0);
    }

    public function test_period_crossing_the_gap_is_skipped_without_shifting_subsequent_starts(): void
    {
        $this->travelTo(Carbon::parse('2027-04-20 09:00', 'UTC'));
        $pitch = $this->pitch(attributes: ['slot_duration_minutes' => 90]);
        $grid = $pitch->slotGrid(VenueTime::date('2027-04-29', $pitch->tenant));
        $this->assertSame(['20:00:00', '21:30:00', '02:00:00'], array_keys($grid));
        $this->assertCount(5, $pitch->nominalSlotGrid());
        $this->assertSame($pitch->nominalSlotGrid(), $pitch->slotGrid(VenueTime::date('2027-04-30', $pitch->tenant)));
    }

    public function test_fall_back_only_exposes_complete_nonoverlapping_periods_and_never_resells_elapsed_time(): void
    {
        $this->travelTo(Carbon::parse('2027-11-06 09:00', 'UTC'));
        $pitch = $this->pitch('America/New_York', ['slot_duration_minutes' => 30]);
        app(PitchSlotService::class)->syncBookingWindow($pitch);
        $slots = $pitch->slots()->where('date', '2027-11-06')->inOperatingOrder($pitch)->get();
        $this->assertCount(15, $slots);
        $previousEnd = null;
        foreach ($slots as $slot) {
            $start = $pitch->slotStartsAt($slot->date, $slot->start_time);
            $end = $pitch->slotEndsAt($slot->date, $slot->start_time, $slot->end_time);
            $this->assertEquals(30, $start->diffInMinutes($end));
            $this->assertTrue($previousEnd === null || $previousEnd->lte($start));
            $previousEnd = $end;
        }
        foreach (['05:05', '06:05'] as $utc) {
            $this->travelTo(Carbon::parse("2027-11-07 {$utc}", 'UTC'));
            $upcoming = $slots->filter(fn ($slot) => $pitch->slotStartsAt($slot->date, $slot->start_time)->isFuture());
            $this->assertEqualsCanonicalizing($upcoming->modelKeys(), $pitch->slots()->where('date', '2027-11-06')
                ->bookableOnline($pitch->tenant)->pluck('id')->all());
        }
    }
}
