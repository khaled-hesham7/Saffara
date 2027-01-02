<?php

namespace Database\Seeders;

use App\Models\Pitch;
use App\Models\SubscriptionPayment;
use App\Models\Tenant;
use App\Models\User;
use App\Services\BookingPaymentService;
use App\Services\BookingService;
use App\Services\PitchSlotService;
use App\Services\RecurringScheduleService;
use App\Services\ShiftService;
use App\Support\VenueTime;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use RuntimeException;
use Spatie\Permission\Models\Role;

/** A single, self-contained training club. No Faker or external mail/payment calls. */
final class DemoSeeder extends Seeder
{
    private const REFERENCE = 'SAFFARA-DEMO-SUB-001';

    private const PEOPLE = [
        'super_admin' => ['مدير المنصة', 'admin@example.test', '01090000001'],
        'tenant_owner' => ['صاحب النادي', 'owner@example.test', '01090000002'],
        'tenant_staff' => ['موظف الاستقبال', 'staff@example.test', '01090000003'],
        'player' => ['لاعب تجريبي', 'player@example.test', '01090000004'],
    ];

    public function run(PitchSlotService $inventory): void
    {
        if (!app()->environment('local', 'testing', 'staging')) {
            throw new RuntimeException('DemoSeeder is disabled outside local, testing and staging.');
        }

        // A staging server must not expose a super admin with the published local password.
        $password = app()->environment('staging')
            ? $this->command?->secret('Choose a private staging demo password (at least 12 characters)')
            : 'Saffara-Demo-Only!';
        if (!is_string($password) || strlen($password) < 12) {
            throw new RuntimeException('No valid staging demo password supplied.');
        }

        DB::transaction(function () use ($inventory, $password) {
            // Serialize duplicate seed commands. The unique subscription reference survives
            // changes to the club name, login details and the dates of the sample bookings.
            Role::where('name', 'tenant_owner')->where('guard_name', 'web')->lockForUpdate()->firstOrFail();
            $receipt = SubscriptionPayment::withTrashed()->where('transaction_id', self::REFERENCE)->first();
            if ($receipt) {
                if (($receipt->payload['source'] ?? null) !== self::class) {
                    throw new RuntimeException('Demo payment reference already belongs to another record.');
                }
                $this->command?->info('Demo already installed. Accounts, permissions and bookings left unchanged.');

                return;
            }

            // Never adopt a pre-existing account or grant it an elevated role.
            if (User::withTrashed()->whereIn('email', array_column(self::PEOPLE, 1))
                ->orWhereIn('phone', array_column(self::PEOPLE, 2))->exists()) {
                throw new RuntimeException('Demo email or phone already in use. No demo records created.');
            }

            $club = Tenant::create([
                'name' => 'Saffara Demo Club', 'city' => 'القاهرة', 'address' => 'مدينة نصر',
                'phone' => '0212345678', 'country_code' => 'EG', 'currency' => 'EGP', 'timezone' => 'Africa/Cairo',
                'latitude' => 30.055, 'longitude' => 31.340, 'amenities' => ['parking', 'wifi'],
                'subscription_price' => 12000, 'subscription_billing_period' => 'yearly',
                'subscription_starts_at' => now(), 'subscription_expires_at' => now()->addYearNoOverflow(),
                'commission_type' => 'percentage', 'commission_rate' => 10,
                'online_payment_mode' => 'percentage', 'online_payment_value' => 25,
                'cancellation_deadline_hours' => 6, 'status' => 'active',
            ]);
            $admin = $this->person('super_admin', $password);
            $player = $this->person('player', $password);
            $owner = $this->person('tenant_owner', $password, $club);
            $club->update(['owner_id' => $owner->id]);
            $staff = $this->person('tenant_staff', $password, $club);
            $staff->givePermissionTo(['pitches.view', 'slots.view', 'bookings.view', 'bookings.manual_create',
                'bookings.collect', 'customers.view', 'shifts.self']);

            $club->subscriptionPayments()->create([
                'transaction_id' => self::REFERENCE, 'amount' => $club->subscription_price,
                'currency' => $club->currency, 'payment_method' => 'bank_transfer',
                'billing_period_start' => $club->subscription_starts_at->copy()->setTimezone($club->timezone)->toDateString(),
                'billing_period_end' => $club->subscription_expires_at->copy()->setTimezone($club->timezone)->toDateString(),
                'status' => 'completed', 'paid_at' => now(), 'created_by_user_id' => $admin->id,
                'payload' => ['source' => self::class],
            ]);

            [$football, $padel, $tennis] = $this->pitches($club);
            foreach ([$football, $padel, $tennis] as $pitch) {
                $inventory->syncBookingWindow($pitch);
            }
            $this->bookings($club, $football, $padel, $admin, $owner, $staff, $player);
        }, 3);
    }

    private function person(string $role, string $password, ?Tenant $club = null): User
    {
        [$name, $email, $phone] = self::PEOPLE[$role];
        $user = User::create([
            'name' => $name, 'email' => $email, 'phone' => $phone, 'tenant_id' => $club?->id,
            'password' => Hash::make($password), 'status' => 'active',
        ]);
        $user->assignRole($role);

        return $user;
    }

    private function pitches(Tenant $club): array
    {
        $defaults = [
            'night_start_at' => '18:00:00', 'manual_day_price' => 300, 'manual_night_price' => 350,
            'online_day_price' => 280, 'online_night_price' => 320, 'status' => 'active',
            'amenities' => ['lighting', 'parking'],
        ];
        $football = $club->pitches()->create([
            'name' => 'ملعب كرة القدم الخماسي', 'sport_type' => 'football', 'court_size' => '5v5',
            'surface_type' => 'Artificial Grass', 'opening_time' => '14:00:00', 'closing_time' => '02:00:00',
            'slot_duration_minutes' => 60,
        ] + $defaults);
        $football->pricingRules()->create([
            'name' => 'ذروة الجمعة', 'day_of_week' => 5, 'start_time' => '18:00:00', 'end_time' => '22:00:00',
            'manual_price_per_hour' => 380, 'online_price_per_hour' => 360,
            'min_deposit_type' => 'percentage', 'min_deposit_amount' => 25, 'status' => 'active',
        ]);
        $padel = $club->pitches()->create([
            'name' => 'ملعب البادل المغطى', 'sport_type' => 'padel', 'court_size' => 'Standard',
            'surface_type' => 'Turf', 'is_indoor' => true, 'opening_time' => '10:00:00', 'closing_time' => '22:00:00',
            'slot_duration_minutes' => 90, 'manual_day_price' => 400, 'manual_night_price' => 450,
            'online_day_price' => 380, 'online_night_price' => 420,
        ] + $defaults);
        $tennis = $club->pitches()->create([
            'name' => 'ملعب التنس ٢٤ ساعة', 'sport_type' => 'tennis', 'court_size' => 'Standard',
            'surface_type' => 'Acrylic', 'opening_time' => '06:00:00', 'closing_time' => '06:00:00',
            'slot_duration_minutes' => 60,
        ] + $defaults);

        return [$football, $padel, $tennis];
    }

    private function bookings(Tenant $club, Pitch $football, Pitch $padel, User $admin, User $owner, User $staff, User $player): void
    {
        // Go through the same services as the API: real local dates, prices, actor snapshots and receipts.
        $date = VenueTime::now($club)->addDay()->toDateString();
        app(RecurringScheduleService::class)->createRecurringSchedule($club, $football, [
            'customer_name' => 'عميل التثبيت الأسبوعي', 'customer_phone' => '01090000005',
            'start_date' => $date, 'day_of_week' => 5, 'start_time' => '20:00:00',
        ], $owner);

        $bookings = app(BookingService::class);
        $shifts = app(ShiftService::class);
        $shift = $shifts->open($staff, $staff->id, 100);
        $slots = $football->slots()->where('date', $date)->whereIn('start_time', ['16:00:00', '17:00:00'])
            ->orderBy('start_time')->get();
        $bookings->createManualBooking($slots->firstOrFail(), 'عميل الحجز اليدوي', '01090000006', 150, $staff,
            slotIds: $slots->modelKeys());
        $shifts->close($shift, $staff, ['declared_cash' => 250]);
        $shifts->confirm($shift, $owner, ['received_cash' => 250]);

        $slot = $padel->slots()->where('date', $date)->where('start_time', '19:00:00')->sole();
        $online = $bookings->createOnlineBooking($slot, $player);
        $payments = app(BookingPaymentService::class);
        $claim = $payments->submit($online, $player, 'instapay', 'SAFFARA-DEMO-DEP-001');
        $payments->review($claim, $admin, 'SAFFARA-DEMO-DEP-001');
    }
}
