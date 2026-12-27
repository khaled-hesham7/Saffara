<?php

namespace Tests\Feature;

use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use App\Services\PitchSlotService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class FixedDurationBookingsTest extends TestCase
{
    use RefreshDatabase;

    private const CUSTOMER = ['customer_name' => 'Regular', 'customer_phone' => '01000000986'];

    private Tenant $tenant;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(10, 0));
        $this->tenant = Tenant::factory()->create([
            'status' => 'active', 'phone' => '01000000987', 'timezone' => 'Africa/Cairo',
            'online_payment_mode' => 'percentage', 'online_payment_value' => 25,
        ]);
        $owner = User::factory()->for($this->tenant)->create()->assignRole('tenant_owner');
        $this->tenant->update(['owner_id' => $owner->id]);
        Sanctum::actingAs($owner);
    }

    public function test_manual_booking_uses_one_fifty_minute_price_even_without_a_deposit(): void
    {
        $pitch = $this->pitch([
            'sport_type' => 'badminton', 'opening_time' => '16:15:00', 'closing_time' => '18:00:00',
            'slot_duration_minutes' => 50, 'night_start_at' => '17:00:00',
        ]);
        $day = $this->slot($pitch, '16:15:00');
        $night = $this->slot($pitch, '17:05:00');
        $this->postJson("/api/v1/partner/slots/{$day->id}/manual-book", self::CUSTOMER)
            ->assertCreated()->assertJsonPath('data.slot.end_time', '17:05')
            ->assertJsonPath('data.booking.total_price', 160)->assertJsonPath('data.booking.paid_amount', 0)
            ->assertJsonPath('data.booking.remaining_amount', 160);
        $this->assertDatabaseCount('payments', 0);
        $this->postJson("/api/v1/partner/slots/{$night->id}/manual-book", self::CUSTOMER + ['deposit_amount' => 240])
            ->assertCreated()->assertJsonPath('data.slot.end_time', '17:55')
            ->assertJsonPath('data.booking.total_price', 240)->assertJsonPath('data.booking.remaining_amount', 0);
        $this->assertDatabaseHas('payments', ['amount' => 240, 'payment_type' => 'full']);
    }

    public function test_online_availability_and_checkout_use_a_single_seventy_five_minute_period_across_midnight(): void
    {
        $pitch = $this->pitch();
        $slot = $this->slot($pitch, '23:45:00');
        $url = "/api/v1/player/pitches/{$pitch->id}/available-slots?date=2030-01-06";
        Sanctum::actingAs(User::factory()->create()->assignRole(Role::findOrCreate('player', 'web')));
        $this->getJson($url)->assertOk()->assertJsonPath('data.available_count', 3)
            ->assertJsonFragment(['start_time' => '23:45', 'end_time' => '01:00', 'online_price' => 320]);
        $this->getJson("/api/v1/player/slots/{$slot->id}/quote")->assertOk()->assertJsonPath('data.deposit_amount', '80.00');
        $this->postJson("/api/v1/player/slots/{$slot->id}/checkout")->assertCreated()
            ->assertJsonPath('data.status', 'pending_payment')->assertJsonPath('data.slot.date', '2030-01-06')
            ->assertJsonPath('data.slot.start_time', '23:45')->assertJsonPath('data.slot.end_time', '01:00')
            ->assertJsonPath('data.total_price', 320)->assertJsonPath('data.deposit_amount', 80);
        $this->getJson($url)->assertOk()->assertJsonPath('data.available_count', 2)
            ->assertJsonMissing(['id' => $slot->id])->assertJsonFragment(['start_time' => '01:00']);
    }

    public function test_weekly_reservations_use_the_pitches_own_period_and_operating_weekday(): void
    {
        $pitch = $this->pitch();
        $url = '/api/v1/partner/recurring-schedules';
        $data = self::CUSTOMER + [
            'pitch_id' => $pitch->id, 'start_date' => '2030-01-06', 'end_date' => '2030-01-13',
            'day_of_week' => 0, 'start_time' => '01:00',
        ];
        $this->postJson($url, $data + ['end_time' => '02:00'])->assertUnprocessable();
        $id = $this->postJson($url, $data)->assertCreated()
            ->assertJsonPath('data.end_time', '02:15')->assertJsonPath('data.agreed_price', 240)->json('data.id');
        $this->getJson("$url/$id")->assertOk()->assertJsonCount(2, 'data.occurrences')
            ->assertJsonPath('data.occurrences.0.date', '2030-01-06')
            ->assertJsonPath('data.occurrences.1.date', '2030-01-13')
            ->assertJsonPath('data.occurrences.1.remaining_amount', '240.00');
        $this->assertDatabaseCount('bookings', 0);
        $this->assertDatabaseCount('payments', 0);
    }

    private function pitch(array $overrides = []): Pitch
    {
        $pitch = Pitch::factory()->for($this->tenant)->create($overrides + [
            'status' => 'active', 'sport_type' => 'padel',
            'opening_time' => '22:30:00', 'closing_time' => '02:30:00', 'slot_duration_minutes' => 75,
            'night_start_at' => '23:00:00', 'manual_day_price' => 160, 'manual_night_price' => 240,
            'online_day_price' => 200, 'online_night_price' => 320,
        ]);
        app(PitchSlotService::class)->syncBookingWindow($pitch);

        return $pitch;
    }

    private function slot(Pitch $pitch, string $time): PitchSlot
    {
        return $pitch->slots()->where('date', '2030-01-06')->where('start_time', $time)->sole();
    }
}
