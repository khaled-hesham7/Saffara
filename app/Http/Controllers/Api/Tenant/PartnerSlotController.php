<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Requests\Partner\CancelBookingRequest;
use App\Http\Requests\Partner\ManualBookRequest;
use App\Http\Requests\Partner\SlotIndexRequest;
use App\Http\Requests\Partner\ToggleBlockDayRequest;
use App\Http\Requests\Partner\ToggleBlockSlotRequest;
use App\Http\Requests\Partner\UpdateSlotPriceRequest;
use App\Http\Resources\BookingResource;
use App\Http\Resources\PitchSlotResource;
use App\Models\Pitch;
use App\Models\PitchPricingRule;
use App\Models\PitchSlot;
use App\Services\BookingService;
use App\Support\VenueTime;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class PartnerSlotController extends Controller
{
    public function __construct(private BookingService $bookingService)
    {
    }

    private function ensureWithinHorizon(Pitch $pitch, string $date): void
    {
        if ($date > VenueTime::lastBookableDate($pitch->tenant)->toDateString()) {
            throw ValidationException::withMessages(['date' => 'الفترة المتاحة 60 يومًا شاملة يوم التشغيل الحالي.']);
        }
    }

    /**
     * عرض جدول الساعات لملعب محدد في تاريخ معين
     * GET /api/v1/partner/pitches/{pitch}/slots?date=YYYY-MM-DD
     */
    public function index(SlotIndexRequest $request, Pitch $pitch): JsonResponse
    {
        $this->authorizeTenantPitch($request, $pitch);

        $today = VenueTime::now($pitch->tenant)->startOfDay();
        $selectedDate = $request->validated('date') ?? $today->toDateString();
        $this->ensureWithinHorizon($pitch, $selectedDate);
        $day = VenueTime::date($selectedDate, $pitch->tenant);

        $slots = PitchSlot::with([
            'booking' => fn ($query) => $query->with('user')->withAttendanceTimes(),
            'recurringSchedule',
        ])
            ->where('pitch_id', $pitch->id)
            ->where('date', $selectedDate)
            ->inOperatingOrder($pitch)
            ->get();
        $slots->each->setRelation('pitch', $pitch);

        // إحصائيات سريعة لليوم
        $stats = [
            'total_slots'     => $slots->count(),
            'available_slots' => $slots->where('status', 'available')->whereNull('booking')->reject->isLocked()->count(),
            'booked_slots'    => $slots->where('status', 'booked')->count(),
            'recurring_slots' => $slots->where('is_recurring', true)->count(),
            'blocked_slots'   => $slots->whereIn('status', ['blocked_all', 'blocked_online', 'blocked_manual'])->count(),
        ];
        if ($request->user()->hasRole('tenant_owner') || $request->user()->can('reports.financial_view')) {
            $stats += $this->bookingService->dailyFinancialStats($pitch, $selectedDate, $slots);
        }

        return response()->json([
            'success' => true,
            'data'    => [
                'pitch' => [
                    'id'   => $pitch->id,
                    'name' => $pitch->name,
                    'slot_duration_minutes' => $pitch->slot_duration_minutes ?? 60,
                    'schedule' => $pitch->scheduleSummary($day),
                ],
                'date'  => $selectedDate,
                'operating_hours' => $pitch->hoursForDate($day),
                'currency' => $pitch->tenant->currency,
                'timezone' => VenueTime::timezone($pitch->tenant),
                'stats' => $stats,
                'slots' => PitchSlotResource::collection($slots),
            ],
        ]);
    }

    /**
     * قفل أو فتح ساعة معينة يدوياً (أونلاين فقط أو بالكامل)
     * PATCH /api/v1/partner/slots/{slot}/toggle-block
     */
    public function toggleBlockSlot(ToggleBlockSlotRequest $request, PitchSlot $slot): JsonResponse
    {
        $this->authorizeTenantSlot($request, $slot);

        return DB::transaction(function () use ($request, $slot) {
            $pitch = Pitch::whereKey($slot->pitch_id)->lockForUpdate()->firstOrFail();
            $slot = PitchSlot::whereKey($slot->id)->lockForUpdate()->firstOrFail();
            $this->ensureWithinHorizon($pitch, $slot->date->toDateString());

            if ($slot->startsAt($pitch)->lte(now())) {
                return response()->json([
                    'success' => false,
                    'message' => 'لا يمكن تعديل فترة بدأت بالفعل.',
                ], 422);
            }

            if ($slot->status === 'booked' || $slot->isLocked() || $slot->booking()->exists()) {
                return response()->json([
                    'success' => false,
                    'message' => 'لا يمكن تعديل هذه الفترة لأنها محجوزة أو قيد الدفع.',
                ], 422);
            }

            $blockType = $request->input('block_type');

            // تحديد الحالة الجديدة
            if ($blockType === 'unblock') {
                $newStatus = 'available';
            } elseif ($blockType === 'online') {
                $newStatus = 'blocked_online';
            } elseif ($blockType === 'all') {
                $newStatus = 'blocked_all';
            } else {
                // تبديل تلقائي لو لم يحدد: إذا كانت مقفولة نفتحها، وإذا كانت متاحة نقفلها بالكامل
                $isBlocked = in_array($slot->status, ['blocked_all', 'blocked_online', 'blocked_manual']);
                $newStatus = $isBlocked ? 'available' : 'blocked_all';
            }

            $changed = PitchSlot::whereKey($slot->id)->where('status', $slot->status)->update([
                'status'            => $newStatus,
                'locked_by_user_id' => null,
                'locked_until'      => null,
            ]);
            if (!$changed && $slot->refresh()->status !== $newStatus) {
                return response()->json(['success' => false, 'message' => 'تغيّرت حالة الفترة. حدّث الجدول وحاول مرة أخرى.'], 422);
            }

            $statusMessages = [
                'available'      => 'تم فتح الفترة وأصبحت متاحة للحجز (أونلاين ويدوي).',
                'blocked_online' => 'تم إغلاق الفترة من الحجز الأونلاين فقط (ما زالت متاحة للحجز اليدوي بالملعب).',
                'blocked_all'    => 'تم إغلاق الفترة بالكامل (أونلاين ويدوي).',
            ];

            return response()->json([
                'success' => true,
                'message' => $statusMessages[$newStatus] ?? 'تم تحديث حالة الفترة بنجاح.',
                'data'    => new PitchSlotResource($slot->fresh()),
            ]);
        }, 3);
    }

    /**
     * قفل أو فتح يوم كامل للملعب بضغطة زر واحدة (أونلاين فقط أو بالكامل)
     * POST /api/v1/partner/pitches/{pitch}/slots/toggle-day
     */
    public function toggleBlockDay(ToggleBlockDayRequest $request, Pitch $pitch): JsonResponse
    {
        $this->authorizeTenantPitch($request, $pitch);

        return DB::transaction(function () use ($request, $pitch) {
            $pitch = Pitch::whereKey($pitch->id)->lockForUpdate()->firstOrFail();

            $targetDate = $request->date;
            $action     = $request->action;
            $blockType  = $request->input('block_type', 'all');
            $carbonDate = VenueTime::date($targetDate, $pitch->tenant);
            $today = VenueTime::now($pitch->tenant)->startOfDay();

            // منع التعامل مع تواريخ في الماضي
            if ($carbonDate->lt($today) && (!$carbonDate->isSameDay($today->copy()->subDay()) || !$pitch->hasUpcomingSlots($carbonDate))) {
                return response()->json([
                    'success' => false,
                    'message' => 'لا يمكن التحكم في أيام سابقة.',
                ], 422);
            }

            $this->ensureWithinHorizon($pitch, $targetDate);

            $upcoming = $pitch->slots()->where('date', $targetDate)->upcoming($pitch->tenant)
                ->where(fn ($query) => $query->whereNull('locked_until')->orWhere('locked_until', '<=', now()));

            $newStatus = $action === 'unblock' ? 'available' : ($blockType === 'online' ? 'blocked_online' : 'blocked_all');
            if ($action === 'block') {
                // نغلق كل الفترات غير المحجوزة
                $affected = (clone $upcoming)
                    ->where('status', '!=', 'booked')
                    ->whereDoesntHave('bookings', fn ($bookings) => $bookings->where('status', 'pending_payment'))
                    ->update([
                        'status'            => $newStatus,
                        'locked_by_user_id' => null,
                        'locked_until'      => null,
                    ]);

                $bookedCount = (clone $upcoming)->where('status', 'booked')->count();

                $typeLabel = $blockType === 'online' ? 'من الحجز الأونلاين فقط' : 'بالكامل (أونلاين ويدوي)';
                $message = "تم إغلاق الفترات المتبقية ليوم التشغيل ({$targetDate}) {$typeLabel}.";
                if ($bookedCount > 0) {
                    $message .= " تنبيه: يوجد {$bookedCount} فترة محجوزة مسبقاً لم يتم إلغاؤها.";
                }
            } else {
                // فتح كل الفترات المغلقة وجعلها متاحة
                $affected = (clone $upcoming)
                    ->whereIn('status', ['blocked_all', 'blocked_online', 'blocked_manual'])
                    ->whereDoesntHave('bookings', fn ($bookings) => $bookings->where('status', 'pending_payment'))
                    ->update([
                        'status'            => 'available',
                        'locked_by_user_id' => null,
                        'locked_until'      => null,
                    ]);

                $message = "تم فتح الفترات المتبقية ليوم التشغيل ({$targetDate}).";
            }

            // A whole-day decision also controls what happens if a booking is
            // released later. It never cancels that booking or a checkout lock.
            (clone $upcoming)->where('status', 'booked')->update([
                'status_before_booking' => $newStatus,
            ]);

            return response()->json([
                'success'        => true,
                'message'        => $message,
                'affected_slots' => $affected,
            ]);
        }, 3);
    }

    /**
     * تسجيل حجز كاش/يدوي سريع من أرض الملعب
     * POST /api/v1/partner/slots/{slot}/manual-book
     */
    public function manualBook(ManualBookRequest $request, PitchSlot $slot): JsonResponse
    {
        $this->authorizeTenantSlot($request, $slot);

        $booking = $this->bookingService->createManualBooking(
            $slot,
            $request->validated('customer_name'),
            $request->validated('customer_phone'),
            $request->validated('deposit_amount'),
            $request->user(),
            notes: $request->validated('notes'),
            slotIds: $request->validated('slot_ids'),
        );

        return response()->json([
            'success' => true,
            'message' => 'تم تسجيل الحجز اليدوي لكل الفترات المختارة.',
            'data'    => [
                'booking' => new BookingResource($booking),
                'payment_id' => $booking->paid_amount > 0
                    ? $booking->payments()->where('created_by_user_id', $request->user()->id)->oldest('id')->value('id')
                    : null,
                'slot'    => new PitchSlotResource($slot->fresh(['booking'])->setRelation('pitch', $slot->pitch)),
            ],
        ], 201);
    }

    /**
     * تعديل سعر ساعة بعينها (مع إمكانية تثبيت السعر لهذه الساعة في كل الأسابيع القادمة)
     * PATCH /api/v1/partner/slots/{slot}/update-price
     */
    public function updatePrice(UpdateSlotPriceRequest $request, PitchSlot $slot): JsonResponse
    {
        $this->authorizeTenantSlot($request, $slot);

        $manualPrice = (float) $request->manual_price;
        $onlinePrice = $request->filled('online_price') ? (float) $request->online_price : $manualPrice;
        $applyToFuture = $request->boolean('apply_to_future');

        return DB::transaction(function () use ($slot, $manualPrice, $onlinePrice, $applyToFuture) {
            $pitch = Pitch::whereKey($slot->pitch_id)->lockForUpdate()->firstOrFail();
            $slot = PitchSlot::whereKey($slot->id)->lockForUpdate()->firstOrFail();
            $this->ensureWithinHorizon($pitch, $slot->date->toDateString());

            if ($slot->isLocked() || $slot->startsAt($pitch)->lte(now())) {
                return response()->json(['success' => false, 'message' => 'لا يمكن تعديل سعر فترة بدأت أو قيد الدفع.'], 422);
            }

            if ($slot->bookings()->where('status', '!=', 'cancelled')->exists()) {
                return response()->json(['success' => false, 'message' => 'لا يمكن تعديل سعر فترة لها حجز فردي قائم.'], 422);
            }

            // 1. تحديث سعر هذه الساعة تحديداً
            $slot->manual_price = $manualPrice;
            $slot->online_price = $onlinePrice;
            $slot->is_price_override = !$applyToFuture;
            if ($slot->is_recurring) {
                $slot->manual_price_before_recurring = $manualPrice;
            }
            $slot->save();

            if ($applyToFuture) {
                $dayOfWeek = Carbon::parse($slot->date)->dayOfWeek;

                // 2. تحديث كل الساعات المستقبلية لنفس الملعب ويوم الأسبوع ونفس التوقيت (غير المحجوزة)
                $future = PitchSlot::where('pitch_id', $slot->pitch_id)
                    ->whereBetween('date', [$slot->date->toDateString(), VenueTime::lastBookableDate($pitch->tenant)->toDateString()])
                    ->where(fn ($query) => $query->whereNull('locked_until')->orWhere('locked_until', '<=', now()))
                    ->forWeekday($dayOfWeek)
                    ->where('start_time', $slot->start_time)
                    ->whereDoesntHave('bookings', fn ($bookings) => $bookings->where('status', '!=', 'cancelled'));

                (clone $future)
                    ->where('status', '!=', 'booked')
                    ->where('is_recurring', false)
                    ->update([
                        'manual_price' => $manualPrice,
                        'online_price' => $onlinePrice,
                        'is_price_override' => false,
                    ]);

                // 3. إنشاء أو تحديث قاعدة تسعير مخصصة (PitchPricingRule) لتطبق تلقائياً على كل الساعات المستقبلية للأبد
                PitchPricingRule::updateOrCreate([
                    'pitch_id'    => $slot->pitch_id,
                    'day_of_week' => $dayOfWeek,
                    'start_time'  => $slot->start_time,
                    'end_time'    => $slot->end_time,
                ], [
                    'name'                  => "تثبيت سعر ساعة " . substr($slot->start_time, 0, 5),
                    'manual_price_per_hour' => $manualPrice,
                    'online_price_per_hour' => $onlinePrice,
                    'status'                => 'active',
                ]);

                // Multiple customers may hold this weekday in non-overlapping ranges.
                $schedules = $pitch->recurringSchedules()
                    ->where('day_of_week', $dayOfWeek)
                    ->where('start_time', $slot->start_time)
                    ->where('status', 'active')
                    ->where(fn ($query) => $query->whereNull('end_date')
                        ->orWhere('end_date', '>=', $slot->date->toDateString()));
                $schedules->update(['agreed_price' => $manualPrice]);
                $future->whereIn('recurring_schedule_id', $schedules->select('id'))
                    ->update([
                        'manual_price' => $manualPrice,
                        'online_price' => $onlinePrice,
                        'is_price_override' => false,
                        'manual_price_before_recurring' => $manualPrice,
                    ]);

                $message = 'تم تحديث سعر هذه الساعة وتثبيته لنفس الموعد في كل الأسابيع القادمة بنجاح.';
            } else {
                $message = 'تم تحديث سعر هذه الساعة لهذا اليوم بنجاح.';
            }

            return response()->json([
                'success' => true,
                'message' => $message,
                'data'    => new PitchSlotResource($slot->fresh(['booking'])),
            ]);
        }, 3);
    }

    /**
     * إلغاء حجز قائم لفترة زمنية محددة وإعادة فتح الفترة للحجز مجدداً
     * POST /api/v1/partner/slots/{slot}/cancel-booking
     */
    public function cancelBooking(CancelBookingRequest $request, PitchSlot $slot): JsonResponse
    {
        $this->authorizeTenantPitch($request, $slot->pitch()->withTrashed()->firstOrFail());

        return DB::transaction(function () use ($request, $slot) {
            $pitch = Pitch::withTrashed()->whereKey($slot->pitch_id)->lockForUpdate()->firstOrFail();
            $slot = PitchSlot::whereKey($slot->id)->lockForUpdate()->firstOrFail();

            $booking = $slot->booking;
            if (!$booking || $booking->status !== 'confirmed') {
                return response()->json([
                    'success' => false,
                    'message' => 'لا يوجد حجز مؤكد ونشط لهذه الفترة لإلغائه.',
                ], 422);
            }

            if ($slot->startsAt($pitch)->lte(now())) {
                return response()->json([
                    'success' => false,
                    'message' => 'لا يمكن إلغاء حجز فترة بدأت بالفعل.',
                ], 422);
            }

            $reason = $request->validated('reason') ?? 'اعتذار العميل عن الماتش';
            $refundDeposit = $request->filled('refund_deposit') ? $request->boolean('refund_deposit') : null;

            $this->bookingService->cancelBooking($booking, $reason, $request->user(), $refundDeposit);

            return response()->json([
                'success' => true,
                'message' => $pitch->trashed()
                    ? 'تم إلغاء الحجز. الملعب محذوف ولن يظهر للحجز.'
                    : 'تم إلغاء الحجز واستعادة حالة الفترة حسب إعدادات الملعب.',
                'data'    => [
                    'booking' => new BookingResource($booking->fresh()),
                    'slot'    => new PitchSlotResource($slot->fresh(['booking'])->setRelation('pitch', $pitch)),
                ],
            ]);
        }, 3);
    }

    /**
     * التحقق من أن الملعب ينتمي لنادي المستخدم الحالي
     */
    protected function authorizeTenantPitch(Request $request, Pitch $pitch): void
    {
        $tenantId = $request->user()->tenant_id;

        if (!$tenantId || (int) $pitch->tenant_id !== (int) $tenantId) {
            abort(403, 'غير مصرح لك بالوصول لهذا الملعب.');
        }
    }

    /**
     * التحقق من أن الفترة الزمنية تنتمي لنادي المستخدم الحالي
     */
    protected function authorizeTenantSlot(Request $request, PitchSlot $slot): void
    {
        $slot->loadMissing('pitch');
        abort_if(!$slot->pitch, 404);
        $this->authorizeTenantPitch($request, $slot->pitch);
    }
}
