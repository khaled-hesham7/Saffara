<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\RecurringSchedule;
use App\Models\Shift;
use App\Models\Tenant;
use App\Models\User;
use App\Support\PartnerPermissions;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\DemoSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use RuntimeException;
use Spatie\Permission\Models\Role;
use Tests\TestCase;

final class DatabaseSeedingTest extends TestCase
{
    use RefreshDatabase;

    public function test_demo_uses_the_real_inventory_and_ledger_and_reruns_do_not_reset_them(): void
    {
        Mail::fake();
        // It is already Friday in Cairo. The next occurrence must really be a Friday.
        $this->travelTo(Carbon::parse('2030-01-03 22:30:00', 'UTC'));
        $this->seed(DatabaseSeeder::class);
        $club = Tenant::sole();
        $this->assertTrue($club->isOperational());
        $this->assertTrue($club->owner->hasRole('tenant_owner'));
        $this->assertDatabaseCount('users', 4);
        $this->assertDatabaseCount('pitches', 3);
        $this->assertDatabaseCount('subscription_payments', 1);
        $this->assertDatabaseCount('pitch_pricing_rules', 1);
        foreach (['football' => 12, 'padel' => 8, 'tennis' => 24] as $sport => $daily) {
            $pitch = $club->pitches()->where('sport_type', $sport)->sole();
            $this->assertSame($daily * 60, $pitch->slots()->count());
            $this->assertSame('2030-01-04', $pitch->slots()->min('date'));
            $this->assertSame('2030-03-04', $pitch->slots()->max('date'));
        }
        $schedule = RecurringSchedule::sole();
        $this->assertSame(8, $schedule->slots()->count());
        foreach ($schedule->slots as $hold) {
            $this->assertSame(5, $hold->date->dayOfWeek);
            $this->assertSame('20:00:00', $hold->start_time);
            $this->assertSame('booked', $hold->status);
            $this->assertEquals(380, $hold->manual_price);
        }
        $manual = Booking::where('booking_type', 'manual')->sole();
        $this->assertSame(2, $manual->periods()->count());
        $this->assertEquals(600, $manual->total_price);
        $this->assertEquals(150, $manual->paid_amount);
        $this->assertEquals(450, $manual->remaining_amount);
        $this->assertEquals(0, $manual->commission_amount);
        $this->assertSame('01090000006', $manual->customer_phone_key);
        $shift = Shift::sole();
        $this->assertSame('confirmed', $shift->status);
        $this->assertEquals(0, $shift->variance);
        $this->assertSame($shift->id, $manual->payments()->sole()->shift_id);
        $online = Booking::where('booking_type', 'online')->sole();
        $this->assertSame('confirmed', $online->status);
        $this->assertEquals(105, $online->paid_amount);
        $this->assertEquals(42, $online->commission_amount);
        $this->assertSame('completed', $online->payments()->sole()->status);
        $this->assertNull($online->slot->locked_by_user_id);

        $staff = User::findOrFail($shift->staff_id);
        $staff->syncPermissions(['slots.view']);
        $staff->update(['name' => 'Changed by owner', 'password' => 'not-a-default-password']);
        $password = $staff->fresh()->password;
        $codes = Payment::orderBy('id')->pluck('payment_code')->all();
        $this->seed(DatabaseSeeder::class);
        $this->artisan('slots:generate')->expectsOutput('Process completed successfully! Total new slots generated: 0')->assertSuccessful();
        $this->assertSame($codes, Payment::orderBy('id')->pluck('payment_code')->all());
        $this->assertSame($password, $staff->fresh()->password);
        $this->assertSame('Changed by owner', $staff->fresh()->name);
        $this->assertSame(['slots.view'], $staff->fresh()->getPermissionNames()->all());
        $this->assertDatabaseCount('pitch_slots', 2640);
        $this->assertDatabaseCount('booking_slots', 3);
        $this->assertDatabaseCount('bookings', 2);
        $this->assertDatabaseCount('shifts', 1);
        $this->assertDatabaseCount('tenants', 1);
        $this->assertDatabaseCount('users', 4);
        $this->assertDatabaseCount('recurring_schedules', 1);
        $this->assertDatabaseCount('subscription_payments', 1);
        $this->travel(1)->day();
        $this->artisan('slots:generate --rollover')->expectsOutput('Process completed successfully! Total new slots generated: 44')->assertSuccessful();
        $this->assertSame('booked', $online->slot->refresh()->status);
        Mail::assertNothingSent();
    }

    public function test_production_seed_only_restores_missing_roles_and_grants_without_resetting_existing_users(): void
    {
        $staff = User::factory()->create()->assignRole('tenant_staff')->givePermissionTo('slots.view');
        Role::findByName('tenant_owner', 'web')->revokePermissionTo('slots.view');
        $this->app->detectEnvironment(fn () => 'production');
        $this->artisan('db:seed --force')->assertSuccessful();
        $this->artisan('db:seed --force')->assertSuccessful();
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('tenants', 0);
        $this->assertDatabaseCount('pitch_slots', 0);
        $this->assertDatabaseCount('bookings', 0);
        $this->assertSame(['slots.view'], $staff->fresh()->getPermissionNames()->all());
        $this->assertEqualsCanonicalizing(['tenant_owner', 'tenant_staff', 'player', 'super_admin'],
            Role::where('guard_name', 'web')->pluck('name')->all());
        $this->assertEqualsCanonicalizing(array_keys(PartnerPermissions::catalog()),
            Role::findByName('tenant_owner', 'web')->permissions->pluck('name')->all());
        $this->assertTrue(Role::findByName('tenant_staff', 'web')->permissions->isEmpty());
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('DemoSeeder is disabled');
        app()->call([new DemoSeeder, 'run']);
    }

    public function test_demo_does_not_adopt_an_existing_account_even_with_a_matching_phone(): void
    {
        $existing = User::factory()->player()->create(['phone' => '01090000001']);
        try {
            app()->call([new DemoSeeder, 'run']);
            $this->fail('The conflicting account should have stopped the demo.');
        } catch (RuntimeException $error) {
            $this->assertStringContainsString('already in use', $error->getMessage());
        }
        $this->assertSame(['player'], $existing->fresh()->getRoleNames()->all());
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('tenants', 0);
    }

    public function test_staging_needs_an_explicit_demo_request_and_a_private_password(): void
    {
        $this->app->detectEnvironment(fn () => 'staging');
        $this->artisan('db:seed')->assertSuccessful();
        $this->assertDatabaseCount('users', 0);
        $this->artisan('db:seed --class=DemoSeeder')
            ->expectsQuestion('Choose a private staging demo password (at least 12 characters)', 'Staging-Secret-123')
            ->assertSuccessful();
        $admin = User::role('super_admin')->sole();
        $this->assertTrue(Hash::check('Staging-Secret-123', $admin->password));
        $this->assertFalse(Hash::check('Saffara-Demo-Only!', $admin->password));
    }

    public function test_a_mid_seed_failure_rolls_back_the_entire_club_and_allows_retry(): void
    {
        $events = DB::getEventDispatcher();
        $fail = true;
        $events->listen('eloquent.created: '.Pitch::class, function () use (&$fail) {
            if ($fail) {
                throw new RuntimeException('Simulated interruption');
            }
        });
        try {
            app()->call([new DemoSeeder, 'run']);
            $this->fail('Expected a simulated failure.');
        } catch (RuntimeException $error) {
            $this->assertSame('Simulated interruption', $error->getMessage());
        }
        $this->assertDatabaseCount('users', 0);
        $this->assertDatabaseCount('tenants', 0);
        $this->assertDatabaseCount('subscription_payments', 0);
        $fail = false;
        $this->seed(DatabaseSeeder::class);
        $this->assertDatabaseCount('bookings', 2);
        $this->assertTrue(PitchSlot::exists());
    }
}
