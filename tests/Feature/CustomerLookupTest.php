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

class CustomerLookupTest extends TestCase
{
    use RefreshDatabase;

    private const PARTNER = '/api/v1/partner';
    private const LOOKUP = self::PARTNER.'/customers/lookup?phone=';
    private const PHONE = '01000008701';
    private Tenant $club;
    private Pitch $pitch;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(11, 0));
        $this->club = Tenant::factory()->create([
            'status' => 'active', 'phone' => '01000008700', 'country_code' => 'EG', 'currency' => 'EGP',
            'timezone' => 'Africa/Cairo',
        ]);
        $owner = User::factory()->for($this->club)->create()->assignRole('tenant_owner');
        $this->club->update(['owner_id' => $owner->id]);
        $this->pitch = Pitch::factory()->for($this->club)->create([
            'status' => 'active', 'opening_time' => '12:00:00', 'closing_time' => '23:00:00', 'slot_duration_minutes' => 60,
        ]);
        Sanctum::actingAs($owner);
    }

    public function test_prefix_is_normalized_limited_and_deduplicated_but_only_an_exact_number_gets_history(): void
    {
        $this->book(12, self::PHONE, 'Old');
        $this->book(13, '+201000008701', 'منى');
        for ($i = 2; $i <= 7; $i++) {
            $this->book(12 + $i, '0100000870'.$i, 'Name '.$i);
        }

        foreach (['٠١٠', '+20 100', '0020100', '002010000087'] as $prefix) {
            $this->getJson(self::LOOKUP.rawurlencode($prefix))->assertOk()
                ->assertJsonCount(5, 'data.suggestions')->assertJsonPath('data.exact_match', null)
                ->assertJsonPath('data.suggestions.0.customer_phone', self::PHONE)
                ->assertJsonPath('data.suggestions.0.customer_name', 'منى')
                ->assertJsonPath('data.suggestions.1.customer_name', 'Name 2')
                ->assertJsonMissingPath('data.suggestions.0.booking_count')->assertDontSee('Private');
        }
        $exact = $this->getJson(self::LOOKUP.'%2B201000008701')->assertOk()->assertJsonCount(1, 'data.suggestions')
            ->assertJsonPath('data.exact_match.customer_name', 'منى')
            ->assertJsonPath('data.exact_match.customer_phone', self::PHONE)
            ->assertJsonPath('data.exact_match.booking_count', 2)
            ->assertJsonPath('data.exact_match.attended_count', 2)
            ->assertJsonPath('data.exact_match.no_show_percentage', 0)
            ->assertJsonMissingPath('data.exact_match.paid_amount')->assertDontSee('Private');
        $this->assertStringContainsString('no-store', $exact->headers->get('Cache-Control'));
        $this->assertDatabaseCount('bookings', 8);
    }

    public function test_unknown_and_foreign_club_numbers_and_unconfirmed_online_checkouts_do_not_identify_anyone(): void
    {
        $other = Tenant::factory()->create(['phone' => '01000008775', 'status' => 'active']);
        $otherPitch = Pitch::factory()->for($other)->create();
        Booking::factory()->create([
            'tenant_id' => $other->id, 'pitch_id' => $otherPitch->id,
            'pitch_slot_id' => PitchSlot::factory()->for($otherPitch)->create()->id,
            'booking_type' => 'manual', 'user_id' => null, 'customer_name' => 'Other', 'customer_phone' => self::PHONE,
        ]);
        $pending = Booking::factory()->create([
            'tenant_id' => $this->club->id, 'pitch_id' => $this->pitch->id, 'pitch_slot_id' => $this->slot(14)->id,
            'status' => 'pending_payment', 'customer_phone' => self::PHONE, 'customer_name' => 'Not confirmed',
        ]);

        foreach (['01', '8701', self::PHONE.'&tenant_id='.$other->id] as $value) {
            $this->getJson(self::LOOKUP.$value)->assertOk()->assertExactJson([
                'success' => true, 'data' => ['suggestions' => [], 'exact_match' => null],
            ]);
        }
        $this->getJson(self::LOOKUP.'abc')->assertUnprocessable();
        $this->getJson(self::LOOKUP)->assertUnprocessable();
        $this->postJson($this->url(15), ['customer_phone' => self::PHONE])->assertUnprocessable()
            ->assertJsonValidationErrors('customer_name');
        $pending->update(['status' => 'confirmed', 'customer_name' => 'Online']);
        $this->getJson(self::LOOKUP.self::PHONE)->assertOk()->assertJsonPath('data.exact_match.customer_name', 'Online')
            ->assertJsonPath('data.exact_match.booking_count', 1)->assertDontSee('Other');
    }

    public function test_auto_fill_rechecks_the_full_number_on_manual_and_weekly_creation_and_preserves_an_explicit_name(): void
    {
        $this->slot(18);
        $weekly = ['pitch_id' => $this->pitch->id, 'day_of_week' => 0, 'start_time' => '18:00'];
        $this->postJson(self::PARTNER.'/recurring-schedules', $weekly + [
            'customer_name' => 'أحمد', 'customer_phone' => self::PHONE,
        ])->assertCreated();
        $this->getJson(self::LOOKUP.'0100000870')->assertOk()->assertJsonCount(1, 'data.suggestions')
            ->assertJsonPath('data.exact_match', null);
        $this->getJson(self::LOOKUP.self::PHONE)->assertOk()->assertJsonPath('data.exact_match.has_active_recurring', true)
            ->assertJsonPath('data.exact_match.booking_count', 1);
        $url = $this->url(19);
        $this->postJson($url, ['customer_phone' => '0100000870'])->assertUnprocessable()->assertJsonValidationErrors('customer_name');
        $this->postJson($url, ['customer_phone' => '٠١٠٠٠٠٠٨٧٠١'])->assertCreated();
        $this->assertSame('أحمد', Booking::sole()->customer_name);

        $this->travel(1)->second();
        $this->book(20, self::PHONE, 'New name');
        $this->slot(21);
        $this->postJson(self::PARTNER.'/recurring-schedules', [
            'start_time' => '21:00', 'customer_phone' => '+201000008701',
        ] + $weekly)->assertCreated()->assertJsonPath('data.customer_name', 'New name');
        $this->assertDatabaseCount('bookings', 2);
    }

    public function test_staff_can_read_without_a_shift_but_booking_and_name_fill_require_separate_live_permissions(): void
    {
        $this->book(12, self::PHONE, 'Known');
        $staff = User::factory()->for($this->club)->create()->assignRole('tenant_staff')
            ->givePermissionTo(['shifts.self', 'bookings.manual_create']);
        Sanctum::actingAs($staff);
        $this->getJson(self::LOOKUP.self::PHONE)->assertForbidden();
        $staff->givePermissionTo('customers.view');
        $this->getJson(self::LOOKUP.self::PHONE)->assertOk()->assertJsonPath('data.exact_match.customer_name', 'Known');
        $url = $this->url(13);
        $this->postJson($url, ['customer_phone' => self::PHONE])->assertConflict()->assertJsonPath('code', 'shift_required');
        $this->postJson(self::PARTNER.'/shifts')->assertCreated();
        $staff->revokePermissionTo('customers.view');
        $this->getJson(self::LOOKUP.self::PHONE)->assertForbidden();
        $this->postJson($url, ['customer_phone' => self::PHONE])->assertUnprocessable()->assertJsonValidationErrors('customer_name');
        $staff->givePermissionTo('customers.view');
        $this->postJson($url, ['customer_phone' => self::PHONE])->assertCreated();
        $this->assertSame('Known', Booking::latest('id')->firstOrFail()->customer_name);
    }

    private function slot(int $hour): PitchSlot
    {
        return PitchSlot::factory()->for($this->pitch)->create([
            'date' => '2030-01-06', 'start_time' => "$hour:00:00", 'end_time' => ($hour + 1).':00:00',
            'manual_price' => 100, 'online_price' => 100,
        ]);
    }

    private function url(int $hour): string
    {
        $slot = $this->slot($hour);

        return self::PARTNER."/slots/{$slot->id}/manual-book";
    }

    private function book(int $hour, string $phone, string $name): void
    {
        $this->postJson($this->url($hour), [
            'customer_phone' => $phone, 'customer_name' => $name, 'notes' => 'Private', 'deposit_amount' => 100,
        ])->assertCreated();
    }
}
