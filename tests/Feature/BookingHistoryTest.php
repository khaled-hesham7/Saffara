<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class BookingHistoryTest extends TestCase
{
    use RefreshDatabase;

    public function test_partner_can_filter_only_their_venue_bookings(): void
    {
        $tenant = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000123']);
        $anotherTenant = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000456']);
        $matching = $this->booking($tenant, '2030-05-03', ['booking_type' => 'manual', 'notes' => 'Call on arrival']);
        $this->booking($tenant, '2030-05-10', ['booking_type' => 'manual']);
        $foreign = $this->booking($anotherTenant, '2030-05-03', ['booking_type' => 'manual']);
        $matching->pitch->delete();
        $matching->slot->delete();

        $owner = User::factory()->for($tenant)->create()->assignRole('tenant_owner');
        Sanctum::actingAs($owner);
        $url = '/api/v1/partner/bookings';

        $this->getJson($url.'?date_from=2030-05-03&date_to=2030-05-03&status=confirmed&booking_type=manual&per_page=1')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.id', $matching->id)
            ->assertJsonPath('data.0.slot.date', '2030-05-03')
            ->assertJsonPath('data.0.notes', 'Call on arrival');

        $this->getJson($url.'?pitch_id='.$foreign->pitch_id)->assertOk()->assertJsonCount(0, 'data');
        $this->getJson($url.'?date_to=2030-05-03')->assertOk()->assertJsonPath('meta.total', 1);
        $this->getJson($url.'?date_from=2030-05-04&date_to=2030-05-03')->assertUnprocessable();
    }

    public function test_staff_need_the_booking_view_permission(): void
    {
        $tenant = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000123']);
        $staff = User::factory()->for($tenant)->create()->assignRole('tenant_staff');
        Sanctum::actingAs($staff);

        $this->getJson('/api/v1/partner/bookings')->assertForbidden();

        $staff->givePermissionTo('bookings.view');
        $this->getJson('/api/v1/partner/bookings')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_player_can_only_see_their_own_booking_and_not_internal_fields(): void
    {
        $tenant = Tenant::factory()->create(['currency' => 'KWD', 'timezone' => 'Asia/Kuwait', 'phone' => '01000000123']);
        $playerRole = Role::findOrCreate('player');
        $player = User::factory()->create()->assignRole($playerRole);
        $otherPlayer = User::factory()->create()->assignRole($playerRole);
        $own = $this->booking($tenant, '2030-05-03', [
            'user_id' => $player->id,
            'total_price' => '12.345',
            'notes' => 'Staff-only note',
            'status' => 'cancelled',
        ]);
        $other = $this->booking($tenant, '2030-05-03', ['user_id' => $otherPlayer->id]);
        $this->booking($tenant, '2030-05-03', ['booking_type' => 'manual', 'customer_phone' => $player->phone]);

        $url = '/api/v1/player/bookings';
        $this->getJson($url)->assertUnauthorized();
        Sanctum::actingAs($player);

        $this->getJson($url)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $own->id);
        $this->getJson($url.'/'.$own->id)
            ->assertOk()
            ->assertJsonPath('data.booking_code', $own->booking_code)
            ->assertJsonPath('data.status', 'cancelled')
            ->assertJsonPath('data.total_price', 12.345)
            ->assertJsonPath('data.currency', 'KWD')
            ->assertJsonPath('data.slot.timezone', 'Asia/Kuwait')
            ->assertJsonMissingPath('data.notes')
            ->assertJsonMissingPath('data.commission_amount');
        $this->getJson($url.'/'.$other->id)->assertNotFound();
    }

    private function booking(Tenant $tenant, string $date, array $attributes): Booking
    {
        $pitch = Pitch::factory()->for($tenant)->create();
        $slot = PitchSlot::factory()->for($pitch)->create(['date' => $date]);

        return Booking::factory()->for($tenant)->for($pitch)->for($slot, 'slot')
            ->create($attributes + ['user_id' => null]);
    }
}
