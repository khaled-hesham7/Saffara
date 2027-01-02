<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\User;
use App\Services\Documents\Receipt;
use App\Support\ActionActor;
use App\Support\VenueMarkets;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class BookingService
{
    protected PitchSlotService $slotService;

    public function __construct(PitchSlotService $slotService)
    {
        $this->slotService = $slotService;
    }

    /**
     * إنشاء حجز أونلاين عبر التطبيق/الموقع بواسطة العميل
     */
    public function createOnlineBooking(PitchSlot $slot, User $customer, string $paymentMethod = 'online_gateway', ?array $slotIds = null): Booking
    {
        return DB::transaction(function () use ($slot, $customer, $slotIds) {
            $selection = BookingSelection::select($slot, $slotIds, online: true, lock: true);
            $pitch = $selection->pitch;
            $first = $selection->slots->first();
            $quote = $selection->quote(app(OnlinePaymentPolicy::class));
            $start = $first->startsAt($pitch);
            $pitch->slots()->whereKey($selection->slots->modelKeys())->update([
                'locked_by_user_id' => $customer->id,
                'locked_until' => now()->addMinutes(5)->min($start->utc()),
            ]);

            return $selection->createBooking([
                'booking_code'      => 'MLB-' . strtoupper(Str::random(8)),
                'created_by_actor'  => ActionActor::snapshot($customer, null),
                'receipt_details'   => Receipt::snapshot($pitch, $first, $customer->name),
                'user_id'           => $customer->id,
                'customer_name'     => $customer->name,
                'customer_phone'    => $customer->phone,
                'booking_type'      => 'online',
                'total_price'       => $quote['total_price'],
                'deposit_amount'    => $quote['deposit_amount'],
                'paid_amount'       => 0.00,
                'remaining_amount'  => $quote['total_price'],
                'commission_amount' => $quote['commission_amount'],
                'status'            => 'pending_payment',
            ]);
        }, 3);
    }

    /**
     * Totals follow the slot's operating day, not the transaction timestamp.
     * Include prior cancellations even if their slot was rebooked or removed.
     *
     * @param Collection<int, PitchSlot> $slots
     */
    public function dailyFinancialStats(Pitch $pitch, string $date, Collection $slots): array
    {
        $bookings = $pitch->bookings()
            ->where('tenant_id', $pitch->tenant_id)
            ->whereHas('slot', fn ($query) => $query->withTrashed()->where('date', $date))
            ->withRefundFlag()->withAttendanceTimes()
            ->withSum(['payments as receipts' => fn ($query) => $query
                ->where('status', 'completed')->where('payment_type', '!=', 'refund')], 'amount')
            ->withSum(['payments as refunds' => fn ($query) => $query
                ->where('status', 'completed')->where('payment_type', 'refund')], 'amount')
            ->get();

        $holds = $slots->where('status', 'booked')->where('is_recurring', true)->whereNull('booking');
        $collected = $refunded = 0;
        foreach ($bookings as $booking) {
            // The manual snapshot already includes any later receipts; never add them twice.
            $collected += $booking->booking_type === 'manual'
                ? max((float) $booking->receipts, (float) $booking->paid_amount)
                : ($booking->receipts ?? $booking->paid_amount);
            $refunded += $booking->refunds ?? 0;
        }

        $precision = VenueMarkets::precision($pitch->tenant->currency);

        return BookingTotals::summarize($pitch->tenant, $bookings, $holds) + [
            'collected_amount' => round($collected, $precision),
            'refunded_amount' => round($refunded, $precision),
            'day_revenue' => round($collected - $refunded, $precision),
        ];
    }

    /**
     * إنشاء حجز يدوي مباشر في الملعب بواسطة الموظف
     */
    public function createManualBooking(
        PitchSlot $slot,
        string $customerName,
        string $customerPhone,
        ?float $paidAmount = null,
        ?User $staffUser = null,
        string $paymentMethod = 'cash',
        ?string $notes = null,
        ?array $slotIds = null,
    ): Booking {
        return DB::transaction(function () use ($slot, $customerName, $customerPhone, $paidAmount, $staffUser, $paymentMethod, $notes, $slotIds) {
            $selection = BookingSelection::select($slot, $slotIds, online: false, lock: true);
            $tenant = $selection->pitch->tenant;

            // تأكيد الحجز اليدوي مستقل عن التحصيل. لا نسجل إلا المبلغ المستلم فعلاً.
            $totalPrice = $selection->total()->toFloat();
            $paidAmount ??= 0.0;
            if ($paidAmount < 0 || $paidAmount > $totalPrice) {
                throw ValidationException::withMessages(['deposit_amount' => 'مبلغ العربون يجب ألا يتجاوز سعر الحجز.']);
            }

            $remainingAmount = round($totalPrice - $paidAmount, VenueMarkets::precision($tenant->currency));
            abort_unless($staffUser && (int) $staffUser->tenant_id === (int) $tenant->id, 403);
            $shiftId = ShiftService::openShiftId($staffUser, $tenant->id);

            // 1. إنشاء الحجز اليدوي (بدون عمولة منصة على المانويل)
            $booking = $selection->createBooking([
                'booking_code'      => 'MNL-' . strtoupper(Str::random(8)),
                'created_by_actor'  => ActionActor::snapshot($staffUser, $shiftId),
                'receipt_details'   => Receipt::snapshot($selection->pitch, $selection->slots->first(), $customerName),
                'user_id'           => null,
                'customer_name'     => $customerName,
                'customer_phone'    => $customerPhone,
                'notes'             => $notes,
                'booking_type'      => 'manual',
                'total_price'       => $totalPrice,
                'deposit_amount'    => $paidAmount,
                'paid_amount'       => $paidAmount,
                'remaining_amount'  => $remainingAmount,
                'commission_amount' => 0.00,
                'status'            => 'confirmed',
            ]);

            // 2. إنشاء سجل الدفعة المالية المباشرة إن وُجد مدفوع
            if ($paidAmount > 0) {
                Payment::create([
                    'tenant_id'          => $tenant->id,
                    'booking_id'         => $booking->id,
                    'created_by_user_id' => $staffUser?->id,
                    'shift_id'           => $shiftId,
                    'payment_code'       => 'PAY-' . strtoupper(Str::random(6)),
                    'amount'             => $paidAmount,
                    'currency'           => $booking->currency,
                    'payment_method'     => $paymentMethod,
                    'payment_type'       => ($paidAmount >= $totalPrice) ? 'full' : 'deposit',
                    'status'             => 'completed',
                    'notes'              => 'دفعة كاش مباشرة بالملعب',
                    'payload'            => ['receipt_balance' => Receipt::balance($booking)],
                    'paid_at'            => now(),
                ]);
            }

            // 3. تحديث حالة الفترة لـ booked
            foreach ($selection->slots as $period) {
                $period->markBooked();
            }

            return $booking;
        }, 3);
    }

    /**
     * إلغاء حجز قائم وفحص استحقاق الاسترداد (يدعم الحجز اليدوي المباشر والأونلاين)
     */
    public function cancelBooking(Booking $booking, string $reason = 'طلب العميل الإلغاء', ?User $cancelledByUser = null, ?bool $refundDeposit = null): bool
    {
        return DB::transaction(function () use ($booking, $reason, $cancelledByUser, $refundDeposit) {
            $pitch = $booking->pitch()->withTrashed()->lockForUpdate()->firstOrFail();
            $periods = $booking->periods()->withTrashed()->where('pitch_slots.pitch_id', $pitch->id)
                ->reorder('pitch_slots.id')->lockForUpdate()->get();
            $booking = Booking::whereKey($booking->id)->lockForUpdate()->firstOrFail();
            if ($booking->status === 'cancelled') {
                return false;
            }
            $slot = $periods->find($booking->pitch_slot_id);
            abort_unless($slot && $periods->count() === $booking->period_count, 409, 'Incomplete booking.');
            if (!$slot->startsAt($pitch)->isFuture()) {
                throw ValidationException::withMessages(['slot' => 'لا يمكن إلغاء حجز بدأت أول فترة منه.']);
            }

            $tenant = $booking->tenant;
            $shiftId = null;
            if ($cancelledByUser?->hasRole(['tenant_owner', 'tenant_staff'])) {
                abort_unless((int) $cancelledByUser->tenant_id === (int) $tenant->id, 403);
                $shiftId = ShiftService::openShiftId($cancelledByUser, $tenant->id);
            }
            $paidAmount = (float) $booking->paid_amount;
            $cashAmount = $booking->booking_type === 'manual' ? $paidAmount
                : min($paidAmount, max(0, (float) $booking->cashBalance()));
            if ($booking->booking_type === 'online' && $cashAmount > 0 && $refundDeposit === null) {
                throw ValidationException::withMessages(['refund_deposit' => 'أكد رد المبلغ النقدي للعميل أو الاحتفاظ به.']);
            }

            // تحديد هل يستحق استرداد المبلغ
            if ($booking->booking_type === 'manual') {
                // للحجز اليدوي المباشر، صاحب الملعب يحدد صراحة هل يرد العربون كاش أم يصادره
                $shouldRefund = ($refundDeposit === true);
            } else {
                // للحجز الأونلاين، يتم الاعتماد على المهلة الزمنية المحددة للنادي ما لم يتم تمرير قرار صريح
                if ($refundDeposit !== null) {
                    $shouldRefund = $refundDeposit;
                } else {
                    $bookingTime = $slot->startsAt($pitch);
                    $shouldRefund = now()->diffInHours($bookingTime, false) >= ($tenant->cancellation_deadline_hours ?? 6);
                }
            }

            $refundNote = $paidAmount > 0 ? ' (تم الاحتفاظ بالعربون/المبلغ)' : '';
            if ($shouldRefund && $paidAmount > 0) {
                // A platform deposit and a cash balance must return through their own channels.
                $onlineAmount = round($paidAmount - $cashAmount, 3);
                $onlineMethod = $booking->payments()->where('status', 'completed')
                    ->where('payment_method', '!=', 'cash')->where('payment_type', '!=', 'refund')
                    ->value('payment_method') ?? 'online_gateway';
                $refundNote = match (true) {
                    $onlineAmount <= 0 => ' (تم رد المبلغ للعميل)',
                    $onlineMethod === MockBookingGateway::METHOD => ' (تم الاسترداد الإلكتروني التجريبي)',
                    default => ' (الاسترداد الإلكتروني قيد الانتظار)',
                };
                foreach (['cash' => $cashAmount, $onlineMethod => $onlineAmount] as $method => $amount) {
                    if ($amount <= 0) {
                        continue;
                    }
                    $cash = $method === 'cash';
                    $refund = Payment::create([
                        'tenant_id'          => $tenant->id,
                        'booking_id'         => $booking->id,
                        'created_by_user_id' => $cancelledByUser?->id,
                        'shift_id'           => $cash ? $shiftId : null,
                        'payment_code'       => 'REF-' . Str::ulid(),
                        'amount'             => $amount,
                        'currency'           => $booking->currency ?? $tenant->currency ?? 'EGP',
                        'payment_method'     => $method,
                        'payment_type'       => 'refund',
                        'status'             => $cash ? 'completed' : 'pending',
                        'notes'              => 'استرداد مالي لإلغاء الحجز: ' . $reason,
                        'paid_at'            => $cash ? now() : null,
                        'payload'            => $cash ? ['receipt_balance' => Receipt::cashRefundBalance($booking, (string) $amount)] : null,
                    ]);
                    MockBookingGateway::settleRefundIfMock($booking, $refund);
                }
            }

            // تحديث حالة الحجز لـ cancelled
            $booking->update([
                'status'              => 'cancelled',
                'remaining_amount'    => 0,
                'cancellation_reason' => $reason . $refundNote,
                'cancelled_by_actor'  => $cancelledByUser ? ActionActor::snapshot($cancelledByUser, $shiftId) : ActionActor::system(),
                'cancelled_at'        => now(),
            ]);

            // استعادة قيود الحجز والسعر الأصليين، حتى لو كان الأسبوع مدفوعاً.
            foreach ($periods as $slot) {
                if ($booking->recurring_schedule_id) {
                    DB::table('recurring_schedule_exceptions')->insertOrIgnore([
                        'recurring_schedule_id' => $booking->recurring_schedule_id,
                        'date' => $slot->date->toDateString(),
                    ]);
                }
                $this->slotService->releaseReservation($slot);
            }

            return true;
        });
    }
}
