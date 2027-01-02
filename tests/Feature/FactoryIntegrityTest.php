<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchPricingRule;
use App\Models\PitchSlot;
use App\Models\RecurringSchedule;
use App\Models\SubscriptionPayment;
use App\Models\Tenant;
use App\Models\User;
use App\Services\PitchSlotService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

final class FactoryIntegrityTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_payment_creates_one_consistent_graph_with_the_right_currency_and_prices(): void
    {
        $club = Tenant::factory()->create(['country_code' => 'KW']);
        $this->assertSame('KWD', $club->currency);
        $this->assertSame('Asia/Kuwait', $club->timezone);
        $payment = Payment::factory()->for($club)->create()->refresh();
        $booking = $payment->booking;
        $this->assertDatabaseCount('tenants', 1);
        $this->assertDatabaseCount('pitches', 1);
        $this->assertDatabaseCount('pitch_slots', 1);
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('booking_slots', 1);
        $this->assertSame($club->id, $booking->tenant_id);
        $this->assertSame($club->id, $booking->pitch->tenant_id);
        $this->assertSame($booking->pitch_id, $booking->slot->pitch_id);
        $this->assertTrue($booking->user->hasRole('player'));
        $this->assertSame($booking->user->phone, $booking->customer_phone_key);
        $this->assertSame('booked', $booking->slot->status);
        $this->assertSame($booking->slot->online_price, $booking->total_price);
        $this->assertSame($booking->paid_amount, $payment->amount);
        $this->assertSame('KWD', $payment->currency);
        $this->assertSame('KWD', $booking->currency);
        $this->assertEquals(0, $booking->remaining_amount);
        $this->assertNotNull($booking->settles_at);
        $this->assertLessThanOrEqual(30, strlen($booking->booking_code));
    }

    public function test_batch_slots_respect_overnight_grid_pricing_and_soft_deletes_then_generator_fills_the_gaps(): void
    {
        $this->travelTo(Carbon::parse('2030-01-03 06:00', 'UTC'));
        $pitch = Pitch::factory()->padel()->create(['opening_time' => '18:00:00', 'closing_time' => '06:00:00']);
        $rule = PitchPricingRule::factory()->for($pitch)->create(['manual_price_per_hour' => 320, 'online_price_per_hour' => 305]);
        $this->assertSame($pitch->tenant_id, $rule->tenant->id);
        $first = PitchSlot::factory()->for($pitch)->create();
        $this->assertSame('18:00:00', $first->start_time);
        $this->assertSame('19:30:00', $first->end_time);
        $this->assertEquals(320, $first->manual_price);
        $this->assertEquals(305, $first->online_price);
        $first->delete();
        $rows = PitchSlot::factory()->for($pitch)->count(20)->create();
        $this->assertSame(20, $rows->unique(fn ($row) => $row->date->toDateString().$row->start_time)->count());
        $this->assertSame('19:30:00', $rows->first()->start_time);
        $this->assertSame('2030-01-04', $rows[3]->startsAt($pitch)->toDateString());
        $this->assertSame('2030-01-03', $rows[3]->date->toDateString());
        $this->assertSame(460, app(PitchSlotService::class)->syncBookingWindow($pitch));
        $this->assertDatabaseCount('pitch_slots', 480);
        $this->assertSame(0, app(PitchSlotService::class)->syncBookingWindow($pitch));
    }

    public function test_manual_and_pending_bookings_stay_with_the_given_pitch_and_do_not_invent_money(): void
    {
        $pitch = Pitch::factory()->create();
        $manual = Booking::factory()->for($pitch)->manual()->create();
        $this->assertSame($pitch->tenant_id, $manual->tenant_id);
        $this->assertSame($pitch->id, $manual->slot->pitch_id);
        $this->assertNull($manual->user_id);
        $this->assertEquals(0, $manual->paid_amount);
        $this->assertEquals(0, $manual->commission_amount);
        $this->assertSame($manual->slot->manual_price, $manual->remaining_amount);
        $pending = Booking::factory()->for($pitch)->create(['status' => 'pending_payment']);
        $this->assertTrue($pending->slot->isLocked());
        $this->assertSame($pending->user_id, $pending->slot->locked_by_user_id);
        $this->assertEquals(0, $pending->paid_amount);
        $this->assertSame($pending->remaining_amount, $pending->total_price);
        $this->assertDatabaseCount('tenants', 1);
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('pitches', 1);
        $this->assertDatabaseCount('pitch_slots', 2);
    }

    public function test_recurring_periods_and_invoices_respect_the_selected_venue(): void
    {
        $club = Tenant::factory()->create(['subscription_billing_period' => 'custom', 'subscription_period_days' => 45]);
        $pitch = Pitch::factory()->for($club)->padel()->create();
        $weekly = RecurringSchedule::factory()->for($pitch)->create();
        $this->assertSame($club->id, $weekly->tenant_id);
        $this->assertSame('manual', $weekly->booking_type);
        $this->assertSame($pitch->nominalSlotGrid($weekly->day_of_week)[$weekly->start_time], $weekly->end_time);
        $this->assertSame($weekly->customer_phone, $weekly->customer_phone_key);
        $this->assertEquals($pitch->manual_night_price, $weekly->agreed_price);
        $batch = RecurringSchedule::factory()->for($pitch)->count(3)->create();
        $this->assertCount(4, $batch->push($weekly)->pluck('start_time')->unique());
        $invoice = SubscriptionPayment::factory()->for($club)->create()->refresh();
        $this->assertSame($club->currency, $invoice->currency);
        $this->assertEquals(45, $invoice->billing_period_start->diffInDays($invoice->billing_period_end));
        $this->assertSame($club->subscription_expires_at->copy()->setTimezone($club->timezone)->toDateString(),
            $invoice->billing_period_end->toDateString());
        $this->assertEquals($club->subscription_price, $invoice->amount);
        $this->assertDatabaseCount('tenants', 1);
        $this->assertDatabaseCount('pitches', 1);
    }

    public function test_account_states_and_batches_have_unique_well_formed_contacts(): void
    {
        $users = User::factory()->count(30)->create();
        $this->assertSame(30, $users->pluck('phone')->unique()->count());
        $this->assertSame(30, $users->pluck('email')->unique()->count());
        foreach ($users as $user) {
            $this->assertMatchesRegularExpression('/^01[0125][0-9]{8}$/D', $user->phone);
            $this->assertStringEndsWith('@gmail.com', $user->email);
        }
        $this->assertFalse(User::factory()->unverified()->create()->hasVerifiedEmail());
        $club = Tenant::factory()->pending()->create();
        $this->assertFalse($club->isOperational());
        $this->assertNull($club->subscription_expires_at);
        $this->assertLessThanOrEqual(20, strlen($club->phone));
    }
}
