<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\Payment;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\User;
use App\Support\VenueMarkets;
use App\Support\VenueTime;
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
    public function createOnlineBooking(PitchSlot $slot, User $customer, string $paymentMethod = 'online_gateway'): Booking
    {
        return DB::transaction(function () use ($slot, $customer) {
            if (!$this->slotService->lockSlotForCheckout($slot, $customer)) {
                throw ValidationException::withMessages(['slot' => 'عذراً، هذه الفترة غير متاحة أو قيد الحجز بواسطة شخص آخر حالياً.']);
            }

            $slot->refresh();
            $pitch = $slot->pitch;
            $tenant = $pitch->tenant;

            $quote = app(OnlinePaymentPolicy::class)->quote($tenant, $slot->online_price);

            // 2. إنشاء كود الحجز المرجعي الفريد
            $bookingCode = 'MLB-' . strtoupper(Str::random(6));

            // يظل الموعد مقفلاً مؤقتاً فقط إلى أن يتم تحصيل الدفعة.
            return Booking::create([
                'booking_code'      => $bookingCode,
                'tenant_id'         => $tenant->id,
                'currency'          => $tenant->currency,
                'pitch_id'          => $pitch->id,
                'pitch_slot_id'     => $slot->id,
                'user_id'           => $customer->id,
                'booking_type'      => 'online',
                'unit_price'        => $quote['total_price'],
                'total_price'       => $quote['total_price'],
                'deposit_amount'    => $quote['deposit_amount'],
                'paid_amount'       => 0.00,
                'remaining_amount'  => $quote['total_price'],
                'commission_amount' => $quote['commission_amount'],
                'settles_at'        => $pitch->slotEndsAt($slot->date, $slot->start_time, $slot->end_time)->utc(),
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
            ->withSum(['payments as receipts' => fn ($query) => $query
                ->where('status', 'completed')->where('payment_type', '!=', 'refund')], 'amount')
            ->withSum(['payments as refunds' => fn ($query) => $query
                ->where('status', 'completed')->where('payment_type', 'refund')], 'amount')
            ->get();

        // An unbilled weekly hold is entirely outstanding, not a cash receipt.
        $value = $slots->where('status', 'booked')->where('is_recurring', true)
            ->whereNull('booking')->sum('manual_price');
        $outstanding = $value;
        $collected = $refunded = 0;
        foreach ($bookings as $booking) {
            // The manual snapshot already includes any later receipts; never add them twice.
            $collected += $booking->booking_type === 'manual'
                ? max((float) $booking->receipts, (float) $booking->paid_amount)
                : ($booking->receipts ?? $booking->paid_amount);
            $refunded += $booking->refunds ?? 0;

            if (!in_array($booking->status, ['cancelled', 'pending_payment'], true)) {
                $value += $booking->total_price;
                $outstanding += $booking->remaining_amount;
            }
        }

        $precision = VenueMarkets::precision($pitch->tenant->currency);

        return [
            'booked_value' => round($value, $precision),
            'collected_amount' => round($collected, $precision),
            'refunded_amount' => round($refunded, $precision),
            'outstanding_amount' => round($outstanding, $precision),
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
    ): Booking {
        return DB::transaction(function () use ($slot, $customerName, $customerPhone, $paidAmount, $staffUser, $paymentMethod, $notes) {
            $pitch = Pitch::whereKey($slot->pitch_id)->lockForUpdate()->firstOrFail();
            $slot = $pitch->slots()->whereKey($slot->id)->lockForUpdate()->firstOrFail();
            $tenant = $pitch->tenant;

            if (!PitchSlot::whereKey($slot->id)->bookableManually()->exists()) {
                throw ValidationException::withMessages(['slot' => 'هذه الفترة محجوزة أو غير متاحة حالياً للحجز اليدوي.']);
            }

            if ($pitch->status !== 'active' || $pitch->slotStartsAt($slot->date, $slot->start_time)->lte(now())
                || $slot->date->toDateString() > VenueTime::lastBookableDate($tenant)->toDateString()) {
                throw ValidationException::withMessages(['slot' => 'الملعب غير نشط أو الفترة خارج نطاق الحجز المتاح.']);
            }

            if (($pitch->slotGrid($slot->date)[$slot->start_time] ?? null) !== $slot->end_time) {
                throw ValidationException::withMessages(['slot' => 'هذه الفترة لا تطابق جدول تشغيل الملعب أو تتداخل مع حجز قائم.']);
            }

            // تأكيد الحجز اليدوي مستقل عن التحصيل. لا نسجل إلا المبلغ المستلم فعلاً.
            $totalPrice = (float) $slot->manual_price;
            $paidAmount ??= 0.0;
            if ($paidAmount < 0 || $paidAmount > $totalPrice) {
                throw ValidationException::withMessages(['deposit_amount' => 'مبلغ العربون يجب ألا يتجاوز سعر الحجز.']);
            }

            $remainingAmount = round($totalPrice - $paidAmount, VenueMarkets::precision($tenant->currency));

            // 1. إنشاء الحجز اليدوي (بدون عمولة منصة على المانويل)
            $booking = Booking::create([
                'booking_code'      => 'MNL-' . strtoupper(Str::random(8)),
                'tenant_id'         => $tenant->id,
                'currency'          => $tenant->currency,
                'pitch_id'          => $pitch->id,
                'pitch_slot_id'     => $slot->id,
                'user_id'           => null,
                'customer_name'     => $customerName,
                'customer_phone'    => $customerPhone,
                'notes'             => $notes,
                'booking_type'      => 'manual',
                'unit_price'        => $totalPrice,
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
                    'shift_id'           => ShiftService::openShiftId($staffUser, $tenant->id),
                    'payment_code'       => 'PAY-' . strtoupper(Str::random(6)),
                    'amount'             => $paidAmount,
                    'currency'           => $booking->currency,
                    'payment_method'     => $paymentMethod,
                    'payment_type'       => ($paidAmount >= $totalPrice) ? 'full' : 'deposit',
                    'status'             => 'completed',
                    'notes'              => 'دفعة كاش مباشرة بالملعب',
                    'paid_at'            => now(),
                ]);
            }

            // 3. تحديث حالة الفترة لـ booked
            $slot->markBooked();

            return $booking;
        }, 3);
    }

    /**
     * إلغاء حجز قائم وفحص استحقاق الاسترداد (يدعم الحجز اليدوي المباشر والأونلاين)
     */
    public function cancelBooking(Booking $booking, string $reason = 'طلب العميل الإلغاء', ?User $cancelledByUser = null, ?bool $refundDeposit = null): bool
    {
        return DB::transaction(function () use ($booking, $reason, $cancelledByUser, $refundDeposit) {
            $slot = $booking->slot()->lockForUpdate()->first();
            $booking = Booking::whereKey($booking->id)->lockForUpdate()->firstOrFail();
            if ($booking->status === 'cancelled') {
                return false;
            }

            $tenant = $booking->tenant;
            $paidAmount = (float) $booking->paid_amount;
            $cashAmount = $booking->booking_type === 'manual' ? $paidAmount : min($paidAmount, (float) $booking->payments()
                ->where('status', 'completed')->where('payment_method', 'cash')->where('payment_type', '!=', 'refund')->sum('amount'));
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
                    $pitch = $booking->pitch()->withTrashed()->first();
                    $bookingTime = $slot && $pitch ? $pitch->slotStartsAt($slot->date, $slot->start_time) : null;
                    $shouldRefund = $bookingTime !== null
                        && now()->diffInHours($bookingTime, false) >= ($tenant->cancellation_deadline_hours ?? 6);
                }
            }

            $refundNote = $paidAmount > 0 ? ' (تم الاحتفاظ بالعربون/المبلغ)' : '';
            if ($shouldRefund && $paidAmount > 0) {
                // A platform deposit and a cash balance must return through their own channels.
                $onlineAmount = round($paidAmount - $cashAmount, 3);
                $onlineMethod = $booking->payments()->where('status', 'completed')
                    ->where('payment_method', '!=', 'cash')->where('payment_type', '!=', 'refund')
                    ->value('payment_method') ?? 'online_gateway';
                $refundNote = $onlineAmount > 0 ? ' (الاسترداد الإلكتروني قيد الانتظار)' : ' (تم رد المبلغ للعميل)';
                foreach (['cash' => $cashAmount, $onlineMethod => $onlineAmount] as $method => $amount) {
                    if ($amount <= 0) {
                        continue;
                    }
                    $cash = $method === 'cash';
                    Payment::create([
                        'tenant_id'          => $tenant->id,
                        'booking_id'         => $booking->id,
                        'created_by_user_id' => $cancelledByUser?->id,
                        'shift_id'           => $cash ? ShiftService::openShiftId($cancelledByUser, $tenant->id) : null,
                        'payment_code'       => 'REF-' . Str::ulid(),
                        'amount'             => $amount,
                        'currency'           => $booking->currency ?? $tenant->currency ?? 'EGP',
                        'payment_method'     => $method,
                        'payment_type'       => 'refund',
                        'status'             => $cash ? 'completed' : 'pending',
                        'notes'              => 'استرداد مالي لإلغاء الحجز: ' . $reason,
                        'paid_at'            => $cash ? now() : null,
                    ]);
                }
            }

            // تحديث حالة الحجز لـ cancelled
            $booking->update([
                'status'              => 'cancelled',
                'remaining_amount'    => 0,
                'cancellation_reason' => $reason . $refundNote,
                'cancelled_at'        => now(),
            ]);

            // استعادة قيود الحجز والسعر الأصليين، حتى لو كان الأسبوع مدفوعاً.
            if ($slot) {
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
