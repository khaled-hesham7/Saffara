<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class MultiSlotAnalyticsTest extends TestCase
{
    use RefreshDatabase;

    private const API = '/api/v1/partner/analytics/';
    private const CUSTOMER = ['customer_name' => 'Walk in', 'customer_phone' => '01000000011'];
    private array $ids;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(10, 0));
        $tenant = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000991', 'timezone' => 'Africa/Cairo']);
        $owner = User::factory()->for($tenant)->create()->assignRole('tenant_owner');
        $tenant->update(['owner_id' => $owner->id]);
        Sanctum::actingAs($owner);
        $pitch = Pitch::factory()->for($tenant)->create([
            'status' => 'active', 'opening_time' => '22:30:00', 'closing_time' => '02:15:00', 'slot_duration_minutes' => 75,
        ]);
        foreach ([['22:30', '23:45'], ['23:45', '01:00'], ['01:00', '02:15']] as [$start, $end]) {
            $this->ids[] = PitchSlot::factory()->for($pitch)->create([
                'date' => '2030-01-04', 'start_time' => $start.':00', 'end_time' => $end.':00',
            ])->id;
        }
    }

    public function test_occupancy_counts_each_minute_but_only_one_booking_across_midnight(): void
    {
        $this->postJson("/api/v1/partner/slots/{$this->ids[0]}/manual-book", self::CUSTOMER + ['slot_ids' => $this->ids])->assertCreated();
        $this->getJson(self::API.'forecast')->assertOk()
            ->assertJsonPath('data.windows.0.booking_count', 1)->assertJsonPath('data.windows.0.booked_minutes', 225)
            ->assertJsonPath('data.fully_booked_dates', ['2030-01-04']);
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(21, 0)); // 23:00 at the venue
        $this->getJson(self::API.'summary?period=today')->assertOk()
            ->assertJsonPath('data.booking_count', 1)->assertJsonPath('data.booked_minutes', 75);
        $this->getJson(self::API.'forecast')->assertOk()
            ->assertJsonPath('data.windows.0.booking_count', 0)->assertJsonPath('data.windows.0.booked_minutes', 150);
        $this->travelTo(now('UTC')->setDate(2030, 1, 5)->setTime(9, 0));
        $this->getJson(self::API.'summary?period=yesterday')->assertOk()
            ->assertJsonPath('data.booking_count', 1)->assertJsonPath('data.booked_minutes', 225)
            ->assertJsonPath('data.booked_hours', 3.75)->assertJsonPath('data.occupancy_rate', 100);
        $this->getJson(self::API.'booking-types?period=yesterday')->assertOk()
            ->assertJsonPath('data.types.manual.booking_count', 1)->assertJsonPath('data.types.manual.booked_minutes', 225)
            ->assertJsonMissingPath('data.types.unknown');
        $this->getJson(self::API.'heatmap?period=yesterday')->assertOk()
            ->assertJsonPath('data.rows.5.hours.0.booked_minutes', 60)->assertJsonPath('data.rows.5.hours.2.booked_minutes', 15);
    }

    public function test_cancellation_and_rebooking_of_a_middle_period_are_each_counted_once(): void
    {
        $this->postJson("/api/v1/partner/slots/{$this->ids[0]}/manual-book", self::CUSTOMER + ['slot_ids' => $this->ids])->assertCreated();
        $this->postJson("/api/v1/partner/slots/{$this->ids[1]}/cancel-booking")->assertOk();
        $this->postJson("/api/v1/partner/slots/{$this->ids[1]}/manual-book", self::CUSTOMER)->assertCreated();
        $this->travelTo(now('UTC')->setDate(2030, 1, 5)->setTime(9, 0));
        $this->getJson(self::API.'summary?period=yesterday')->assertOk()
            ->assertJsonPath('data.booking_count', 1)->assertJsonPath('data.cancelled_count', 1)
            ->assertJsonPath('data.booked_minutes', 75)->assertJsonPath('data.free_minutes', 150);
    }

    public function test_pending_payment_holds_all_periods_and_confirmation_attributes_all_minutes_to_online(): void
    {
        $slots = PitchSlot::whereKey($this->ids)->orderBy('id')->get();
        $pitch = $slots->first()->pitch;
        $booking = Booking::factory()->for($pitch->tenant)->for($pitch)->create([
            'pitch_slot_id' => $this->ids[0], 'period_count' => 3,
            'status' => 'pending_payment', 'booking_type' => 'online', 'paid_amount' => 0,
        ]);
        foreach ($slots as $position => $slot) {
            $booking->periods()->attach($slot->id, [
                'position' => $position, 'slot_date' => $slot->date->toDateString(),
                'slot_start' => $slot->start_time, 'slot_end' => $slot->end_time, 'price' => $slot->online_price,
            ]);
        }
        $this->getJson(self::API.'forecast')->assertOk()->assertJsonPath('data.windows.0.held_minutes', 225)
            ->assertJsonPath('data.windows.0.booking_count', 0)->assertJsonPath('data.next_available_slot', null);
        $booking->update(['status' => 'confirmed', 'paid_amount' => 50]);
        $slots->each->markBooked();
        $this->travelTo(now('UTC')->setDate(2030, 1, 5)->setTime(9, 0));
        $this->getJson(self::API.'booking-types?period=yesterday')->assertOk()
            ->assertJsonPath('data.types.online.booking_count', 1)->assertJsonPath('data.types.online.booked_minutes', 225)
            ->assertJsonPath('data.types.online.share_percent', 100)->assertJsonMissingPath('data.types.unknown');
    }
}
