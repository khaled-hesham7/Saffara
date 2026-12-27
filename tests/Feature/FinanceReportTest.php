<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\RecurringSchedule;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class FinanceReportTest extends TestCase
{
    use RefreshDatabase;

    private const SUMMARY = '/api/v1/partner/finance/summary';
    private const TRANSACTIONS = '/api/v1/partner/finance/transactions';
    private Tenant $venue;
    private User $owner;
    private Pitch $pitch;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now('UTC')->setDate(2030, 5, 15)->setTime(11, 0));
        $this->venue = Tenant::factory()->create([
            'status' => 'active', 'currency' => 'KWD', 'timezone' => 'Asia/Kuwait',
            'country_code' => 'KW', 'phone' => '01000000001',
        ]);
        $this->owner = User::factory()->for($this->venue)->create()->assignRole('tenant_owner');
        $this->pitch = Pitch::factory()->for($this->venue)->create([
            'status' => 'active', 'opening_time' => '08:00:00', 'closing_time' => '02:00:00',
        ]);
        Sanctum::actingAs($this->owner);
    }

    public function test_income_follows_local_collections_not_match_dates_and_only_counts_posted_funds(): void
    {
        $match = $this->booking($this->pitch, '2030-05-16');
        $this->receipt($match, '1.234', ['paid_at' => '2030-05-14 20:59:59']);
        $this->receipt($match, '2.345', ['paid_at' => '2030-05-14 21:00:00']);
        $this->receipt($match, '0.120', ['payment_type' => 'refund']);
        $this->receipt($match, '4', ['payment_type' => 'refund', 'status' => 'pending']);
        $this->receipt($match, '4', ['status' => 'failed']);
        $this->receipt($match, '4', ['paid_at' => null]);
        $this->receipt($match, '4', ['paid_at' => '2030-05-15 11:00:01']);
        $this->receipt($match, '4', ['currency' => 'EGP']);
        $this->receipt($match, '4')->delete();
        $cost = [
            'tenant_id' => $this->venue->id, 'pitch_id' => $this->pitch->id, 'created_by_user_id' => $this->owner->id,
            'amount' => '0.125', 'currency' => 'KWD', 'category' => 'water', 'spent_at' => '2030-05-14 22:00:00',
        ];
        Expense::create($cost);
        Expense::create(['status' => 'voided', 'voided_at' => now()] + $cost);
        Expense::create(['currency' => 'EGP'] + $cost);

        $this->getJson(self::SUMMARY)->assertOk()
            ->assertJsonPath('data.date_from', '2030-05-15')->assertJsonPath('data.currency', 'KWD')
            ->assertJsonPath('data.bookings.booked_value', 0)
            ->assertJsonPath('data.cash_flow.cash_collected', 2.345)
            ->assertJsonPath('data.cash_flow.refunded_amount', 0.12)
            ->assertJsonPath('data.cash_flow.net_collected', 2.225)
            ->assertJsonPath('data.cash_flow.expenses', 0.125)
            ->assertJsonPath('data.cash_flow.operating_profit', 2.1)
            ->assertJsonPath('data.expenses_by_category.water', 0.125)
            ->assertJsonPath('data.staff.0.staff_id', $this->owner->id)
            ->assertJsonPath('data.staff.0.expected_cash', 2.225);
        $this->getJson(self::SUMMARY.'?period=yesterday')->assertOk()
            ->assertJsonPath('data.cash_flow.net_collected', 1.234);
        $this->getJson(self::SUMMARY.'?date_from=2030-05-16&date_to=2030-05-16')->assertOk()
            ->assertJsonPath('data.bookings.booked_value', 12.345)
            ->assertJsonPath('data.bookings.outstanding_amount', 8.766)
            ->assertJsonPath('data.cash_flow.net_collected', 0);

        $this->getJson(self::TRANSACTIONS.'?per_page=1&page=2')->assertOk()
            ->assertJsonPath('meta.total', 2)->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.operating_date', '2030-05-16')
            ->assertJsonPath('data.0.paid_at', '2030-05-15T00:00:00+03:00')
            ->assertJsonMissingPath('data.0.payload')->assertJsonMissingPath('data.0.notes');
    }

    public function test_commission_is_capped_once_per_online_match_at_the_real_end_including_overnight(): void
    {
        $attrs = ['booking_type' => 'online', 'commission_amount' => 2];
        $overnight = $this->booking($this->pitch, '2030-05-14', $attrs, '23:00:00', '00:00:00');
        $this->receipt($overnight, '2.25', ['payment_method' => 'paymob']);
        $this->receipt($overnight, '1', ['payment_method' => 'paymob', 'payment_type' => 'remaining']);
        $this->receipt($overnight, '1', ['payment_type' => 'remaining']);
        $cancel = $this->booking($this->pitch, '2030-05-15', $attrs + ['status' => 'cancelled']);
        $this->receipt($cancel, '3', ['payment_method' => 'paymob']);
        $this->receipt($cancel, '2.125', ['payment_method' => 'paymob', 'payment_type' => 'refund']);
        $upcoming = $this->booking($this->pitch, '2030-05-15', $attrs, '18:00:00', '19:00:00');
        $this->receipt($upcoming, '2', ['payment_method' => 'paymob']);

        $this->getJson(self::SUMMARY)->assertOk()
            ->assertJsonPath('data.cash_flow.online_collected', 8.25)
            ->assertJsonPath('data.cash_flow.cash_collected', 1)
            ->assertJsonPath('data.cash_flow.online_refunded', 2.125)
            ->assertJsonPath('data.cash_flow.commission_amount', 2.875)
            ->assertJsonPath('data.cash_flow.net_after_commission', 4.25)
            ->assertJsonPath('data.bookings.booking_count', 1);
        $this->getJson(self::SUMMARY.'?period=yesterday')->assertOk()
            ->assertJsonPath('data.cash_flow.commission_amount', 0);
        $this->getJson(self::SUMMARY.'?payment_method=cash')->assertOk()
            ->assertJsonPath('data.cash_flow.collected_amount', 1)
            ->assertJsonPath('data.cash_flow.commission_amount', null)
            ->assertJsonPath('data.cash_flow.operating_profit', null)
            ->assertJsonPath('data.bookings', null);
    }

    public function test_recurring_holds_are_not_cash_and_are_counted_once_after_collection(): void
    {
        $slot = PitchSlot::factory()->for($this->pitch)->booked()->create([
            'date' => '2030-05-15', 'manual_price' => 20, 'is_recurring' => true,
        ]);
        $schedule = RecurringSchedule::create([
            'tenant_id' => $this->venue->id, 'pitch_id' => $this->pitch->id, 'customer_name' => 'Weekly',
            'start_date' => '2030-05-15', 'start_time' => $slot->start_time, 'end_time' => $slot->end_time,
            'day_of_week' => 3, 'agreed_price' => 20, 'status' => 'active',
        ]);
        $slot->update(['recurring_schedule_id' => $schedule->id]);
        $this->getJson(self::SUMMARY)->assertOk()->assertJsonPath('data.bookings.booked_value', 20)
            ->assertJsonPath('data.bookings.unbilled_recurring_count', 1)
            ->assertJsonPath('data.cash_flow.collected_amount', 0);
        $booking = Booking::factory()->for($this->venue)->for($this->pitch)->for($slot, 'slot')->create([
            'booking_type' => 'manual', 'recurring_schedule_id' => $schedule->id, 'total_price' => 20,
            'currency' => 'KWD', 'paid_amount' => 5, 'remaining_amount' => 15,
        ]);
        $this->receipt($booking, '5');
        $this->getJson(self::SUMMARY.'?booking_type=recurring')->assertOk()
            ->assertJsonPath('data.bookings.booked_value', 20)->assertJsonPath('data.bookings.outstanding_amount', 15)
            ->assertJsonPath('data.bookings.unbilled_recurring_count', 0)->assertJsonPath('data.cash_flow.collected_amount', 5)
            ->assertJsonPath('data.cash_flow.expenses', null);
        $this->getJson(self::SUMMARY.'?booking_type=manual')->assertOk()->assertJsonPath('data.bookings.booking_count', 0);
    }

    public function test_staff_need_permission_and_reports_stay_within_their_venue_and_filters(): void
    {
        $staff = User::factory()->for($this->venue)->create()->assignRole('tenant_staff');
        Sanctum::actingAs($staff);
        $this->getJson(self::SUMMARY)->assertForbidden();
        $this->getJson(self::TRANSACTIONS)->assertForbidden();
        $staff->givePermissionTo('reports.financial_view');
        $foreign = Tenant::factory()->create(['phone' => '01000000002', 'currency' => 'KWD']);
        $other = Pitch::factory()->for($foreign)->create();
        $this->receipt($this->booking($other, '2030-05-15'), '100');
        $match = $this->booking($this->pitch, '2030-05-15');
        $this->receipt($match, '2', ['created_by_user_id' => $staff->id]);
        $this->receipt($match, '4');
        $match->slot->delete();
        $this->pitch->delete();
        $this->getJson(self::SUMMARY)->assertOk()->assertJsonPath('data.cash_flow.collected_amount', 6)
            ->assertJsonPath('data.bookings.booking_count', 1);
        $this->getJson(self::SUMMARY.'?pitch_id='.$other->id)->assertOk()->assertJsonPath('data.cash_flow.net_collected', 0);
        $this->getJson(self::TRANSACTIONS.'?pitch_id='.$this->pitch->id.'&staff_id='.$staff->id.'&payment_method=cash&booking_type=manual')
            ->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.amount', 2);
        $this->getJson(self::SUMMARY.'?period=week')->assertOk()
            ->assertJsonPath('data.date_from', '2030-05-13')->assertJsonPath('data.date_to', '2030-05-19');
        $this->getJson(self::SUMMARY.'?period=month')->assertOk()
            ->assertJsonPath('data.date_from', '2030-05-01')->assertJsonPath('data.date_to', '2030-05-31');
        foreach (['period=custom', 'date_from=2030-05-16&date_to=2030-05-12', 'period=week&date_from=2030-01-01', 'per_page=51'] as $bad) {
            $this->getJson(self::SUMMARY.'?'.$bad)->assertUnprocessable();
        }
    }

    private function booking(Pitch $pitch, string $date, array $fields = [], string $start = '10:00:00', string $end = '11:00:00'): Booking
    {
        $slot = PitchSlot::factory()->for($pitch)->booked()->create(['date' => $date, 'start_time' => $start, 'end_time' => $end]);

        return Booking::factory()->for($pitch->tenant)->for($pitch)->for($slot, 'slot')->create($fields + [
            'booking_type' => 'manual', 'commission_amount' => 0, 'currency' => 'KWD', 'total_price' => 12.345,
            'paid_amount' => 3.579, 'remaining_amount' => 8.766,
        ]);
    }

    private function receipt(Booking $booking, string $amount, array $fields = []): Payment
    {
        return Payment::create($fields + [
            'tenant_id' => $booking->tenant_id, 'booking_id' => $booking->id, 'created_by_user_id' => $this->owner->id,
            'payment_type' => 'deposit', 'payment_method' => 'cash', 'amount' => $amount, 'currency' => 'KWD',
            'status' => 'completed', 'paid_at' => now(), 'payload' => ['private' => 'internal'],
        ]);
    }
}
