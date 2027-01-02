<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\BookingLink;
use App\Models\PartnerActivity;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class BookingLinkTest extends TestCase
{
    use RefreshDatabase;

    private const LINKS = '/api/v1/partner/booking-links';
    private const ACCEPT = '/api/v1/player/booking-links/accept';
    private const HISTORY = '/api/v1/player/bookings';
    private const PHONE = '01000008601';
    private Tenant $club;
    private User $owner;
    private User $player;
    private Pitch $pitch;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(11, 0));
        $this->club = Tenant::factory()->create([
            'phone' => '01000008600', 'country_code' => 'EG', 'currency' => 'EGP',
            'timezone' => 'Africa/Cairo', 'status' => 'active',
        ]);
        $this->owner = User::factory()->for($this->club)->create()->assignRole('tenant_owner');
        $this->club->update(['owner_id' => $this->owner->id]);
        $this->pitch = Pitch::factory()->for($this->club)->create(['status' => 'active']);
        $this->player = User::factory()->create(['phone' => '+201000008601'])->assignRole(Role::findOrCreate('player', 'web'));
        Sanctum::actingAs($this->owner);
    }

    public function test_invite_covers_only_the_selected_rows_once_and_revoke_removes_access_without_cancelling(): void
    {
        $first = $this->manual(13);
        $second = $this->manual(14, '٠١٠٠٠٠٠٨٦٠١');
        $request = ['customer_phone' => '00201000008601', 'booking_ids' => [$second->id, $first->id]];
        $issued = $this->postJson(self::LINKS, $request)->assertCreated()->assertJsonPath('data.status', 'pending');
        $this->assertStringContainsString('no-store', $issued->headers->get('Cache-Control'));
        $id = $issued->json('data.id');
        $token = $issued->json('data.token');
        $this->assertSame(hash('sha256', $token), BookingLink::sole()->token_hash);
        $audit = PartnerActivity::where('action', 'booking_link.store')->sole();
        $this->assertSame([$first->id, $second->id], $audit->targets['booking_ids']);
        $this->assertSame($id, $audit->targets['booking_link_id']);
        $this->assertStringNotContainsString($token, $audit->getRawOriginal('targets'));
        $this->assertStringNotContainsString(self::PHONE, $audit->getRawOriginal('targets'));
        $this->getJson(self::LINKS."/$id")->assertOk()->assertJsonMissingPath('data.token')->assertDontSee($token);
        $this->postJson(self::LINKS, $request)->assertConflict();
        $this->getJson('/api/v1/partner/bookings')->assertOk()->assertJsonPath('data.0.player_link.id', $id);

        $later = $this->manual(15);
        Sanctum::actingAs($this->player);
        $this->postJson(self::ACCEPT, ['token' => $token])->assertOk()->assertJsonPath('data.status', 'linked')
            ->assertJsonPath('data.booking_ids', [$first->id, $second->id])->assertDontSee($token);
        $this->assertNull(BookingLink::sole()->token_hash);
        $this->postJson(self::ACCEPT, ['token' => $token])->assertNotFound();
        $this->travel(25)->hours();
        $this->getJson(self::HISTORY)->assertOk()->assertJsonCount(2, 'data')->assertJsonMissingPath('data.0.player_link');
        $this->getJson(self::HISTORY."/{$later->id}")->assertNotFound();
        Sanctum::actingAs($this->owner);
        $this->getJson('/api/v1/partner/customers/history?phone='.self::PHONE)->assertOk()
            ->assertJsonPath('data.1.player_link.status', 'linked')->assertJsonPath('customer.booking_count', 3)
            ->assertDontSee($token)->assertDontSee($this->player->email);
        $this->postJson(self::LINKS, $request)->assertConflict();
        $this->deleteJson(self::LINKS."/$id")->assertOk()->assertJsonPath('data.status', 'revoked');
        $this->deleteJson(self::LINKS."/$id")->assertConflict();
        $this->assertSame($this->owner->id, BookingLink::sole()->revoked_by);
        $this->assertSame('confirmed', $first->fresh()->status);
        $this->assertEquals($first->updated_at, $first->fresh()->updated_at);
        Sanctum::actingAs($this->player);
        $this->getJson(self::HISTORY)->assertOk()->assertJsonCount(0, 'data');
        $this->getJson(self::HISTORY."/{$first->id}/receipt")->assertNotFound();
    }

    public function test_invalid_or_mixed_selections_cannot_create_partial_grants_or_disclose_other_clubs(): void
    {
        $local = $this->manual(13);
        $wrong = $this->manual(14, '01000008602');
        $other = Tenant::factory()->create(['status' => 'active', 'phone' => '01000008603']);
        $otherPitch = Pitch::factory()->for($other)->create();
        $foreign = $this->manual(15, self::PHONE, $otherPitch);
        $online = $this->manual(16);
        $online->update(['booking_type' => 'online', 'user_id' => $this->player->id]);
        $input = ['customer_phone' => self::PHONE];
        foreach ([$wrong->id, $foreign->id, $online->id, 999999] as $invalid) {
            $this->postJson(self::LINKS, $input + ['booking_ids' => [$local->id, $invalid]])->assertNotFound();
        }
        $this->postJson(self::LINKS, $input + ['booking_ids' => [$local->id, $local->id]])->assertUnprocessable();
        $this->postJson(self::LINKS, $input + ['booking_ids' => [$local->id], 'player_id' => $this->player->id])->assertUnprocessable();
        $this->assertDatabaseCount('booking_links', 0);
        $this->assertNull($local->fresh()->booking_link_id);
        $invite = $this->issue($local);
        $elsewhere = User::factory()->for($other)->create()->assignRole('tenant_owner');
        $other->update(['owner_id' => $elsewhere->id]);
        Sanctum::actingAs($elsewhere);
        $this->getJson(self::LINKS.'/'.$invite['id'])->assertNotFound();
        $this->deleteJson(self::LINKS.'/'.$invite['id'])->assertNotFound();
        $this->postJson(self::ACCEPT, ['token' => $invite['token']])->assertForbidden();
    }

    public function test_the_secret_and_matching_active_account_are_both_required_and_rechecked_at_acceptance(): void
    {
        $booking = $this->manual(13);
        $invite = $this->issue($booking);
        $body = ['token' => $invite['token']];
        Sanctum::actingAs(User::factory()->create(['phone' => '01000008609'])->assignRole('player'));
        $this->postJson(self::ACCEPT, $body)->assertNotFound()->assertDontSee(self::PHONE);
        $this->postJson(self::ACCEPT, $body + ['phone' => self::PHONE])->assertUnprocessable();
        Sanctum::actingAs($this->player);
        $this->postJson(self::ACCEPT.'?token='.$body['token'])->assertUnprocessable();
        $this->postJson(self::ACCEPT, ['token' => str_repeat('x', 48)])->assertNotFound();
        $this->player->update(['status' => 'banned']);
        $this->postJson(self::ACCEPT, $body)->assertForbidden();
        $this->player->update(['status' => 'active']);
        $booking->update(['customer_phone' => '01000008604']);
        $this->postJson(self::ACCEPT, $body)->assertNotFound();
        $this->assertNull(BookingLink::sole()->accepted_at);
        $this->getJson(self::HISTORY)->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_expired_or_withdrawn_secret_cannot_be_used_after_reissue(): void
    {
        $booking = $this->manual(13);
        $first = $this->issue($booking);
        $this->travel(24)->hours();
        Sanctum::actingAs($this->player);
        $this->postJson(self::ACCEPT, ['token' => $first['token']])->assertNotFound();
        Sanctum::actingAs($this->owner);
        $this->getJson(self::LINKS.'/'.$first['id'])->assertOk()->assertJsonPath('data.status', 'expired');
        $second = $this->issue($booking);
        $this->deleteJson(self::LINKS.'/'.$second['id'])->assertOk();
        $final = $this->issue($booking);
        Sanctum::actingAs($this->player);
        foreach ([$first, $second] as $old) {
            $this->postJson(self::ACCEPT, ['token' => $old['token']])->assertNotFound();
        }
        $this->postJson(self::ACCEPT, ['token' => $final['token']])->assertOk();
        $this->assertSame($final['id'], $booking->fresh()->booking_link_id);
    }

    public function test_staff_needs_explicit_permission_and_personal_shift_and_cannot_leave_live_invites_after_revocation(): void
    {
        $booking = $this->manual(13);
        $staff = User::factory()->for($this->club)->create()->assignRole('tenant_staff')
            ->givePermissionTo(['shifts.self', 'customers.view', 'bookings.manual_create']);
        $request = ['booking_ids' => [$booking->id], 'customer_phone' => self::PHONE];
        Sanctum::actingAs($staff);
        $this->postJson(self::LINKS, $request)->assertForbidden();
        $staff->givePermissionTo(BookingLink::PERMISSION);
        $this->postJson(self::LINKS, $request)->assertConflict()->assertJsonPath('code', 'shift_required');
        $shift = $this->postJson('/api/v1/partner/shifts')->assertCreated()->json('data.id');
        $invite = $this->issue($booking);
        $this->assertSame($shift, PartnerActivity::where('action', 'booking_link.store')->sole()->shift_id);
        $staff->revokePermissionTo(BookingLink::PERMISSION);
        $this->getJson(self::LINKS.'/'.$invite['id'])->assertForbidden();
        $this->deleteJson(self::LINKS.'/'.$invite['id'])->assertForbidden();
        $this->getJson('/api/v1/partner/customers/history?phone='.self::PHONE)->assertOk()
            ->assertJsonMissingPath('data.0.player_link');
        Sanctum::actingAs($this->player);
        $this->postJson(self::ACCEPT, ['token' => $invite['token']])->assertNotFound();
        Sanctum::actingAs($this->owner);
        $this->deleteJson(self::LINKS.'/'.$invite['id'])->assertOk();
        $this->assertSame($this->owner->id, PartnerActivity::where('action', 'booking_link.destroy')->sole()->actor_id);
    }

    private function issue(Booking $booking): array
    {
        return $this->postJson(self::LINKS, ['booking_ids' => [$booking->id], 'customer_phone' => self::PHONE])
            ->assertCreated()->json('data');
    }

    private function manual(int $hour, string $phone = self::PHONE, ?Pitch $pitch = null): Booking
    {
        $pitch ??= $this->pitch;
        $slot = PitchSlot::factory()->for($pitch)->booked()->create([
            'date' => '2030-01-10', 'start_time' => "$hour:00:00", 'end_time' => ($hour + 1).':00:00',
        ]);

        return Booking::factory()->create([
            'tenant_id' => $pitch->tenant_id, 'pitch_id' => $pitch->id, 'pitch_slot_id' => $slot->id,
            'user_id' => null, 'booking_type' => 'manual', 'customer_phone' => $phone,
            'customer_name' => 'عميل النادي', 'currency' => 'EGP', 'commission_amount' => 0,
        ]);
    }
}
