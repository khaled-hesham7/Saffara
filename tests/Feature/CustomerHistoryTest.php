<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class CustomerHistoryTest extends TestCase
{
    use RefreshDatabase;

    private const PARTNER = '/api/v1/partner';
    private const CUSTOMERS = self::PARTNER.'/customers';
    private const PHONE = '01000008411';
    private const HISTORY = self::CUSTOMERS.'/history?phone='.self::PHONE;
    private Tenant $venue;
    private User $owner;
    private Pitch $pitch;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(11, 0));
        $this->venue = Tenant::factory()->create([
            'phone' => '01000008410', 'country_code' => 'EG', 'status' => 'active',
            'currency' => 'EGP', 'timezone' => 'Africa/Cairo', 'online_payment_mode' => 'fixed', 'online_payment_value' => 50,
        ]);
        $this->owner = User::factory()->for($this->venue)->create()->assignRole('tenant_owner');
        $this->venue->update(['owner_id' => $this->owner->id]);
        $this->pitch = Pitch::factory()->for($this->venue)->create([
            'status' => 'active', 'opening_time' => '18:00:00', 'closing_time' => '02:00:00', 'slot_duration_minutes' => 60,
        ]);
        Sanctum::actingAs($this->owner);
    }

    public function test_one_contact_per_club_counts_sessions_and_does_not_double_count_retained_cancellations(): void
    {
        $one = $this->slot(18);
        $two = $this->slot(19);
        $this->book($one, 200, self::PHONE, [$one->id, $two->id]);
        $cancel = $this->slot(20);
        $this->book($cancel, 60, '+20 100 000 8411');
        $this->postJson(self::PARTNER."/slots/{$cancel->id}/cancel-booking", ['refund_deposit' => true])->assertOk();
        $this->book($cancel, 20, '٠١٠٠٠٠٠٨٤١١');
        $this->postJson(self::PARTNER."/slots/{$cancel->id}/cancel-booking", ['refund_deposit' => false])->assertOk();
        $this->book($this->slot(0), 30, '010-0000-8411');
        $this->getJson(self::CUSTOMERS.'?phone=8411')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.customer_phone', self::PHONE)->assertJsonPath('data.0.booking_count', 4)
            ->assertJsonPath('data.0.attended_count', 1)->assertJsonPath('data.0.no_show_count', 1)
            ->assertJsonPath('data.0.cancelled_count', 1)->assertJsonPath('data.0.retained_cancellation_count', 1)
            ->assertJsonPath('data.0.attendance_pending_count', 1)->assertJsonPath('data.0.no_show_percentage', 50)
            ->assertJsonPath('data.0.paid_amount', '310.00')->assertJsonPath('data.0.refunded_amount', '60.00')
            ->assertJsonPath('data.0.net_paid_amount', '250.00')->assertJsonPath('data.0.last_booking_at', null)
            ->assertJsonPath('data.0.next_booking_at', '2030-01-06T18:00:00+02:00');
        $this->getJson(self::HISTORY.'&per_page=2')->assertOk()->assertJsonCount(2, 'data')
            ->assertJsonPath('meta.total', 4)->assertJsonPath('customer.booking_count', 4)
            ->assertJsonPath('data.0.slot.start_time', '00:00')->assertJsonPath('data.0.payments.0.payment_type', 'deposit')
            ->assertJsonMissingPath('data.0.notes')->assertJsonMissingPath('data.0.payments.0.payload');
        $this->getJson(self::HISTORY.'&per_page=2&page=2')->assertOk()->assertJsonPath('data.1.period_count', 2)
            ->assertJsonCount(2, 'data.0.payments')->assertJsonPath('data.0.payments.1.refund_kind', 'cancellation');
        $this->travelTo(now('UTC')->setDate(2030, 1, 7)->setTime(0, 0));
        $this->getJson(self::HISTORY)->assertOk()->assertJsonPath('customer.no_show_percentage', 66.67)
            ->assertJsonPath('customer.last_booking_at', '2030-01-07T00:00:00+02:00')
            ->assertJsonPath('customer.next_booking_at', null);
    }

    public function test_online_history_joins_the_manual_phone_but_does_not_follow_a_later_player_edit(): void
    {
        $this->book($this->slot(19), 100);
        $slot = $this->slot(20);
        $player = User::factory()->create(['phone' => '+201000008411'])->assignRole(Role::findOrCreate('player', 'web'));
        Sanctum::actingAs($player);
        $id = $this->postJson("/api/v1/player/slots/{$slot->id}/checkout")->assertCreated()->json('data.id');
        $this->postJson("/api/v1/player/bookings/$id/payment", [
            'payment_method' => 'instapay', 'transaction_id' => 'CUSTOMER8411',
        ])->assertCreated();
        Sanctum::actingAs($this->owner);
        $this->getJson(self::HISTORY)->assertOk()->assertJsonPath('customer.booking_count', 1);
        $payment = Payment::where('booking_id', $id)->sole();
        Sanctum::actingAs(User::factory()->create()->assignRole(Role::findOrCreate('super_admin', 'web')));
        $this->postJson("/api/v1/admin/booking-payments/{$payment->id}/confirm", ['transaction_id' => 'CUSTOMER8411'])->assertOk();
        $player->update(['phone' => '01000000999', 'name' => 'Private new name']);
        Sanctum::actingAs($this->owner);
        $this->getJson(self::CUSTOMERS.'/history?phone=%2B201000008411')->assertOk()
            ->assertJsonCount(2, 'data')->assertJsonPath('customer.paid_amount', '150.00')
            ->assertJsonPath('data.0.booking_type', 'online')->assertJsonPath('data.1.booking_type', 'manual')
            ->assertDontSee('Private new name')->assertDontSee('01000000999')->assertDontSee('CUSTOMER8411')
            ->assertDontSee($player->email);
        $this->postJson(self::PARTNER."/slots/{$slot->id}/cancel-booking", ['refund_deposit' => true])->assertOk();
        $this->getJson(self::HISTORY)->assertOk()->assertJsonPath('customer.pending_refund_amount', '50.00')
            ->assertJsonPath('customer.refunded_amount', '0.00')->assertJsonPath('customer.cancelled_count', 1);
    }

    public function test_weekly_occurrences_count_once_and_past_weeks_keep_the_original_contact_after_an_edit(): void
    {
        $this->slot(18);
        $this->slot(18, '2030-01-13');
        $url = self::PARTNER.'/recurring-schedules';
        $id = $this->postJson($url, [
            'pitch_id' => $this->pitch->id, 'day_of_week' => 0, 'start_time' => '18:00',
            'customer_name' => 'Weekly', 'customer_phone' => self::PHONE,
        ])->assertCreated()->json('data.id');
        $this->getJson(self::HISTORY)->assertOk()->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.unbilled_recurring', true)->assertJsonPath('customer.has_active_recurring', true)
            ->assertJsonPath('customer.no_show_percentage', null)->assertJsonPath('customer.booking_count', 2);
        $this->assertDatabaseCount('bookings', 0);
        $this->travelTo(now('UTC')->setDate(2030, 1, 7)->setTime(0, 0));
        $this->patchJson("$url/$id", ['customer_phone' => '01000008412', 'customer_name' => 'New contact'])->assertOk();
        $this->getJson(self::HISTORY)->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('customer.no_show_percentage', 100)->assertJsonPath('customer.has_active_recurring', false)
            ->assertJsonPath('data.0.attendance_status', 'no_show')->assertJsonPath('customer.customer_name', 'Weekly');
        $this->getJson(self::CUSTOMERS.'/history?phone=01000008412')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('customer.has_active_recurring', true)->assertJsonPath('customer.no_show_percentage', null);
        $this->postJson("$url/$id/payments", [
            'idempotency_key' => 'customer-after', 'items' => [['date' => '2030-01-06', 'amount' => 100]],
        ])->assertCreated();
        $this->getJson(self::HISTORY)->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('customer.booking_count', 1)->assertJsonPath('customer.no_show_percentage', 0)
            ->assertJsonPath('data.0.unbilled_recurring', false)->assertJsonPath('customer.paid_amount', '100.00');
    }

    public function test_live_permission_and_venue_scope_apply_to_the_list_and_every_payment(): void
    {
        $this->book($this->slot(18), 40);
        $this->book($this->slot(19), 0, '01000008419');
        $other = Tenant::factory()->create(['phone' => '01000008415', 'status' => 'active']);
        $this->pitch = Pitch::factory()->for($other)->create([
            'status' => 'active', 'opening_time' => '18:00:00', 'closing_time' => '02:00:00',
        ]);
        Sanctum::actingAs(User::factory()->for($other)->create()->assignRole('tenant_owner'));
        $this->book($this->slot(18), 100);
        $this->book($this->slot(19), 100, '01000008418');
        $staff = User::factory()->for($this->venue)->create()->assignRole('tenant_staff')->givePermissionTo('bookings.view');
        Sanctum::actingAs($staff);
        $this->getJson(self::CUSTOMERS)->assertForbidden();
        $this->getJson(self::HISTORY)->assertForbidden();
        $staff->syncPermissions(['customers.view']);
        $this->getJson(self::CUSTOMERS.'?per_page=1&name=Local')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('total', 2)->assertJsonPath('data.0.paid_amount', '40.00');
        $this->getJson(self::HISTORY.'&tenant_id='.$other->id)->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('customer.net_paid_amount', '40.00')->assertJsonCount(1, 'data.0.payments');
        $this->getJson(self::CUSTOMERS.'/history?phone=01000008418')->assertNotFound();
        $this->getJson(self::CUSTOMERS.'/history?phone=8411')->assertNotFound();
        $this->getJson(self::CUSTOMERS.'/history')->assertUnprocessable();
        $this->getJson(self::CUSTOMERS.'?phone=abc')->assertUnprocessable();
        $staff->revokePermissionTo('customers.view');
        $this->getJson(self::HISTORY)->assertForbidden();
    }

    public function test_price_adjustments_new_cash_and_cancellation_are_counted_from_actual_payments_only(): void
    {
        $this->venue->update(['country_code' => 'KW', 'currency' => 'KWD', 'timezone' => 'Asia/Kuwait']);
        Sanctum::actingAs($this->owner->fresh());
        $this->book($this->slot(18), 100);
        $booking = Booking::sole();
        $cheaper = $this->slot(19);
        $cheaper->update(['manual_price' => '70.125']);
        $this->postJson(self::PARTNER."/bookings/{$booking->id}/move", [
            'slot_ids' => [$cheaper->id], 'refund_excess' => '29.875',
        ])->assertOk();
        $this->getJson(self::HISTORY)->assertOk()->assertJsonCount(1, 'data')->assertJsonCount(2, 'data.0.payments')
            ->assertJsonPath('data.0.payments.1.refund_kind', 'price_difference')
            ->assertJsonPath('customer.net_paid_amount', '70.125')->assertJsonPath('customer.refunded_amount', '29.875');
        $this->postJson(self::PARTNER."/slots/{$cheaper->id}/cancel-booking", ['refund_deposit' => true])->assertOk();
        $this->getJson(self::HISTORY)->assertOk()->assertJsonPath('customer.paid_amount', '100.000')
            ->assertJsonPath('customer.refunded_amount', '100.000')->assertJsonPath('customer.net_paid_amount', '0.000')
            ->assertJsonPath('customer.no_show_percentage', null)->assertJsonPath('customer.cancelled_count', 1);
    }

    private function slot(int $hour, string $date = '2030-01-06'): PitchSlot
    {
        return PitchSlot::factory()->for($this->pitch)->create([
            'date' => $date, 'start_time' => sprintf('%02d:00:00', $hour),
            'end_time' => sprintf('%02d:00:00', ($hour + 1) % 24), 'manual_price' => 100, 'online_price' => 100,
        ]);
    }

    private function book(PitchSlot $slot, int $paid, string $phone = self::PHONE, array $ids = []): void
    {
        $this->postJson(self::PARTNER."/slots/{$slot->id}/manual-book", [
            'customer_name' => 'Local', 'customer_phone' => $phone, 'notes' => 'Hidden',
            'deposit_amount' => $paid, 'slot_ids' => $ids ?: [$slot->id],
        ])->assertCreated();
    }
}
