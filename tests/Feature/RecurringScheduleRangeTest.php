<?php

namespace Tests\Feature;

use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\RecurringSchedule;
use App\Models\Tenant;
use App\Models\User;
use App\Services\PitchSlotService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RecurringScheduleRangeTest extends TestCase
{
    use RefreshDatabase;

    private const URL = '/api/v1/partner/recurring-schedules';

    private Pitch $pitch;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(10, 0));
        $tenant = Tenant::factory()->create(['status' => 'active', 'timezone' => 'Africa/Cairo', 'phone' => '01000000009']);
        Sanctum::actingAs(User::factory()->for($tenant)->create()->assignRole('tenant_owner'));
        $this->pitch = Pitch::factory()->for($tenant)->create([
            'status' => 'active', 'opening_time' => '16:00:00', 'closing_time' => '17:00:00',
            'slot_duration_minutes' => 60, 'night_start_at' => '18:00:00', 'manual_day_price' => 300,
        ]);
        app(PitchSlotService::class)->syncBookingWindow($this->pitch);
    }

    public function test_only_common_sundays_conflict_and_an_extension_cannot_take_another_agreement(): void
    {
        $first = $this->postJson(self::URL, $this->agreement('2030-01-04', '2030-01-12'))->assertCreated()->json('data.id');
        $second = $this->postJson(self::URL, $this->agreement('2030-01-08'))->assertCreated()->json('data.id');
        $this->postJson(self::URL, $this->agreement('2030-01-06', '2030-01-06'))->assertUnprocessable();
        $this->patchJson(self::URL."/$first", ['end_date' => '2030-01-13'])->assertUnprocessable();
        $this->patchJson(self::URL."/$first", ['end_date' => null])->assertUnprocessable();
        $this->assertDatabaseHas('recurring_schedules', ['id' => $first, 'end_date' => '2030-01-12']);
        $this->assertSame($first, $this->slot('2030-01-06')->recurring_schedule_id);
        $this->assertSame($second, $this->slot('2030-01-13')->recurring_schedule_id);
        $this->patchJson(self::URL."/$first/toggle-pause")->assertOk();
        $this->patchJson(self::URL."/$first/toggle-pause")->assertOk()->assertJsonPath('data.status', 'active');
        $this->patchJson(self::URL."/$first/toggle-pause")->assertOk();
        $this->patchJson(self::URL."/$first", ['end_date' => '2030-01-13'])->assertOk();
        $this->patchJson(self::URL."/$first/toggle-pause")->assertUnprocessable();
        $this->assertSame('paused', RecurringSchedule::findOrFail($first)->status);
        $this->assertSame($second, $this->slot('2030-01-13')->recurring_schedule_id);
    }

    public function test_the_first_reservable_date_sets_the_price_not_an_earlier_special_price_or_a_blocked_date(): void
    {
        $this->slot('2030-01-06')->update(['manual_price' => 180]);
        $this->slot('2030-01-13')->update(['manual_price' => 210, 'status' => 'blocked_all']);
        $this->postJson(self::URL, $this->agreement('2030-01-08', '2030-01-27'))
            ->assertCreated()->assertJsonPath('data.agreed_price', 300);
        $this->assertSame('available', $this->slot('2030-01-06')->status);
        $this->assertSame('blocked_all', $this->slot('2030-01-13')->status);
        $this->assertEquals(300, $this->slot('2030-01-20')->manual_price);
        $this->assertEquals(300, $this->slot('2030-01-27')->manual_price);
    }

    public function test_an_unmarked_legacy_discount_cannot_become_the_recurring_price(): void
    {
        $this->slot('2030-01-06')->update(['manual_price' => 180]);
        $id = $this->postJson(self::URL, $this->agreement('2030-01-06', '2030-01-20'))
            ->assertCreated()->assertJsonPath('data.agreed_price', 300)->json('data.id');
        $this->assertEquals(300, $this->slot('2030-01-13')->manual_price);
        $this->postJson(self::URL."/$id/release-date", ['date' => '2030-01-06'])->assertOk();
        $this->assertEquals(180, $this->slot('2030-01-06')->manual_price);
    }

    public function test_an_expired_schedule_and_a_past_price_do_not_affect_a_new_customer(): void
    {
        $this->slot('2030-01-06')->update(['manual_price' => 180]);
        $this->postJson(self::URL, $this->agreement('2030-01-06', '2030-01-06'))->assertCreated();
        $this->travelTo(now('UTC')->setDate(2030, 1, 6)->setTime(15, 0));
        $this->postJson(self::URL, $this->agreement('2030-01-06', '2030-01-20'))
            ->assertCreated()->assertJsonPath('data.agreed_price', 300);
        $this->assertEquals(180, $this->slot('2030-01-06')->manual_price);
        $this->assertEquals(300, $this->slot('2030-01-13')->manual_price);
    }

    public function test_an_unavailable_or_empty_range_cannot_silently_activate_a_schedule(): void
    {
        $this->postJson(self::URL, $this->agreement('2030-01-07', '2030-01-12'))->assertUnprocessable();
        $slot = $this->slot('2030-01-06');
        $slot->update(['status' => 'blocked_all']);
        $data = $this->agreement('2030-01-06', '2030-01-06');
        $this->postJson(self::URL, $data)->assertUnprocessable();
        $this->assertDatabaseCount('recurring_schedules', 0);
        $slot->update(['status' => 'available']);
        $id = $this->postJson(self::URL, $data)->assertCreated()->json('data.id');
        $this->patchJson(self::URL."/$id/toggle-pause")->assertOk();
        $slot->refresh()->update(['status' => 'blocked_manual']);
        $this->patchJson(self::URL."/$id", ['status' => 'active'])->assertUnprocessable();
        $this->assertSame('paused', RecurringSchedule::findOrFail($id)->status);
        $this->assertSame('blocked_manual', $slot->refresh()->status);
    }

    public function test_cancelling_through_edit_cannot_be_reversed_by_a_status_edit(): void
    {
        $id = $this->postJson(self::URL, $this->agreement('2030-01-06'))->assertCreated()->json('data.id');
        $this->patchJson(self::URL."/$id", ['status' => 'cancelled'])->assertOk();
        $this->patchJson(self::URL."/$id", ['status' => 'active'])->assertUnprocessable();
        $this->patchJson(self::URL."/$id", ['status' => 'paused'])->assertUnprocessable();
        $this->assertSame('cancelled', RecurringSchedule::findOrFail($id)->status);
        $this->assertSame('available', $this->slot('2030-01-06')->status);
        $this->postJson(self::URL, $this->agreement('2030-01-06'))->assertCreated();
    }

    public function test_future_agreements_check_conflicts_beyond_the_window_without_generating_slots(): void
    {
        $this->postJson(self::URL, $this->agreement('2030-03-10', '2030-03-17'))
            ->assertCreated()->assertJsonPath('data.agreed_price', 300);
        $this->postJson(self::URL, $this->agreement('2030-03-17'))->assertUnprocessable();
        $this->postJson(self::URL, $this->agreement('2030-03-18'))->assertCreated();
        $this->assertDatabaseCount('pitch_slots', 60);
        $this->assertDatabaseMissing('pitch_slots', ['is_recurring' => true]);
        $this->travel(7)->days();
        app(PitchSlotService::class)->syncBookingWindow($this->pitch);
        $this->assertSame('booked', $this->slot('2030-03-10')->status);
    }

    public function test_a_missing_dst_hour_does_not_cancel_the_following_weeks(): void
    {
        $this->travelTo(now('UTC')->setDate(2027, 4, 20)->setTime(10, 0));
        $pitch = Pitch::factory()->for($this->pitch->tenant)->create([
            'status' => 'active', 'opening_time' => '23:00:00', 'closing_time' => '01:00:00',
            'slot_duration_minutes' => 60,
        ]);
        app(PitchSlotService::class)->syncBookingWindow($pitch);
        $data = ['pitch_id' => $pitch->id, 'day_of_week' => 4, 'start_time' => '00:00']
            + $this->agreement('2027-04-29', '2027-05-06');
        $id = $this->postJson(self::URL, $data)->assertCreated()->json('data.id');
        $this->getJson(self::URL."/$id")->assertOk()->assertJsonCount(1, 'data.occurrences')
            ->assertJsonPath('data.occurrences.0.date', '2027-05-06');
    }

    public function test_online_only_block_allows_a_manual_week_and_survives_release_and_rebooking(): void
    {
        $date = '2030-01-06';
        $slot = $this->slot($date);
        $url = "/api/v1/partner/slots/{$slot->id}";
        $this->patchJson("$url/toggle-block", ['block_type' => 'online'])->assertOk();
        $id = $this->postJson(self::URL, $this->agreement($date, $date))->assertCreated()->json('data.id');
        $this->assertSame($id, $slot->refresh()->recurring_schedule_id);
        $this->assertSame('booked', $slot->status);
        $this->postJson(self::URL."/$id/release-date", ['date' => $date])->assertOk();
        $this->assertSame('blocked_online', $slot->refresh()->status);
        $this->assertFalse(PitchSlot::whereKey($slot->id)->bookableOnline()->exists());
        $this->postJson("$url/manual-book", ['customer_name' => 'New', 'customer_phone' => '01000000005'])->assertCreated();
        $this->postJson("$url/cancel-booking")->assertOk()->assertJsonPath('data.slot.status', 'blocked_online');
        $this->assertFalse(PitchSlot::whereKey($slot->id)->bookableOnline()->exists());
    }

    public function test_a_one_day_price_is_not_a_weekly_rate_and_survives_pause_and_paid_cancellation(): void
    {
        $first = $this->slot('2030-01-06');
        $next = $this->slot('2030-01-13');
        $this->patchJson("/api/v1/partner/slots/{$first->id}/update-price", ['manual_price' => 180])->assertOk();
        $this->patchJson("/api/v1/partner/slots/{$next->id}/update-price", ['manual_price' => 450])->assertOk();
        $this->patchJson("/api/v1/partner/slots/{$next->id}/toggle-block", ['block_type' => 'online'])->assertOk();
        $id = $this->postJson(self::URL, $this->agreement('2030-01-06', '2030-01-13'))
            ->assertCreated()->assertJsonPath('data.agreed_price', 300)->json('data.id');
        $this->assertEquals(300, $next->refresh()->manual_price);
        $this->patchJson(self::URL."/$id/toggle-pause")->assertOk();
        $this->assertEquals(180, $first->refresh()->manual_price);
        $this->assertEquals(450, $next->refresh()->manual_price);
        $this->assertSame('blocked_online', $next->status);
        $this->patchJson(self::URL."/$id/toggle-pause")->assertOk();
        $this->postJson(self::URL."/$id/payments", [
            'idempotency_key' => 'deposit-13', 'items' => [['date' => '2030-01-13', 'amount' => 25]],
        ])->assertCreated();
        $this->postJson("/api/v1/partner/slots/{$next->id}/cancel-booking", ['refund_deposit' => true])
            ->assertOk()->assertJsonPath('data.slot.status', 'blocked_online')->assertJsonPath('data.slot.manual_price', '450.00');
        $this->assertNull($next->refresh()->manual_price_before_recurring);
        $this->assertNull($next->status_before_booking);
        $this->postJson("/api/v1/partner/slots/{$next->id}/manual-book", [
            'customer_name' => 'Walk-in', 'customer_phone' => '01000000001',
        ])->assertCreated()->assertJsonPath('data.booking.total_price', 450);
    }

    public function test_bulk_repricing_updates_each_eligible_range_and_not_a_previous_customer(): void
    {
        $ids = [];
        foreach (['2030-01-06', '2030-01-13', '2030-01-20'] as $date) {
            $ids[] = $this->postJson(self::URL, $this->agreement($date, $date))->assertCreated()->json('data.id');
        }
        $slot = $this->slot('2030-01-13');
        $this->patchJson("/api/v1/partner/slots/{$slot->id}/update-price", [
            'manual_price' => 380, 'apply_to_future' => true,
        ])->assertOk();
        $this->assertEquals(300, RecurringSchedule::findOrFail($ids[0])->agreed_price);
        $this->assertEquals(380, RecurringSchedule::findOrFail($ids[1])->agreed_price);
        $this->assertEquals(380, RecurringSchedule::findOrFail($ids[2])->agreed_price);
        $this->assertEquals(380, $this->slot('2030-01-20')->manual_price);
        $this->deleteJson(self::URL."/{$ids[2]}")->assertOk();
        $this->assertEquals(380, $this->slot('2030-01-20')->manual_price);
    }

    public function test_day_block_controls_release_without_disturbing_a_booking_and_legacy_holds_use_the_tariff(): void
    {
        $date = '2030-01-06';
        $id = $this->postJson(self::URL, $this->agreement($date, $date))->assertCreated()->json('data.id');
        $slot = $this->slot($date);
        $slot->forceFill(['manual_price_before_recurring' => null, 'manual_price' => 170])->save();
        $this->postJson("/api/v1/partner/pitches/{$this->pitch->id}/slots/toggle-day", [
            'date' => $date, 'action' => 'block', 'block_type' => 'all',
        ])->assertOk();
        $this->assertSame('booked', $slot->refresh()->status);
        $this->assertEquals(170, $slot->manual_price);
        $this->deleteJson(self::URL."/$id")->assertOk();
        $this->assertSame('blocked_all', $slot->refresh()->status);
        $this->assertEquals(300, $slot->manual_price);
    }

    private function agreement(string $start, ?string $end = null): array
    {
        return [
            'pitch_id' => $this->pitch->id, 'day_of_week' => 0, 'start_time' => '16:00',
            'customer_name' => 'Regular', 'customer_phone' => '01000000005',
            'start_date' => $start, 'end_date' => $end,
        ];
    }

    private function slot(string $date): PitchSlot
    {
        return $this->pitch->slots()->where('date', $date)->sole();
    }
}
