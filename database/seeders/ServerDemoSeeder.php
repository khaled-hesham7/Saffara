<?php

namespace Database\Seeders;

use App\Models\Booking;
use App\Models\Expense;
use App\Models\PartnerActivity;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\Shift;
use App\Models\SubscriptionPayment;
use App\Models\Tenant;
use App\Models\User;
use App\Services\BookingCollectionService;
use App\Services\BookingLinkService;
use App\Services\BookingMoveService;
use App\Services\BookingPaymentService;
use App\Services\BookingService;
use App\Services\PayoutAccountService;
use App\Services\PitchSlotService;
use App\Services\RecurringScheduleService;
use App\Services\ShiftService;
use App\Services\SubscriptionPaymentService;
use App\Services\WalletService;
use App\Support\ActionActor;
use App\Support\VenueTime;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Spatie\Permission\Models\Role;
use Throwable;

/**
 * Full-site fixtures for a test installation. Never called by DatabaseSeeder.
 * php artisan db:seed --class=ServerDemoSeeder --force
 */
final class ServerDemoSeeder extends Seeder
{
    private const REFERENCE = 'SAFFARA-SERVER-DEMO-SUB-01';
    private const HISTORY_DAYS = 35;

    // Fictional 555-01xx numbers; the handle is also the local part of the test login.
    private const ACCOUNTS = [
        'owner' => ['أحمد منصور', 'tenant_owner', '01'],
        'staff' => ['مريم عادل', 'tenant_staff', '02'],
        'player' => ['يوسف حسن', 'player', '03'],
        'sara' => ['سارة محمود', 'player', '04'],
        'omar' => ['عمر علي', 'player', '05'],
        'salma' => ['سلمى طارق', 'player', '06'],
        'khaled' => ['خالد سامي', 'player', '07'],
        'admin' => ['إدارة صفارة التجريبية', 'super_admin', '08'],
        'evening' => ['علي نبيل', 'tenant_staff', '09'],
        'inactive' => ['ياسر سمير', 'tenant_staff', '11'],
        'coast' => ['مازن أمير', 'tenant_owner', '12'],
        'pending' => ['أسماء هشام', 'tenant_owner', '13'],
        'checkout' => ['هاني محمود', 'tenant_owner', '14'],
        'expired' => ['هبة شريف', 'tenant_owner', '15'],
        'rejected' => ['طارق منير', 'tenant_owner', '16'],
    ];

    public function run(PitchSlotService $inventory): void
    {
        if ($this->installed()) {
            return;
        }

        $this->command?->warn('TEST DATA: adds a super admin, public bookable clubs and simulated balances. Use a test database.');
        $password = $this->password('Choose a private demo password (at least 12 characters)');
        $adminPassword = $this->password('Choose a DIFFERENT super admin password (at least 12 characters)');
        if ($adminPassword === $password) {
            throw new RuntimeException('The super admin must have a separate password. Nothing was created.');
        }

        $clock = Carbon::getTestNow();
        $files = [];
        try {
            $club = DB::transaction(function () use ($inventory, $password, $adminPassword, &$files) {
                // Serialize concurrent installs. Never grant roles to any pre-existing identity.
                Role::where('name', 'tenant_owner')->where('guard_name', 'web')->lockForUpdate()->firstOrFail();
                if ($this->installed()) {
                    return null;
                }
                foreach (self::ACCOUNTS as $login => [, , $number]) {
                    if (User::withTrashed()->where('email', $login.'@demo.test')
                        ->orWhereIn('phone', ['+120255501'.$number, '00120255501'.$number])->exists()) {
                        throw new RuntimeException("Demo email or phone already in use: {$login}. No accounts were changed.");
                    }
                }

                $this->command?->info('Creating test accounts and subscriptions...');
                $now = now('Africa/Cairo');
                $start = $now->copy()->subDays(self::HISTORY_DAYS)->setTime(7, 0);
                Carbon::setTestNow($start->copy()->utc());
                $admin = $this->account('admin', $adminPassword);
                $club = $this->club('owner', 'أكاديمية صفارة', 'القاهرة', $password, $admin);
                $coast = $this->club('coast', 'ملاعب الشاطئ', 'الإسكندرية', $password, $admin);
                $owner = $club->owner;
                $staff = $this->account('staff', $password, $club);
                $evening = $this->account('evening', $password, $club);
                $this->account('inactive', $password, $club)->update(['status' => 'inactive']);
                $desk = ['club.view', 'pitches.view', 'slots.view', 'bookings.view', 'bookings.manual_create',
                    'bookings.collect', 'customers.view', 'recurring.view', 'shifts.self', 'expenses.view', 'expenses.create'];
                $staff->givePermissionTo([...$desk, 'bookings.cancel', 'bookings.move', 'bookings.link_player',
                    'reports.occupancy_view', 'reports.financial_view']);
                $evening->givePermissionTo($desk);
                $players = array_map(fn ($name) => $this->account($name, $password), ['player', 'sara', 'omar', 'salma', 'khaled']);

                $this->command?->info('Generating courts, historical bookings, payments and shifts...');
                [$football, $padel, $tennis] = $this->pitches($club);
                [$basketball, $volleyball] = $this->coastalPitches($coast, $now);
                $pitches = [$football, $padel, $tennis, $basketball, $volleyball];
                foreach ($pitches as $pitch) {
                    $inventory->syncBookingWindow($pitch);
                }
                $this->history($start, $staff, $owner, $admin, $players, $football, $padel, $tennis, $basketball);

                // Refill from the real venue day. Historical periods never extend the future window.
                $this->command?->info('Filling the 60-day calendar, wallet, review queues and media...');
                Carbon::setTestNow($now->copy()->utc());
                foreach ($pitches as $pitch) {
                    $inventory->syncBookingWindow($pitch);
                }
                $this->reservations($club, $owner, $staff, $players[0], $football, $padel, $tennis);
                $this->upcoming($owner, $evening, $admin, $players, $football, $padel, $tennis, $volleyball);
                $this->wallet($owner, $admin);
                $this->applications($password, $admin);
                $this->media($files, $club, $coast, $pitches);

                return $club;
            });
        } catch (Throwable $exception) {
            // Database rollback does not roll back files written by Media Library.
            foreach ($files as $path) {
                Storage::disk('public')->delete($path);
            }
            throw $exception;
        } finally {
            Carbon::setTestNow($clock);
        }

        if ($club) {
            $this->command?->info('Demo installed: 6 clubs, 6 pitches, 35 days of history and a 60-day booking window.');
            $this->command?->line('Main club bookings: '.$club->bookings()->count());
            $this->command?->line('Admin: admin@demo.test (separate password)');
            $this->command?->line('Owner: owner@demo.test | Reception: staff@demo.test | Open shift: evening@demo.test');
            $this->command?->line('Players: player, sara, omar, salma, khaled @demo.test | Other active club: coast@demo.test');
            $this->command?->line('Other owners: pending@demo.test, checkout@demo.test, expired@demo.test, rejected@demo.test');
        }
    }

    private function password(string $prompt): string
    {
        $password = $this->command?->secret($prompt);
        if (!is_string($password) || mb_strlen(trim($password)) < 12 || strlen($password) > 72) {
            throw new RuntimeException('Use at least 12 characters and at most 72 bytes. Nothing was created.');
        }

        return $password;
    }

    private function installed(): bool
    {
        $payment = SubscriptionPayment::withTrashed()->where('transaction_id', self::REFERENCE)->first();
        if (!$payment) {
            return false;
        }
        if (($payment->payload['source'] ?? null) !== self::class) {
            throw new RuntimeException('The server demo reference is already in use. No changes made.');
        }
        $this->command?->info('Server demo already installed. No changes made.');

        return true;
    }

    private function account(string $login, string $password, ?Tenant $club = null): User
    {
        [$name, $role, $number] = self::ACCOUNTS[$login];
        $user = User::create([
            'name' => $name, 'email' => $login.'@demo.test', 'phone' => '+120255501'.$number,
            'tenant_id' => $club?->id, 'password' => Hash::make($password), 'status' => 'active',
        ]);
        $user->assignRole($role);

        return $user;
    }

    private function club(string $login, string $name, string $city, string $password, User $admin, string $status = 'active'): Tenant
    {
        $coast = $city === 'الإسكندرية';
        $club = Tenant::create([
            'name' => $name.' - تجريبي', 'description' => 'بيانات للتجربة فقط، لا ترسل أي مبالغ حقيقية.',
            'city' => $city, 'address' => $coast ? 'سيدي بشر - تجريبي' : $city.' - تجريبي',
            'latitude' => $coast ? 31.25 : 30.055, 'longitude' => $coast ? 29.99 : 31.34,
            'country_code' => 'EG', 'currency' => 'EGP', 'timezone' => 'Africa/Cairo',
            'phone' => '+120255501'.self::ACCOUNTS[$login][2], 'amenities' => ['parking', 'wifi', 'changing_rooms'],
            'status' => $status === 'active' ? 'awaiting_payment' : $status,
            'subscription_price' => in_array($status, ['pending', 'rejected'], true) ? 0 : 12000,
            'subscription_billing_period' => 'yearly', 'preferred_plan' => 'yearly',
            'commission_type' => 'percentage', 'commission_rate' => 10,
            'online_payment_mode' => 'percentage', 'online_payment_value' => 30, 'cancellation_deadline_hours' => 6,
            'rejection_reason' => $status === 'rejected' ? 'يرجى استكمال بيانات المنشأة - مثال تجريبي' : null,
        ]);
        $owner = $this->account($login, $password, $club);
        $club->update(['owner_id' => $owner->id]);
        if ($status !== 'active') {
            $owner->update(['status' => 'inactive']);

            return $club;
        }

        $subscriptions = app(SubscriptionPaymentService::class);
        $reference = $login === 'owner' ? self::REFERENCE : 'SAFFARA-SERVER-DEMO-SUB-02';
        $payment = $subscriptions->review($subscriptions->submit($owner, 'instapay', $reference), $admin);
        $payment->update(['payload' => $payment->payload + ['source' => self::class]]);

        return $club->refresh();
    }

    private function applications(string $password, User $admin): void
    {
        $this->club('pending', 'نادي المستقبل', 'القاهرة', $password, $admin, 'pending');
        $this->club('rejected', 'مركز الملاعب', 'الجيزة', $password, $admin, 'rejected');
        $checkout = $this->club('checkout', 'نادي القمة', 'الجيزة', $password, $admin, 'awaiting_payment');
        $subscriptions = app(SubscriptionPaymentService::class);
        $rejected = $subscriptions->submit($checkout->owner, 'instapay', 'DEMO-SUB-FAILED');
        $subscriptions->review($rejected, $admin, 'رقم العملية غير مطابق - تجريبي');
        $subscriptions->submit($checkout->owner, 'bank_transfer', 'DEMO-SUB-REVIEW');
        $expired = $this->club('expired', 'نادي النيل', 'المنصورة', $password, $admin, 'suspended');
        $expired->update(['subscription_starts_at' => now()->subDays(5)->subYearNoOverflow(),
            'subscription_expires_at' => now()->subDays(5)]);
    }

    private function pitches(Tenant $club): array
    {
        $defaults = [
            'online_day_price' => 280, 'online_night_price' => 320, 'night_start_at' => '18:00:00',
            'status' => 'active', 'amenities' => ['lighting', 'parking'],
        ];

        $pitches = [
            $club->pitches()->create([
                'name' => 'خماسي - تجريبي', 'sport_type' => 'football', 'court_size' => '5v5',
                'surface_type' => 'Artificial Grass', 'opening_time' => '14:00:00', 'closing_time' => '02:00:00',
                'slot_duration_minutes' => 60, 'manual_day_price' => 300, 'manual_night_price' => 350,
            ] + $defaults),
            $club->pitches()->create([
                'name' => 'بادل مغطى - تجريبي', 'sport_type' => 'padel', 'court_size' => 'Standard',
                'online_day_price' => 380, 'online_night_price' => 420, 'surface_type' => 'Turf', 'is_indoor' => true, 'opening_time' => '10:00:00', 'closing_time' => '22:00:00',
                'slot_duration_minutes' => 90, 'manual_day_price' => 400, 'manual_night_price' => 450,
            ] + $defaults),
            $club->pitches()->create([
                'name' => 'تنس ٢٤ ساعة - تجريبي', 'sport_type' => 'tennis', 'court_size' => 'Standard',
                'online_day_price' => 180, 'online_night_price' => 230, 'surface_type' => 'Acrylic', 'opening_time' => '06:00:00', 'closing_time' => '06:00:00',
                'slot_duration_minutes' => 60, 'manual_day_price' => 200, 'manual_night_price' => 250,
            ] + $defaults),
        ];
        $pitches[0]->pricingRules()->create([
            'name' => 'ذروة الجمعة', 'day_of_week' => 5, 'start_time' => '20:00:00', 'end_time' => '23:00:00',
            'manual_price_per_hour' => 380, 'online_price_per_hour' => 360,
            'min_deposit_type' => 'percentage', 'min_deposit_amount' => 30, 'status' => 'active',
        ]);

        return $pitches;
    }

    private function coastalPitches(Tenant $club, Carbon $now): array
    {
        $defaults = [
            'opening_time' => '10:00:00', 'closing_time' => '22:00:00', 'night_start_at' => '18:00:00',
            'manual_day_price' => 240, 'manual_night_price' => 300, 'online_day_price' => 230,
            'online_night_price' => 280, 'slot_duration_minutes' => 60, 'status' => 'active',
        ];
        $holiday = $now->copy()->addDays(12)->toDateString();
        $club->pitches()->create([
            'name' => 'ملعب الصالات - صيانة تجريبية', 'sport_type' => 'football', 'status' => 'maintenance',
        ] + $defaults);

        return [
            $club->pitches()->create([
                'name' => 'سلة - تجريبي', 'sport_type' => 'basketball', 'is_indoor' => true,
                'weekly_hours' => [5 => ['day_of_week' => 5, 'closed' => false, 'opening_time' => '12:00', 'closing_time' => '23:00']],
                'date_exceptions' => [$holiday => ['date' => $holiday, 'closed' => true, 'opening_time' => null, 'closing_time' => null]],
            ] + $defaults),
            $club->pitches()->create([
                'name' => 'طائرة شاطئية - تجريبي', 'sport_type' => 'volleyball', 'slot_duration_minutes' => 45,
            ] + $defaults),
        ];
    }

    private function slot(Pitch $pitch, string $date, string $time): PitchSlot
    {
        return $pitch->slots()->where('date', $date)->where('start_time', $time.':00')->sole();
    }

    private function activity(User $actor, string $action, array $targets, ?Shift $shift = null): void
    {
        // Normally written by the HTTP middleware, which does not run in an Artisan command.
        $snapshot = ActionActor::snapshot($actor, $shift?->id);
        PartnerActivity::forceCreate([
            'tenant_id' => $actor->tenant_id, 'actor_id' => $actor->id, 'actor_name' => $actor->name,
            'actor_role' => $snapshot['role'], 'shift_id' => $shift?->id, 'action' => $action,
            'targets' => $targets, 'created_at' => now(),
        ]);
    }

    private function online(PitchSlot $slot, User $player, User $admin, string $reference, string $review = 'approve'): Booking
    {
        $booking = app(BookingService::class)->createOnlineBooking($slot, $player);
        $payments = app(BookingPaymentService::class);
        $claim = $payments->submit($booking, $player, 'instapay', 'DEMO-'.$reference);
        if ($review === 'approve') {
            $payments->review($claim, $admin, 'DEMO-'.$reference);
        } elseif ($review === 'reject') {
            $payments->review($claim, $admin, null, 'إثبات غير مطابق - تجريبي');
        }

        return $booking->refresh();
    }

    private function history(Carbon $start, User $staff, User $owner, User $admin, array $players,
        Pitch $football, Pitch $padel, Pitch $tennis, Pitch $basketball): void
    {
        $shifts = app(ShiftService::class);
        $bookings = app(BookingService::class);
        $coastOwner = $basketball->tenant->owner;
        for ($i = 0; $i < self::HISTORY_DAYS; $i++) {
            $day = $start->copy()->addDays($i);
            $date = $day->toDateString();
            Carbon::setTestNow($day->copy()->setTime(9, 0)->utc());
            $shift = $shifts->open($staff, $staff->id, 200);
            $this->activity($staff, 'shift.open', ['shift_id' => $shift->id, 'staff_id' => $staff->id], $shift);
            $customer = $players[$i % count($players)];
            $manual = $bookings->createManualBooking($this->slot($football, $date, '16:00'),
                $customer->name, $customer->phone, $i % 8 === 0 ? 90 : 300, $staff);
            $this->activity($staff, 'slot.manual_book', [
                'booking_id' => $manual->id, 'slot_ids' => [$manual->pitch_slot_id],
            ], $shift);
            $web = $this->online($this->slot($padel, $date, '19:00'), $players[($i + 1) % 5], $admin, 'WEB-'.$date);
            if ($i % 2 === 0) {
                $contact = $players[($i + 2) % 5];
                $bookings->createManualBooking($this->slot($tennis, $date, '11:00'),
                    $contact->name, $contact->phone, 200, $owner);
            }
            if ($day->isFriday() || $day->isSaturday()) {
                $bookings->createManualBooking($this->slot($football, $date, '19:00'),
                    'فريق الأصدقاء', '+12025550118', 350, $staff);
                $bookings->createManualBooking($this->slot($basketball, $date, '18:00'),
                    'فريق الجامعة', '+12025550119', 300, $coastOwner);
            }
            Carbon::setTestNow($day->copy()->setTime(20, 40)->utc());
            if ($i % 6 !== 0) {
                app(BookingCollectionService::class)->collect($staff, $web, [['amount' => $web->remaining_amount]],
                    'demo-collection-'.$date, 'تحصيل بعد اللعب');
            }
            if ($i % 3 === 0) {
                $expense = Expense::create([
                    'tenant_id' => $owner->tenant_id, 'pitch_id' => $padel->id, 'shift_id' => $shift->id,
                    'created_by_user_id' => $staff->id, 'amount' => 60 + $i, 'currency' => 'EGP',
                    'category' => ['water', 'electricity', 'maintenance'][intdiv($i, 3) % 3],
                    'payment_method' => 'cash', 'status' => 'recorded', 'spent_at' => now(), 'notes' => 'مصروف تشغيل تجريبي',
                ]);
                $this->activity($staff, 'expense.store', ['expense_id' => $expense->id, 'shift_id' => $shift->id], $shift);
            }

            Carbon::setTestNow($day->copy()->setTime(21, 0)->utc());
            $cash = ShiftService::totals($shifts->withCashTotals(Shift::query())->findOrFail($shift->id))['expected_cash'];
            if ($i === 4) {
                $shifts->forceClose($shift, $owner, 'نسي الموظف إغلاق الوردية - تجريبي');
            } else {
                $shifts->close($shift, $staff, ['declared_cash' => $cash]);
            }
            if ($i !== self::HISTORY_DAYS - 1) {
                $shifts->confirm($shift, $owner, ['received_cash' => $i === 6 ? $cash - 20 : $cash]);
                $this->activity($owner, 'shift.confirm', ['shift_id' => $shift->id]);
            }
        }

        // Make today's calendar useful even if the installer runs near midnight.
        // These reservations were made by the owner and players the previous evening.
        $today = $start->copy()->addDays(self::HISTORY_DAYS)->toDateString();
        $bookings->createManualBooking($this->slot($football, $today, '15:00'), 'فريق الحي', '+12025550121', 0, $owner);
        $bookings->createManualBooking($this->slot($football, $today, '19:00'), 'فريق الجامعة', '+12025550119', 350, $owner);
        $bookings->createManualBooking($this->slot($padel, $today, '16:00'), 'سارة محمود', '+12025550104', 100, $owner);
        $this->online($this->slot($tennis, $today, '10:00'), $players[0], $admin, 'TODAY');
        $this->online($this->slot($basketball, $today, '18:00'), $players[2], $admin, 'COAST-TODAY');
    }

    private function reservations(Tenant $club, User $owner, User $staff, User $player, Pitch $football, Pitch $padel, Pitch $tennis): void
    {
        $today = VenueTime::now($club);
        $date = fn (int $days) => $today->copy()->addDays($days)->toDateString();
        $weekly = app(RecurringScheduleService::class);
        $schedule = $weekly->createRecurringSchedule($club, $football, [
            'customer_name' => 'فريق الجمعة', 'customer_phone' => '+12025550110',
            'start_date' => $date(1), 'day_of_week' => 5, 'start_time' => '20:00:00',
        ], $owner);

        $weeks = $schedule->slots()->orderBy('date')->take(3)->get();
        $weekly->releaseRecurringByDate($schedule, $weeks[2]->date->toDateString());
        app(BookingCollectionService::class)->collect($owner, $schedule, [
            ['date' => $weeks[0]->date->toDateString(), 'amount' => 100],
            ['date' => $weeks[1]->date->toDateString(), 'amount' => 80],
        ], 'demo-weekly', 'عربون أسبوعين');

        $bookings = app(BookingService::class);
        $shifts = app(ShiftService::class);
        $shift = $shifts->open($staff, $staff->id, 200);
        $youssef = [$player->name, $player->phone];
        $sara = ['سارة محمود', '+12025550104'];
        $omar = ['عمر علي', '+12025550105'];
        $salma = ['سلمى طارق', '+12025550106'];
        $khaled = ['خالد سامي', '+12025550107'];

        // Offset in venue days, pitch, consecutive starts, customer, cash paid at reception.
        $visits = [
            [1, $football, ['16:00', '17:00'], $youssef, 150],
            [1, $football, ['19:00'], $omar, 350],
            [1, $padel, ['19:00'], $sara, 450],
            [1, $tennis, ['09:00'], $salma, 0],
            [2, $padel, ['11:30', '13:00'], $khaled, 200],
            [2, $tennis, ['18:00'], $youssef, 250],
            [3, $football, ['21:00'], $omar, 100],
            [3, $padel, ['16:00'], $sara, 0],
            [4, $tennis, ['08:00'], $salma, 200],
            [5, $football, ['18:00', '19:00'], $khaled, 700],
            [5, $padel, ['17:30'], $youssef, 100],
            [6, $tennis, ['10:00'], $omar, 0],
            [7, $football, ['15:00'], $sara, 300],
            [7, $padel, ['20:30'], $salma, 150],
        ];
        $linked = [];
        $cash = (float) $shift->opening_cash;
        foreach ($visits as [$day, $pitch, $starts, [$name, $phone], $paid]) {
            $times = array_map(fn (string $time) => $time.':00', $starts);
            $slots = $pitch->slots()->where('date', $date($day))->whereIn('start_time', $times)->orderBy('start_time')->get();
            if ($slots->count() !== count($times)) {
                throw new RuntimeException('Missing demo slot; no data was saved.');
            }
            $booking = $bookings->createManualBooking($slots->first(), $name, $phone, $paid, $staff,
                notes: 'حجز تجريبي', slotIds: $slots->modelKeys());
            $this->activity($staff, 'slot.manual_book', ['booking_id' => $booking->id, 'slot_ids' => $slots->modelKeys()], $shift);
            $cash += $paid;
            if ($phone === $player->phone) {
                $linked[] = $booking->id;
            }
        }
        $expense = Expense::create([
            'tenant_id' => $club->id, 'pitch_id' => $football->id, 'shift_id' => $shift->id,
            'created_by_user_id' => $staff->id, 'amount' => 75, 'currency' => $club->currency,
            'category' => 'maintenance', 'payment_method' => 'cash', 'status' => 'recorded',
            'spent_at' => now(), 'notes' => 'صيانة شبكة المرمى - تجريبي',
        ]);
        $cash -= (float) $expense->amount;
        $shifts->close($shift, $staff, ['declared_cash' => $cash]);
        $shifts->confirm($shift, $owner, ['received_cash' => $cash]);

        $links = app(BookingLinkService::class);
        [, $token] = $links->issue($owner, $player->phone, $linked);
        $links->accept($player, $token);

        // Two owner cancellations: one without a deposit and one with a cash refund.
        $slot = $tennis->slots()->where('date', $date(2))->where('start_time', '15:00:00')->sole();
        $cancelled = $bookings->createManualBooking($slot, $sara[0], $sara[1], 0, $owner);
        $bookings->cancelBooking($cancelled, 'إلغاء تجريبي بدون عربون', $owner, false);
        $slot = $padel->slots()->where('date', $date(3))->where('start_time', '10:00:00')->sole();
        $refunded = $bookings->createManualBooking($slot, $omar[0], $omar[1], 100, $owner);
        $bookings->cancelBooking($refunded, 'إلغاء تجريبي مع رد العربون', $owner, true);
    }

    private function upcoming(User $owner, User $evening, User $admin, array $players,
        Pitch $football, Pitch $padel, Pitch $tennis, Pitch $volleyball): void
    {
        $today = VenueTime::now($owner->tenant);
        $date = fn (int $days) => $today->copy()->addDays($days)->toDateString();
        $bookings = app(BookingService::class);
        $shift = app(ShiftService::class)->open($evening, $evening->id, 150);
        $original = $this->slot($football, $date(4), '15:00');
        $booking = $bookings->createManualBooking($original, 'محمد أشرف', '+12025550120', 120, $evening);
        $this->activity($evening, 'slot.manual_book', ['booking_id' => $booking->id, 'slot_ids' => [$original->id]], $shift);
        $new = $this->slot($football, $date(4), '18:00');
        app(BookingMoveService::class)->move($owner, $booking, [
            'slot_ids' => [$new->id], 'expected_total' => 350, 'reason' => 'نقل الحجز لفترة مسائية',
        ]);
        $this->activity($owner, 'bookings.move', [
            'booking_id' => $booking->id, 'previous_pitch_id' => $football->id, 'previous_slot_ids' => [$original->id],
            'pitch_id' => $football->id, 'slot_ids' => [$new->id], 'refund_ids' => [],
        ]);
        $inventory = app(PitchSlotService::class);
        foreach (['blocked_online', 'blocked_manual', 'blocked_all'] as $index => $status) {
            $inventory->updateSlotStatus($this->slot($tennis, $date(1), (12 + $index).':00'), $status);
        }

        $this->online($this->slot($football, $date(2), '18:00'), $players[0], $admin, 'UPCOMING');
        $this->online($this->slot($volleyball, $date(2), '13:00'), $players[1], $admin, 'COAST');
        $this->online($this->slot($padel, $date(3), '19:00'), $players[2], $admin, 'REJECTED', 'reject');
        $payments = app(BookingPaymentService::class);
        foreach ([4, 5] as $day) {
            $booking = $this->online($this->slot($tennis, $date($day), '16:00'), $players[3], $admin, 'CANCEL-'.$day);
            $payments->cancel($booking, $players[3], 'اعتذار العميل - تجريبي');
            if ($day === 4) {
                $payments->review($booking->payments()->where('payment_type', 'refund')->sole(), $admin, 'DEMO-REFUND-04');
            }
        }
        // An ordinary payment awaiting review; normal checkout expiry still applies.
        $this->online($this->slot($padel, $date(2), '20:30'), $players[0], $admin, 'REVIEW', 'pending');
    }

    private function wallet(User $owner, User $admin): void
    {
        $accounts = app(PayoutAccountService::class);
        $details = ['method' => 'instapay', 'beneficiary_name' => 'تجريبي - لا تحول أموالًا'];
        $approved = $accounts->review($accounts->submit($owner, $details + ['instapay_address' => 'demo-only@example.test']), $admin);
        $accounts->submit($owner, $details + ['instapay_address' => 'demo-pending@example.test']);
        $other = $accounts->submit($owner, $details + ['instapay_address' => 'demo-rejected@example.test']);
        $accounts->review($other, $admin, 'بيانات الحساب غير مطابقة - تجريبي');

        // These methods only post ledger entries. No payment gateway or real destination is used.
        $wallet = app(WalletService::class);
        $paid = $wallet->requestPayout($owner, '400', 'demo-paid', $approved->id);
        $wallet->review($paid, $admin, 'DEMO-PAID-01', null);
        $rejected = $wallet->requestPayout($owner, '120', 'demo-rejected', $approved->id);
        $wallet->review($rejected, $admin, null, 'طلب مكرر - تجريبي');
        $pending = $wallet->requestPayout($owner, '250', 'demo-pending', $approved->id);
        $this->activity($owner, 'wallet.store', ['payout_id' => $pending->id, 'payout_account_id' => $approved->id]);
    }

    private function media(array &$files, Tenant $club, Tenant $coast, array $pitches): void
    {
        foreach ([$club, $coast] as $index => $venue) {
            $this->attach($files, $venue, 'logo', $index);
            $this->attach($files, $venue, 'images', $index);
        }
        foreach ($pitches as $index => $pitch) {
            $this->attach($files, $pitch, 'images', $index);
        }
    }

    /** Small self-contained pitch illustrations, without Faker, GD or downloads. */
    private function attach(array &$files, Tenant|Pitch $model, string $collection, int $index): void
    {
        $colors = ['117358', '205A98', 'B35732', '7850A3', 'B7802C'];
        $color = hex2bin($colors[$index]);
        $logo = $collection === 'logo';
        $w = $logo ? 160 : 320;
        $h = 160;
        $rows = '';
        for ($y = 0; $y < $h; $y++) {
            $rows .= "\0";
            for ($x = 0; $x < $w; $x++) {
                $dx = abs($x - $w / 2);
                $dy = abs($y - $h / 2);
                $radius = $dx * $dx + $dy * $dy;
                $line = $logo
                    ? ($radius < 225 || ($radius >= 2025 && $radius < 2500) || ($dx < 4 && $dy < 46))
                    : ($dx <= 146 && $dy <= 66 && ($dx >= 144 || $dy >= 64 || $dx <= 1
                        || ($radius >= 400 && $radius < 484) || ($dy <= 32 && $dx >= 112 && ($dx <= 114 || $dy >= 30))));
                $rows .= $line ? "\xf2\xfa\xed" : $color;
            }
        }
        $chunk = fn ($type, $data) => pack('N', strlen($data)).$type.$data.pack('N', crc32($type.$data));
        $png = "\x89PNG\r\n\x1a\n".$chunk('IHDR', pack('NNCCCCC', $w, $h, 8, 2, 0, 0, 0))
            .$chunk('IDAT', gzcompress($rows)).$chunk('IEND', '');
        $media = $model->addMediaFromString($png)->usingFileName('demo-'.bin2hex(random_bytes(8)).'.png')
            ->toMediaCollection($collection, 'public');
        $files[] = $media->getPathRelativeToRoot();
    }
}
