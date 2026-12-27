<?php

namespace Tests\Feature;

use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\RecurringSchedule;
use App\Models\Tenant;
use App\Models\User;
use App\Services\RecurringScheduleService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RecurringOccurrenceTest extends TestCase
{
    use RefreshDatabase;

    private RecurringSchedule $schedule;
    private string $url;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(10, 30));
        $tenant = Tenant::factory()->create(['status' => 'active', 'timezone' => 'Africa/Cairo', 'phone' => '01000000009']);
        Sanctum::actingAs(User::factory()->for($tenant)->create()->assignRole('tenant_owner'));
        $pitch = Pitch::factory()->for($tenant)->create([
            'status' => 'active', 'opening_time' => '16:00:00', 'closing_time' => '17:00:00', 'slot_duration_minutes' => 60,
        ]);
        foreach (['2030-01-06', '2030-01-13', '2030-01-20'] as $date) {
            PitchSlot::factory()->for($pitch)->create([
                'date' => $date, 'start_time' => '16:00:00', 'end_time' => '17:00:00', 'manual_price' => '250.00',
            ]);
        }
        $this->schedule = app(RecurringScheduleService::class)->createRecurringSchedule($tenant, $pitch, [
            'day_of_week' => 0, 'start_time' => '16:00', 'customer_name' => 'Regular', 'customer_phone' => '01000000005',
        ]);
        $this->url = "/api/v1/partner/recurring-schedules/{$this->schedule->id}";
        $this->postJson($this->url.'/payments', [
            'idempotency_key' => 'weeks',
            'items' => [['date' => '2030-01-13', 'amount' => 40.25], ['date' => '2030-01-20', 'amount' => 250]],
        ])->assertCreated();
    }

    public function test_bulk_edits_that_would_release_a_collected_week_are_atomic(): void
    {
        $this->patchJson($this->url.'/toggle-pause')->assertUnprocessable();
        $this->patchJson($this->url, ['end_date' => '2030-01-06'])->assertUnprocessable();
        $this->deleteJson($this->url)->assertUnprocessable()->assertJsonValidationErrors('booking');

        $this->assertSame('active', $this->schedule->refresh()->status);
        $this->assertNull($this->schedule->end_date);
        $this->assertSame(3, $this->schedule->slots()->where('status', 'booked')->count());
        $this->assertDatabaseCount('recurring_schedule_exceptions', 0);
        $this->postJson($this->url.'/release-date', ['date' => '2030-01-06'])->assertOk();
    }

    public function test_repricing_preserves_individual_amounts_and_the_schedule_shows_each_balance(): void
    {
        [$first, $second, $third] = $this->schedule->slots()->orderBy('date')->get();
        $this->patchJson("/api/v1/partner/slots/{$second->id}/update-price", ['manual_price' => 300])->assertUnprocessable();
        $this->patchJson("/api/v1/partner/slots/{$first->id}/update-price", [
            'manual_price' => 350, 'apply_to_future' => true,
        ])->assertOk();
        $this->assertEquals(350, $this->schedule->refresh()->agreed_price);
        $this->assertEquals(350, $first->refresh()->manual_price);
        $this->assertEquals(250, $second->refresh()->manual_price);
        $this->assertEquals(250, $third->refresh()->manual_price);

        $this->getJson($this->url)->assertOk()->assertJsonCount(3, 'data.occurrences')
            ->assertJsonPath('data.occurrences.0.payment_status', 'unpaid')
            ->assertJsonPath('data.occurrences.0.booking_id', null)
            ->assertJsonPath('data.occurrences.0.remaining_amount', '350.00')
            ->assertJsonPath('data.occurrences.1.booking_id', $second->booking->id)
            ->assertJsonPath('data.occurrences.1.booking_status', 'confirmed')
            ->assertJsonPath('data.occurrences.1.payment_status', 'partial')
            ->assertJsonPath('data.occurrences.1.paid_amount', '40.25')
            ->assertJsonPath('data.occurrences.1.remaining_amount', '209.75')
            ->assertJsonPath('data.occurrences.2.payment_status', 'paid')
            ->assertJsonPath('data.occurrences.2.remaining_amount', '0.00');
        $this->getJson('/api/v1/partner/bookings')->assertOk()
            ->assertJsonPath('data.0.recurring_schedule_id', $this->schedule->id);
    }
}
