<?php

namespace Tests\Feature;

use App\Models\Booking;
use App\Models\BookingLink;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\Shift;
use App\Models\Tenant;
use App\Models\User;
use App\Services\BookingAttendance;
use App\Services\WalletService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Tests\TestCase;

final class ServerDemoSeederTest extends TestCase
{
    use RefreshDatabase;

    private const COMMAND = 'db:seed --class=ServerDemoSeeder --force';
    private const PROMPT = 'Choose a private demo password (at least 12 characters)';
    private const ADMIN_PROMPT = 'Choose a DIFFERENT super admin password (at least 12 characters)';
    private const PASSWORD = 'Private-Training-123';
    private const ADMIN_PASSWORD = 'Separate-Admin-456';

    private function install(): void
    {
        $this->artisan(self::COMMAND)
            ->expectsQuestion(self::PROMPT, self::PASSWORD)
            ->expectsQuestion(self::ADMIN_PROMPT, self::ADMIN_PASSWORD)
            ->assertSuccessful();
    }

    public function test_full_install_covers_the_business_tables_and_reruns_preserve_edits(): void
    {
        Mail::fake();
        Storage::fake('public');
        $this->travelTo(Carbon::parse('2030-01-03 22:30:00', 'UTC'));
        $this->app->detectEnvironment(fn () => 'production');
        $this->artisan('db:seed --force')->assertSuccessful();
        $this->assertDatabaseCount('tenants', 0);
        $this->install();
        $this->assertSame('2030-01-03 22:30', now('UTC')->format('Y-m-d H:i'));
        $this->assertDatabaseCount('users', 15);
        $this->assertDatabaseCount('tenants', 6);
        $this->assertDatabaseCount('pitches', 6);
        $this->assertEqualsCanonicalizing(['active', 'active', 'pending', 'awaiting_payment', 'rejected', 'suspended'],
            Tenant::pluck('status')->all());
        $club = User::where('email', 'owner@demo.test')->sole()->tenant;
        $this->assertTrue($club->isOperational());
        foreach (['admin', 'owner', 'staff', 'player'] as $user) {
            $this->postJson('/api/v1/auth/login', ['login' => $user.'@demo.test',
                'password' => $user === 'admin' ? self::ADMIN_PASSWORD : self::PASSWORD])
                ->assertOk()->assertJsonPath('success', true);
        }
        $this->postJson('/api/v1/auth/login', ['login' => 'admin@demo.test', 'password' => self::PASSWORD])->assertUnauthorized();
        foreach (['users', 'roles', 'permissions', 'model_has_roles', 'model_has_permissions', 'role_has_permissions',
            'tenants', 'media', 'pitches', 'pitch_closures', 'pitch_pricing_rules', 'pitch_slots', 'recurring_schedules',
            'recurring_schedule_exceptions', 'bookings', 'booking_slots', 'booking_links', 'booking_moves', 'payments',
            'transfer_references', 'subscription_payments', 'shifts', 'expenses', 'partner_actions', 'payout_accounts',
            'payouts'] as $table) {
            $this->assertTrue(DB::table($table)->exists(), 'Empty table: '.$table);
        }
        $this->assertSame(9, count(Storage::disk('public')->allFiles()));
        foreach (Pitch::active()->get() as $pitch) {
            $this->assertSame('2029-11-30', $pitch->slots()->min('date'));
            $this->assertSame('2030-03-04', $pitch->slots()->max('date'));
            $this->assertTrue($pitch->slots()->bookableManually()->exists());
            $this->assertTrue($pitch->slots()->bookableOnline($pitch->tenant)->exists());
        }
        $this->assertSame(60, $club->pitches()->where('sport_type', 'football')->sole()->slots()
            ->where('date', '>=', '2030-01-04')->distinct()->count('date'));
        $this->assertDatabaseCount('bookings', 138);
        $this->assertSame(4, $club->bookings()->whereHas('slot', fn ($slot) => $slot->where('date', '2030-01-04'))->count());
        $this->assertTrue($club->bookings()->where('period_count', 2)->exists());
        $this->assertTrue($club->bookings()->where('status', 'confirmed')->where('paid_amount', 0)->exists());
        $this->assertSame(3, count(BookingLink::sole()->booking_ids));
        $this->assertSame(User::where('email', 'player@demo.test')->sole()->id, BookingLink::sole()->player_id);
        $this->assertEqualsCanonicalizing(['pending', 'completed', 'failed'], Payment::distinct()->pluck('status')->all());
        $this->assertEqualsCanonicalizing(['pending', 'paid', 'rejected'], DB::table('payouts')->pluck('status')->all());
        $this->assertEqualsCanonicalizing(['open', 'closed', 'confirmed'], Shift::distinct()->pluck('status')->all());
        $this->assertTrue(Shift::where('close_type', 'forced')->exists());
        $past = $club->bookings()->where('booking_type', 'manual')->where('settles_at', '<', now());
        $unpaid = (clone $past)->where('remaining_amount', '>', 0)->firstOrFail();
        $paid = (clone $past)->where('remaining_amount', 0)->firstOrFail();
        $this->assertSame('no_show', BookingAttendance::forBooking($unpaid, $club)->status);
        $this->assertSame('attended', BookingAttendance::forBooking($paid, $club)->status);
        $wallet = app(WalletService::class)->balance($club);
        foreach (['pending_balance', 'held_for_refunds', 'reserved_for_payouts', 'paid_out', 'available_balance'] as $field) {
            $this->assertGreaterThan(0, (float) $wallet[$field], $field);
        }
        $this->assertEquals(0, $wallet['deficit']);

        $club->update(['name' => 'Renamed club']);
        $club->owner->update(['email' => 'renamed@example.test', 'password' => 'another-secret']);
        $hash = $club->owner->fresh()->password;
        $codes = Payment::orderBy('id')->pluck('payment_code')->all();
        $count = Booking::count();
        $this->artisan(self::COMMAND)->expectsOutput('Server demo already installed. No changes made.')->assertSuccessful();
        $this->assertSame('Renamed club', $club->fresh()->name);
        $this->assertSame($hash, $club->owner->fresh()->password);
        $this->assertSame($codes, Payment::orderBy('id')->pluck('payment_code')->all());
        $this->assertDatabaseCount('bookings', $count);
        $this->assertDatabaseCount('users', 15);
        $this->assertDatabaseCount('media', 9);
        $this->travel(1)->day();
        $this->artisan('slots:generate --rollover')->assertSuccessful();
        $this->assertSame('2030-03-05', $club->pitches()->first()->slots()->max('date'));
        Mail::assertNothingSent();
    }

    public function test_weak_or_shared_credentials_are_rejected(): void
    {
        foreach (['short' => '12 characters', self::PASSWORD => 'separate password'] as $password => $error) {
            try {
                $command = $this->artisan(self::COMMAND)->expectsQuestion(self::PROMPT, $password);
                if ($password === self::PASSWORD) {
                    $command->expectsQuestion(self::ADMIN_PROMPT, $password);
                }
                $command->run();
                $this->fail('Expected the installer to refuse this input.');
            } catch (RuntimeException $exception) {
                $this->assertStringContainsString($error, $exception->getMessage());
            }
        }
        $this->assertDatabaseCount('users', 0);
    }

    public function test_existing_identities_cannot_be_promoted(): void
    {
        $existing = User::factory()->player()->create(['phone' => '+12025550108']);
        try {
            $this->install();
            $this->fail('Expected an identity conflict.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('already in use', $exception->getMessage());
        }
        $this->assertSame(['player'], $existing->fresh()->getRoleNames()->all());
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('tenants', 0);
    }

    public function test_failed_installation_restores_time_and_rolls_back_database_writes(): void
    {
        Storage::fake('public');
        $this->travelTo(Carbon::parse('2027-05-02 14:00:00', 'UTC'));
        DB::getEventDispatcher()->listen('eloquent.created: '.Booking::class, function () {
            throw new RuntimeException('Interrupted during history');
        });
        try {
            $this->install();
            $this->fail('Expected a simulated interruption.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('Interrupted during history', $exception->getMessage());
        }
        $this->assertSame('2027-05-02 14:00', now('UTC')->format('Y-m-d H:i'));
        foreach (['tenants', 'users', 'pitches', 'pitch_slots', 'bookings', 'shifts', 'expenses', 'payments',
            'subscription_payments', 'transfer_references', 'media'] as $table) {
            $this->assertDatabaseCount($table, 0);
        }
    }
}
