<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use App\Services\BookingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

class ReceiptTest extends TestCase
{
    use RefreshDatabase;

    private Tenant $venue;
    private Pitch $pitch;
    private User $owner;
    private PitchSlot $first;
    private PitchSlot $second;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(20, 30));
        $this->venue = Tenant::factory()->create([
            'name' => 'نادي النجوم', 'status' => 'active', 'phone' => '01000000001',
            'currency' => 'KWD', 'country_code' => 'KW', 'timezone' => 'Asia/Kuwait',
            'online_payment_mode' => 'fixed', 'online_payment_value' => 5,
        ]);
        $this->pitch = Pitch::factory()->for($this->venue)->create([
            'name' => 'ملعب النخيل', 'status' => 'active', 'opening_time' => '23:00:00',
            'closing_time' => '01:00:00', 'slot_duration_minutes' => 60,
        ]);
        $this->owner = User::factory()->for($this->venue)->create()->assignRole('tenant_owner');
        $this->first = PitchSlot::factory()->for($this->pitch)->create([
            'date' => '2030-01-06', 'start_time' => '23:00:00', 'end_time' => '00:00:00',
            'manual_price' => '12.345', 'online_price' => 20,
        ]);
        $this->second = PitchSlot::factory()->for($this->pitch)->create([
            'date' => '2030-01-06', 'start_time' => '00:00:00', 'end_time' => '01:00:00', 'manual_price' => '7.655',
        ]);
        Sanctum::actingAs($this->owner);
    }

    public function test_overnight_booking_has_one_statement_and_reprinting_preserves_labels_and_slot_prices(): void
    {
        $booking = $this->manual();
        $url = "/api/v1/partner/bookings/{$booking->id}/receipt";
        $this->getJson($url.'?format=html')->assertUnprocessable();
        $data = $this->getJson($url)->assertOk()->assertJsonPath('data.receipt_type', 'booking')
            ->assertJsonPath('data.receipt_number', $booking->booking_code)
            ->assertJsonPath('data.issued_at', '2030-01-04T23:30:00+03:00')
            ->assertJsonPath('data.venue_name', 'نادي النجوم')->assertJsonPath('data.pitch_name', 'ملعب النخيل')
            ->assertJsonPath('data.customer_name', 'مريم')->assertJsonPath('data.currency', 'KWD')
            ->assertJsonPath('data.total_price', '20.000')->assertJsonPath('data.paid_amount', '0.000')
            ->assertJsonPath('data.remaining_amount', '20.000')->assertJsonCount(0, 'data.payments')
            ->assertJsonPath('data.period_count', 2)->assertJsonPath('data.duration_minutes', 120)
            ->assertJsonPath('data.slots.0.start_date', '2030-01-06')->assertJsonPath('data.slots.0.end_date', '2030-01-07')
            ->assertJsonPath('data.slots.1.start_date', '2030-01-07')->assertJsonPath('data.slots.1.price', '7.655')
            ->assertJsonMissingPath('data.notes')->assertJsonMissingPath('data.customer_phone')->json('data');
        $this->venue->update(['name' => 'Changed', 'timezone' => 'Europe/London']);
        $this->pitch->update(['name' => 'Other pitch']);
        $this->first->update(['manual_price' => 99, 'end_time' => '23:30:00']);
        $this->second->delete();
        $this->pitch->delete();
        $this->getJson($url.'?format=json')->assertOk()->assertJsonPath('data', $data);
        $this->assertDatabaseCount('payments', 0);
    }

    public function test_partial_collection_receipts_keep_their_own_balance_when_later_payments_or_refunds_are_posted(): void
    {
        $booking = $this->manual(5);
        $url = "/api/v1/partner/bookings/{$booking->id}";
        $deposit = Payment::sole();
        $data = ['idempotency_key' => 'top-up', 'amount' => '2.345', 'notes' => 'internal'];
        $payment = $this->postJson($url.'/payments', $data)->assertCreated()->json('data.0.id');
        $this->postJson($url.'/payments', $data)->assertOk()->assertJsonPath('data.0.id', $payment);
        $this->postJson($url.'/payments', ['idempotency_key' => 'final', 'amount' => '12.655'])->assertCreated();
        $this->getJson("/api/v1/partner/payments/{$deposit->id}/receipt")->assertOk()
            ->assertJsonPath('data.remaining_amount', '15.000')->assertJsonPath('data.payment.payment_type', 'deposit');
        $receipt = "/api/v1/partner/payments/$payment/receipt";
        $this->getJson($receipt)->assertOk()->assertJsonPath('data.receipt_type', 'collection')
            ->assertJsonPath('data.payment.amount', '2.345')->assertJsonPath('data.paid_amount', '7.345')
            ->assertJsonPath('data.remaining_amount', '12.655')->assertJsonMissingPath('data.payment.payload')
            ->assertJsonMissingPath('data.payment.notes')->assertJsonMissingPath('data.payments');
        $this->getJson($url.'/receipt')->assertOk()->assertJsonCount(3, 'data.payments')
            ->assertJsonPath('data.remaining_amount', '0.000')->assertJsonPath('data.net_paid_amount', '20.000');
        app(BookingService::class)->cancelBooking($booking, 'Private cancellation reason', $this->owner, true);
        $refund = Payment::where('payment_type', 'refund')->sole();
        $this->getJson("/api/v1/partner/payments/{$refund->id}/receipt")->assertOk()
            ->assertJsonPath('data.receipt_type', 'refund')->assertJsonPath('data.payment.amount', '20.000')
            ->assertJsonPath('data.refunded_amount', '20.000')->assertJsonPath('data.net_paid_amount', '0.000');
        $this->getJson($receipt)->assertOk()->assertJsonPath('data.remaining_amount', '12.655')
            ->assertJsonPath('data.booking_status', 'cancelled');
        $this->getJson($url.'/receipt')->assertOk()->assertJsonPath('data.booking_status', 'cancelled')
            ->assertJsonPath('data.refunded_amount', '20.000')->assertJsonMissingPath('data.cancellation_reason');
        $this->assertDatabaseCount('payments', 4);
    }

    public function test_player_may_print_only_their_own_verified_online_receipts(): void
    {
        $role = Role::findOrCreate('player', 'web');
        $player = User::factory()->create(['name' => 'آدم'])->assignRole($role);
        $proof = ['payment_method' => 'instapay', 'transaction_id' => 'PROOF100'];
        Sanctum::actingAs($player);
        $id = $this->postJson("/api/v1/player/slots/{$this->first->id}/checkout")->assertCreated()->json('data.id');
        $url = "/api/v1/player/bookings/$id";
        $this->postJson($url.'/payment', $proof)->assertCreated();
        $payment = Payment::sole();
        $paymentUrl = "/api/v1/player/payments/{$payment->id}/receipt";
        $this->getJson($url.'/receipt')->assertConflict();
        $this->getJson($paymentUrl.'?format=pdf')->assertConflict();
        Sanctum::actingAs(User::factory()->create()->assignRole(Role::findOrCreate('super_admin', 'web')));
        $this->postJson("/api/v1/admin/booking-payments/{$payment->id}/confirm", $proof)->assertOk();
        $player->update(['name' => 'Changed']);
        Sanctum::actingAs($player);
        $this->getJson($url)->assertOk()->assertJsonPath('data.payments.0.id', $payment->id);
        $this->getJson($url.'/receipt')->assertOk()->assertJsonPath('data.customer_name', 'آدم')
            ->assertJsonPath('data.payments.0.id', $payment->id)->assertJsonMissingPath('data.commission_amount');
        $this->getJson($paymentUrl)->assertOk()->assertJsonPath('data.payment.payment_method', 'instapay')
            ->assertJsonPath('data.payment.amount', '5.000')->assertJsonMissingPath('data.payment.transaction_id')
            ->assertJsonMissingPath('data.payment.payload');
        $this->postJson($url.'/cancel')->assertOk();
        // A normal confirmation and cancellation in the same second still printed the original balance.
        $this->getJson($paymentUrl)->assertOk()->assertJsonPath('data.remaining_amount', '15.000');
        $refund = Payment::where('payment_type', 'refund')->sole();
        $this->getJson("/api/v1/player/payments/{$refund->id}/receipt")->assertConflict();
        $this->getJson($url.'/receipt')->assertOk()->assertJsonCount(1, 'data.payments')
            ->assertJsonPath('data.refunded_amount', '0.000')->assertJsonPath('data.booking_status', 'cancelled');
        Sanctum::actingAs(User::factory()->create()->assignRole($role));
        $this->getJson($url.'/receipt')->assertNotFound();
        $this->getJson($paymentUrl.'?format=pdf')->assertNotFound();
        $player->update(['status' => 'inactive']);
        Sanctum::actingAs($player);
        $this->getJson($url.'/receipt')->assertForbidden();
    }

    public function test_late_transfer_cancelled_at_confirmation_has_no_outstanding_balance(): void
    {
        $player = User::factory()->create()->assignRole(Role::findOrCreate('player', 'web'));
        $proof = ['payment_method' => 'instapay', 'transaction_id' => 'LATE100'];
        Sanctum::actingAs($player);
        $id = $this->postJson("/api/v1/player/slots/{$this->first->id}/checkout")->assertCreated()->json('data.id');
        $this->postJson("/api/v1/player/bookings/$id/payment", $proof)->assertCreated();
        $payment = Payment::sole();
        $this->travel(31)->minutes();
        Sanctum::actingAs(User::factory()->create()->assignRole(Role::findOrCreate('super_admin', 'web')));
        $this->postJson("/api/v1/admin/booking-payments/{$payment->id}/confirm", $proof)->assertOk();
        $this->assertTrue($payment->refresh()->paid_at->equalTo($payment->booking->cancelled_at));
        Sanctum::actingAs($player);
        $this->getJson("/api/v1/player/payments/{$payment->id}/receipt")->assertOk()
            ->assertJsonPath('data.booking_status', 'cancelled')->assertJsonPath('data.remaining_amount', '0.000')
            ->assertJsonPath('data.paid_amount', '5.000')->assertJsonPath('data.refunded_amount', '0.000');
    }

    public function test_missing_legacy_cash_date_does_not_reduce_later_collections_or_create_a_negative_refund(): void
    {
        $booking = $this->manual(5);
        $booking->forceFill(['created_at' => null, 'receipt_details' => null])->save();
        $booking->payments()->delete();
        $id = $this->postJson("/api/v1/partner/bookings/{$booking->id}/payments", [
            'idempotency_key' => 'top-up-legacy', 'amount' => '2.345',
        ])->assertCreated()->json('data.0.id');
        $this->assertSame(1, $booking->payments()->whereNull('paid_at')->count());
        app(BookingService::class)->cancelBooking($booking, 'Cancelled', $this->owner, true);
        $this->getJson("/api/v1/partner/payments/$id/receipt")->assertOk()
            ->assertJsonPath('data.payment.amount', '2.345')->assertJsonPath('data.paid_amount', '7.345')
            ->assertJsonPath('data.remaining_amount', '12.655');
        $refund = Payment::where('payment_type', 'refund')->sole();
        $this->getJson("/api/v1/partner/payments/{$refund->id}/receipt")->assertOk()
            ->assertJsonPath('data.paid_amount', '7.345')->assertJsonPath('data.refunded_amount', '7.345')
            ->assertJsonPath('data.net_paid_amount', '0.000')->assertJsonPath('data.remaining_amount', '0.000');
    }

    public function test_manual_collector_receives_only_the_initial_payment_id_even_without_booking_view(): void
    {
        $staff = User::factory()->for($this->venue)->create()->assignRole('tenant_staff');
        $staff->givePermissionTo(['bookings.manual_create', 'bookings.collect', 'shifts.self']);
        Sanctum::actingAs($staff);
        $this->postJson('/api/v1/partner/shifts')->assertCreated();
        $client = ['customer_name' => 'مريم', 'customer_phone' => '01000000002'];
        $response = $this->postJson("/api/v1/partner/slots/{$this->first->id}/manual-book", $client + ['deposit_amount' => 5])
            ->assertCreated()->assertJsonMissingPath('data.payment')->assertJsonMissingPath('data.booking.payments');
        $id = $response->json('data.payment_id');
        $this->assertSame(Payment::sole()->id, $id);
        $this->getJson("/api/v1/partner/payments/$id/receipt")->assertOk()->assertJsonPath('data.payment.amount', '5.000');
        $this->getJson('/api/v1/partner/bookings/'.$response->json('data.booking.id').'/receipt')->assertForbidden();
        $this->postJson("/api/v1/partner/slots/{$this->second->id}/manual-book", $client)
            ->assertCreated()->assertJsonPath('data.payment_id', null);
    }

    public function test_partner_permissions_and_tenant_boundaries_apply_to_json_and_pdf(): void
    {
        $booking = $this->manual(5);
        $payment = Payment::sole();
        $url = "/api/v1/partner/bookings/{$booking->id}";
        $receipt = "/api/v1/partner/payments/{$payment->id}/receipt";
        $staff = User::factory()->for($this->venue)->create()->assignRole('tenant_staff');
        Sanctum::actingAs($staff);
        $this->getJson($url.'/receipt')->assertForbidden();
        $this->getJson($receipt)->assertForbidden();
        $staff->givePermissionTo(['bookings.collect', 'shifts.self']);
        $this->getJson($receipt.'?format=pdf')->assertNotFound();
        $this->getJson($url.'/receipt')->assertForbidden();
        $this->postJson('/api/v1/partner/shifts')->assertCreated();
        $id = $this->postJson($url.'/payments', ['idempotency_key' => 'staff', 'amount' => 1])
            ->assertCreated()->json('data.0.id');
        $this->getJson("/api/v1/partner/payments/$id/receipt")->assertOk()->assertJsonMissingPath('data.payments');
        $staff->givePermissionTo('bookings.view');
        $this->getJson($receipt)->assertOk();
        $this->getJson($url.'/receipt')->assertOk();
        $staff->revokePermissionTo('bookings.view');
        $this->getJson($url.'/receipt')->assertForbidden();
        $other = Tenant::factory()->create(['status' => 'active', 'phone' => '01000000009']);
        Sanctum::actingAs(User::factory()->for($other)->create()->assignRole('tenant_owner'));
        $this->getJson($url.'/receipt?format=pdf')->assertNotFound();
        $this->getJson($receipt)->assertNotFound();
        $payment->update(['tenant_id' => $other->id]);
        $this->getJson($receipt)->assertNotFound();
        Sanctum::actingAs($this->owner);
        $this->getJson($receipt)->assertNotFound();
    }

    public function test_only_completed_dated_payments_in_the_booking_currency_can_have_receipts(): void
    {
        $booking = $this->manual(5);
        $payment = Payment::sole();
        foreach ([['paid_at' => null], ['paid_at' => now()->addDay()], ['status' => 'failed'], ['currency' => 'EGP']] as $change) {
            $payment->update($change + ['paid_at' => now(), 'status' => 'completed', 'currency' => 'KWD']);
            $this->getJson("/api/v1/partner/payments/{$payment->id}/receipt")->assertConflict();
            $this->getJson("/api/v1/partner/bookings/{$booking->id}/receipt")->assertOk()->assertJsonCount(0, 'data.payments');
        }
    }

    public function test_receipts_are_private_downloadable_pdfs(): void
    {
        $booking = $this->manual(20);
        $payment = Payment::sole();
        foreach (['bookings' => $booking->id, 'payments' => $payment->id] as $path => $id) {
            $response = $this->get("/api/v1/partner/$path/$id/receipt?format=pdf")->assertOk()
                ->assertDownload()->assertHeader('Content-Type', 'application/pdf');
            $this->assertTrue($response->headers->hasCacheControlDirective('no-store'));
            $this->assertStringStartsWith('%PDF-', $response->getContent());
        }
    }

    public function test_weekly_payment_uses_its_occurrence_and_legacy_receipt_does_not_guess_the_calendar_day(): void
    {
        $schedule = $this->postJson('/api/v1/partner/recurring-schedules', [
            'pitch_id' => $this->pitch->id, 'day_of_week' => 0, 'start_time' => '00:00',
            'customer_name' => 'أحمد', 'customer_phone' => '01000000005',
        ])->assertCreated()->json('data.id');
        $this->second->refresh()->forceFill(['day_opening_time' => '23:00:00', 'day_closing_time' => '01:00:00'])->save();
        $this->pitch->update(['opening_time' => '00:00:00']);
        $this->travel(4)->days(); // Collect the historical occurrence after the operating hours changed.
        $item = $this->postJson("/api/v1/partner/recurring-schedules/$schedule/payments", [
            'idempotency_key' => 'weekly', 'items' => [['date' => '2030-01-06', 'amount' => '2.500']],
        ])->assertCreated()->json('data.0');
        $this->getJson('/api/v1/partner/payments/'.$item['id'].'/receipt')->assertOk()
            ->assertJsonPath('data.booking_type', 'recurring')->assertJsonPath('data.customer_name', 'أحمد')
            ->assertJsonPath('data.play_date', '2030-01-07')->assertJsonPath('data.slots.0.date', '2030-01-06')
            ->assertJsonPath('data.remaining_amount', '5.155');
        $booking = Booking::findOrFail($item['booking_id']);
        $booking->update(['receipt_details' => null]);
        $this->getJson("/api/v1/partner/bookings/{$booking->id}/receipt")->assertOk()
            ->assertJsonPath('data.play_date', null)->assertJsonPath('data.slots.0.date', '2030-01-06')
            ->assertJsonPath('data.paid_amount', '2.500')->assertJsonMissingPath('data.slots.0.start_date');
    }

    private function manual(float $deposit = 0): Booking
    {
        return app(BookingService::class)->createManualBooking(
            $this->first, 'مريم', '01000000002', $deposit, $this->owner,
            notes: 'Private booking note', slotIds: [$this->second->id, $this->first->id]
        );
    }
}
