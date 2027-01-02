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

class ManualAttendanceTest extends TestCase
{
    use RefreshDatabase;

    private const API = '/api/v1/partner';
    private const DATE = '2030-01-06';
    private const SUMMARY = self::API.'/finance/summary?date_from='.self::DATE.'&date_to='.self::DATE;
    private Pitch $pitch;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 6)->setTime(10, 0));
        $venue = Tenant::factory()->create([
            'status' => 'active', 'phone' => '01000000524', 'timezone' => 'Asia/Kuwait', 'currency' => 'KWD',
        ]);
        $owner = User::factory()->for($venue)->create()->assignRole('tenant_owner');
        $venue->update(['owner_id' => $owner->id]);
        $this->pitch = Pitch::factory()->for($venue)->create([
            'opening_time' => '18:00:00', 'closing_time' => '02:00:00', 'slot_duration_minutes' => 60,
            'status' => 'active',
        ]);
        Sanctum::actingAs($owner);
    }

    public function test_partial_and_unpaid_remain_pending_past_midnight_until_the_pitch_closes(): void
    {
        $first = $this->slot('18:00', '19:00');
        $id = $this->manual($first, '2.000');
        $this->manual($this->slot('19:00', '20:00'));
        $url = self::API."/bookings/$id/payments";
        $this->travelTo(now('UTC')->setTime(20, 59, 59)); // 23:59:59 Kuwait
        $this->postJson($url, ['idempotency_key' => 'after-playing', 'amount' => '8.124'])
            ->assertCreated()->assertJsonPath('data.0.attendance_status', 'pending')
            ->assertJsonPath('data.0.attendance_deadline', '2030-01-07T02:00:00+03:00');
        $this->travel(2)->hours(); // 01:59:59 Kuwait, same operating day, different calendar date.
        $this->getJson(self::SUMMARY)->assertOk()->assertJsonPath('data.bookings.attendance_pending_count', 2)
            ->assertJsonPath('data.bookings.outstanding_amount', 10.126);
        $this->travel(1)->second();
        $this->getJson(self::API.'/bookings')->assertOk()->assertJsonPath('data.0.attendance_status', 'no_show')
            ->assertJsonPath('data.1.attendance_status', 'no_show')->assertJsonPath('data.1.remaining_amount', 0.001);
        $this->getJson(self::SUMMARY)->assertOk()
            ->assertJsonPath('data.bookings.no_show_count', 2)->assertJsonPath('data.bookings.attended_count', 0)
            ->assertJsonPath('data.bookings.no_show_uncollected_amount', 10.126)
            ->assertJsonPath('data.bookings.outstanding_amount', 0)->assertJsonPath('data.cash_flow.net_collected', 10.124);
        $this->getJson($this->calendar())->assertOk()->assertJsonPath('data.stats.no_show_count', 2)
            ->assertJsonPath('data.stats.day_revenue', 10.124)->assertJsonPath('data.stats.outstanding_amount', 0);
        $this->assertDatabaseCount('payments', 2);
        $this->assertDatabaseCount('partner_actions', 3);
        $this->assertSame('booked', $first->refresh()->status);

        // A subsequently recorded real payment can correct the classification, not backdate cash.
        $this->postJson($url, ['idempotency_key' => 'late-final', 'amount' => '0.001'])
            ->assertCreated()->assertJsonPath('data.0.attendance_status', 'attended');
        $this->getJson(self::SUMMARY)->assertOk()->assertJsonPath('data.bookings.attended_count', 1)
            ->assertJsonPath('data.bookings.no_show_count', 1)->assertJsonPath('data.cash_flow.net_collected', 10.124);
        $this->getJson(self::API.'/finance/summary')->assertOk()->assertJsonPath('data.cash_flow.net_collected', 0.001);
    }

    public function test_retained_cancellation_does_not_block_rebooking_or_turn_a_refund_into_a_no_show(): void
    {
        $slot = $this->slot('18:00', '19:00');
        $cancel = self::API."/slots/{$slot->id}/cancel-booking";
        $this->manual($slot);
        $this->postJson($cancel)->assertOk()->assertJsonPath('data.booking.attendance_status', 'cancelled');
        $this->manual($slot, '3.125');
        $this->postJson($cancel, ['refund_deposit' => true])->assertOk()
            ->assertJsonPath('data.booking.attendance_status', 'cancelled');
        $this->manual($slot, '3.125');
        $this->postJson($cancel, ['refund_deposit' => false])->assertOk()
            ->assertJsonPath('data.booking.attendance_status', 'no_show')->assertJsonPath('data.booking.status', 'cancelled');
        $this->manual($slot, '10.125');
        $this->getJson($this->calendar())->assertOk()
            ->assertJsonPath('data.stats.attended_count', 1)->assertJsonPath('data.stats.no_show_count', 1)
            ->assertJsonPath('data.stats.retained_cancellation_count', 1)->assertJsonPath('data.stats.booking_count', 1)
            ->assertJsonPath('data.stats.day_revenue', 13.25)->assertJsonPath('data.slots.0.booking.attendance_status', 'attended');
        $this->getJson(self::SUMMARY)->assertOk()->assertJsonPath('data.bookings.booking_count', 1)
            ->assertJsonPath('data.bookings.retained_cancellation_count', 1)
            ->assertJsonPath('data.bookings.no_show_count', 1)->assertJsonPath('data.cash_flow.net_collected', 13.25);
    }

    public function test_legacy_multi_slot_sessions_crossing_midnight_still_use_the_operating_days_close(): void
    {
        $last = $this->slot('00:00', '01:00');
        $first = $this->slot('23:00', '00:00');
        $before = $this->slot('22:00', '23:00');
        $id = $this->manual($first, '5.000', ['slot_ids' => [$last->id, $first->id, $before->id]]);
        $booking = Booking::findOrFail($id);
        $this->assertSame('2030-01-06 22:00:00', $booking->settles_at->utc()->toDateTimeString());
        $this->travelTo(now('UTC')->setDate(2030, 1, 6)->setTime(22, 59, 59));
        $this->getJson(self::SUMMARY)->assertOk()->assertJsonPath('data.bookings.attendance_pending_count', 1)
            ->assertJsonPath('data.bookings.outstanding_amount', 25.375);
        $booking->update(['settles_at' => null]);
        $this->getJson($this->calendar())->assertOk()->assertJsonPath('data.stats.attendance_pending_count', 1)
            ->assertJsonPath('data.slots.2.booking.attendance_deadline', '2030-01-07T02:00:00+03:00')
            ->assertJsonPath('data.slots.2.booking.attendance_status', 'pending');
        $this->travel(1)->second();
        $this->getJson(self::SUMMARY)->assertOk()->assertJsonPath('data.bookings.no_show_count', 1)
            ->assertJsonPath('data.bookings.no_show_uncollected_amount', 25.375);
        $this->getJson($this->calendar())->assertOk()->assertJsonPath('data.stats.no_show_count', 1)
            ->assertJsonPath('data.slots.0.booking.attendance_status', 'no_show')
            ->assertJsonPath('data.slots.2.booking.attendance_status', 'no_show');
    }

    public function test_regular_pitch_uses_exact_closing_time_even_with_an_unused_tail_and_a_later_calendar_change(): void
    {
        $this->pitch->update(['closing_time' => '22:15:00']);
        $slot = $this->slot('18:00', '19:00');
        $slot->forceFill(['day_opening_time' => '18:00:00', 'day_closing_time' => '22:15:00'])->save();
        $this->manual($slot, '2.000');
        $this->travelTo(now('UTC')->setTime(19, 14, 59));
        $this->pitch->update(['closing_time' => '18:00:00']);
        $this->getJson(self::API.'/bookings')->assertOk()
            ->assertJsonPath('data.0.attendance_status', 'pending')
            ->assertJsonPath('data.0.attendance_deadline', '2030-01-06T22:15:00+03:00');
        $this->travel(1)->second();
        $this->getJson(self::SUMMARY)->assertOk()->assertJsonPath('data.bookings.no_show_count', 1)
            ->assertJsonPath('data.bookings.no_show_uncollected_amount', 8.125);
    }

    public function test_legacy_24_hour_multi_slot_booking_gets_twelve_hours_after_the_last_period(): void
    {
        $this->pitch->update(['closing_time' => '18:00:00']);
        $first = $this->slot('23:00', '00:00');
        $last = $this->slot('00:00', '01:00');
        $id = $this->manual($first, '2.000', ['slot_ids' => [$first->id, $last->id]]);
        Booking::whereKey($id)->update(['settles_at' => null]);
        $this->travelTo(now('UTC')->setDate(2030, 1, 7)->setTime(9, 59, 59));
        $this->getJson(self::API.'/bookings')->assertOk()->assertJsonPath('data.0.attendance_status', 'pending')
            ->assertJsonPath('data.0.attendance_deadline', '2030-01-07T13:00:00+03:00');
        $this->travel(1)->second();
        $this->getJson(self::SUMMARY)->assertOk()
            ->assertJsonPath('data.bookings.no_show_count', 1)->assertJsonPath('data.bookings.outstanding_amount', 0);
    }

    private function slot(string $from, string $to): PitchSlot
    {
        return PitchSlot::factory()->for($this->pitch)->create([
            'date' => self::DATE, 'start_time' => $from.':00', 'end_time' => $to.':00',
            'manual_price' => '10.125', 'online_price' => '10.125',
        ]);
    }

    private function manual(PitchSlot $slot, string $amount = '0.000', array $extra = []): int
    {
        return $this->postJson(self::API."/slots/{$slot->id}/manual-book", $extra + [
            'customer_name' => 'سليم', 'customer_phone' => '01000000525', 'deposit_amount' => $amount,
            'attendance_status' => 'no_show',
        ])->assertCreated()->assertJsonPath('data.booking.attendance_status', $amount === '10.125' ? 'attended' : 'pending')
            ->json('data.booking.id');
    }

    private function calendar(): string
    {
        return self::API."/pitches/{$this->pitch->id}/slots?date=".self::DATE;
    }
}
