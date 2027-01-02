<?php

namespace Tests\Feature;

use App\Models\PartnerActivity;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Tenant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BookingMoveDrawerTest extends TestCase
{
    use RefreshDatabase;

    private const API = '/api/v1/partner';

    public function test_move_refund_comes_from_the_current_drawer_and_does_not_rewrite_the_previous_handoff(): void
    {
        $this->travelTo(now('UTC')->setDate(2030, 1, 4)->setTime(12, 0));
        $tenant = Tenant::factory()->create([
            'status' => 'active', 'currency' => 'EGP', 'timezone' => 'Africa/Cairo', 'phone' => '01000000418',
        ]);
        $owner = User::factory()->for($tenant)->create()->assignRole('tenant_owner');
        $staff = User::factory()->for($tenant)->create()->assignRole('tenant_staff')
            ->givePermissionTo(['shifts.self', 'bookings.move', 'bookings.cancel', 'expenses.create']);
        $slots = [];
        foreach ([400, 180] as $price) {
            $pitch = Pitch::factory()->for($tenant)->create([
                'status' => 'active', 'opening_time' => '16:00', 'closing_time' => '20:00',
            ]);
            $slots[] = PitchSlot::factory()->for($pitch)->create([
                'date' => '2030-01-06', 'start_time' => '18:00:00', 'end_time' => '19:00:00',
                'manual_price' => $price,
            ]);
        }

        Sanctum::actingAs($owner);
        $shifts = self::API.'/shifts';
        $first = $this->postJson($shifts)->assertCreated()->json('data.id');
        $booking = $this->postJson(self::API."/slots/{$slots[0]->id}/manual-book", [
            'customer_name' => 'Player', 'customer_phone' => '01000000419', 'deposit_amount' => 300,
        ])->assertCreated()->json('data.booking.id');
        $this->postJson("$shifts/$first/close", ['declared_cash' => 300])->assertOk();

        Sanctum::actingAs($staff);
        $url = self::API."/bookings/$booking/move";
        $change = ['slot_ids' => [$slots[1]->id], 'expected_total' => 180, 'refund_excess' => 120];
        $this->postJson($url, $change)->assertConflict()->assertJsonPath('code', 'shift_required');
        $second = $this->postJson($shifts, ['opening_cash' => 200])->assertCreated()->json('data.id');
        $move = $this->postJson($url, $change)->assertOk()
            ->assertJsonMissingPath('data.booking.customer_phone')->assertJsonMissingPath('data.booking.notes')
            ->assertJsonPath('data.booking.id', $booking)->assertJsonPath('data.booking.paid_amount', 180)->json('data.id');
        $this->assertSame($first, Payment::where('payment_type', 'deposit')->sole()->shift_id);
        $this->assertSame($second, Payment::where('payment_type', 'refund')->sole()->shift_id);
        $this->assertSame($second, PartnerActivity::where('action', 'bookings.move')->sole()->shift_id);
        $this->postJson(self::API.'/expenses', [
            'category' => 'water', 'amount' => 25, 'paid_from_drawer' => true,
        ])->assertCreated();
        $this->assertSame($second, PartnerActivity::where('action', 'expense.store')->sole()->targets['shift_id']);

        Sanctum::actingAs($owner);
        $this->postJson(self::API.'/expenses', ['category' => 'water', 'amount' => 10])->assertCreated();
        $this->patchJson(self::API."/staff/{$staff->id}/toggle-status")->assertOk()
            ->assertJsonPath('data.closed_shift_id', $second);
        $this->getJson("$shifts/$first")->assertOk()->assertJsonPath('data.expected_cash', 300)
            ->assertJsonPath('data.refunded_cash', 0);
        $this->getJson("$shifts/$second")->assertOk()->assertJsonPath('data.status', 'closed')
            ->assertJsonPath('data.declared_cash', null)->assertJsonPath('data.refunded_cash', 120)
            ->assertJsonPath('data.drawer_expenses', 25)->assertJsonPath('data.expected_cash', 55);
        $this->postJson("$shifts/$second/confirm", ['received_cash' => 54])->assertOk()
            ->assertJsonPath('data.variance', -1);

        $summary = self::API.'/finance/summary';
        $this->getJson($summary)->assertOk()->assertJsonPath('data.cash_flow.net_collected', 180)
            ->assertJsonPath('data.cash_flow.drawer_expenses', 25)->assertJsonPath('data.cash_flow.expenses', 35)
            ->assertJsonPath('data.expenses_by_category.water', 35)->assertJsonPath('data.cash_flow.operating_profit', 145);
        $this->getJson("$summary?booking_type=manual")->assertOk()->assertJsonPath('data.cash_flow.drawer_expenses', null);
        $this->getJson("$summary?staff_id={$owner->id}")->assertOk()->assertJsonPath('data.cash_flow.drawer_expenses', 0);
        $this->getJson(self::API.'/finance/transactions')->assertOk()
            ->assertJsonPath('data.0.refund_kind', 'price_difference')->assertJsonPath('data.0.booking_move_id', $move)
            ->assertJsonPath('data.1.refund_kind', null);
    }
}
