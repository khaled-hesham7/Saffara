<?php

namespace App\Http\Controllers\Api\Tenant;

use App\Http\Controllers\Controller;
use App\Http\Requests\Partner\RecurringScheduleFilterRequest;
use App\Http\Requests\Partner\StoreRecurringScheduleRequest;
use App\Http\Requests\Partner\UpdateRecurringScheduleRequest;
use App\Http\Resources\PitchSlotResource;
use App\Http\Resources\RecurringScheduleResource;
use App\Models\Pitch;
use App\Models\PitchSlot;
use App\Models\RecurringSchedule;
use App\Services\RecurringScheduleService;
use App\Support\VenueTime;
use Exception;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PartnerRecurringScheduleController extends Controller
{
    protected RecurringScheduleService $scheduleService;

    public function __construct(RecurringScheduleService $scheduleService)
    {
        $this->scheduleService = $scheduleService;
    }

    /**
     * قائمة الحجوزات الثابتة الخاصة بنادي الشريك
     * GET /api/v1/partner/recurring-schedules
     */
    public function index(RecurringScheduleFilterRequest $request): JsonResponse
    {
        $tenant = $request->user()->tenant;
        if (!$tenant) {
            return response()->json([
                'success' => false,
                'message' => 'لا توجد منشأة مرتبطة بهذا الحساب.',
            ], 403);
        }

        $query = RecurringSchedule::with(['pitch.tenant'])
            ->where('tenant_id', $tenant->id);

        if ($request->filled('pitch_id')) {
            $query->where('pitch_id', $request->pitch_id);
        }

        if ($request->filled('day_of_week')) {
            $query->where('day_of_week', $request->day_of_week);
        }

        if ($request->filled('status') && $request->status !== 'all') {
            $query->where('status', $request->status);
        }

        $schedules = $query->orderBy('day_of_week')
            ->orderBy('start_time')
            ->get();

        return response()->json([
            'success' => true,
            'data'    => RecurringScheduleResource::collection($schedules),
        ]);
    }

    /**
     * إنشاء حجز أسبوعي ثابت جديد ومستمر للأبد (أو بمدة محددة)
     * POST /api/v1/partner/recurring-schedules
     */
    public function store(StoreRecurringScheduleRequest $request): JsonResponse
    {
        $tenant = $request->user()->tenant;
        if (!$tenant) {
            return response()->json([
                'success' => false,
                'message' => 'لا توجد منشأة مرتبطة بهذا الحساب.',
            ], 403);
        }

        $pitch = Pitch::where('id', $request->pitch_id)
            ->where('tenant_id', $tenant->id)
            ->first();

        if (!$pitch) {
            return response()->json([
                'success' => false,
                'message' => 'الملعب المحدد غير موجود أو غير تابع لمنشأتك.',
            ], 404);
        }

        try {
            $schedule = $this->scheduleService->createRecurringSchedule($tenant, $pitch, $request->validated(), $request->user());

            return response()->json([
                'success' => true,
                'message' => $schedule->slots()->exists()
                    ? 'تم تثبيت الحجز الأسبوعي على الفترات المتاحة في جدول الملعب.'
                    : 'تم تسجيل التثبيت الأسبوعي وسيُطبّق عند دخول موعده في نطاق الستين يومًا.',
                'data'    => new RecurringScheduleResource($schedule->load('pitch')),
            ], 201);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 422);
        }
    }

    /**
     * تفاصيل حجز ثابت محدد
     * GET /api/v1/partner/recurring-schedules/{recurringSchedule}
     */
    public function show(Request $request, RecurringSchedule $recurringSchedule): JsonResponse
    {
        $this->authorizeTenantSchedule($request, $recurringSchedule);

        $recurringSchedule->loadMissing('pitch.tenant');
        $recurringSchedule->load(['slots' => function ($q) use ($recurringSchedule) {
            $tenant = $recurringSchedule->pitch?->tenant;
            $q->upcoming($tenant)->where('date', '<=', VenueTime::lastBookableDate($tenant)->toDateString())
                ->with(['booking' => fn ($bookings) => $bookings
                    ->where('bookings.tenant_id', $recurringSchedule->tenant_id)
                    ->where('bookings.recurring_schedule_id', $recurringSchedule->id)
                    ->withAttendanceTimes()])
                ->orderBy('date')->limit(12);
        }]);

        return response()->json([
            'success' => true,
            'data'    => new RecurringScheduleResource($recurringSchedule),
        ]);
    }

    /**
     * تعديل بيانات الحجز الثابت وتحديث الفترات المستقبلية
     * PUT/PATCH /api/v1/partner/recurring-schedules/{recurringSchedule}
     */
    public function update(UpdateRecurringScheduleRequest $request, RecurringSchedule $recurringSchedule): JsonResponse
    {
        $this->authorizeTenantSchedule($request, $recurringSchedule);

        // The edit form can also change status. It must not bypass the pause/cancel routes.
        $changes = $request->validated();
        $status = $changes['status'] ?? null;
        if ($status === $recurringSchedule->status) {
            // Don't replay a stale status if another request changes it before we acquire the lock.
            unset($changes['status']);
        } elseif ($status !== null && !$request->user()->hasRole('tenant_owner')) {
            $permission = $status === 'cancelled' ? 'recurring.cancel' : 'recurring.pause';
            abort_unless($request->user()->can($permission), 403);
        }

        try {
            $updated = $this->scheduleService->updateRecurringSchedule($recurringSchedule, $changes, $request->user());

            return response()->json([
                'success' => true,
                'message' => 'تم تحديث بيانات الحجز الثابت وتعديل الفترات المستقبلية بنجاح.',
                'data'    => new RecurringScheduleResource($updated->load('pitch')),
            ]);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 422);
        }
    }

    /**
     * إيقاف مؤقت أو استئناف الحجز الثابت
     * PATCH /api/v1/partner/recurring-schedules/{recurringSchedule}/toggle-pause
     */
    public function togglePause(Request $request, RecurringSchedule $recurringSchedule): JsonResponse
    {
        $this->authorizeTenantSchedule($request, $recurringSchedule);

        try {
            $newStatus = $this->scheduleService->togglePauseRecurringSchedule($recurringSchedule);
        } catch (Exception $e) {
            return response()->json(['success' => false, 'message' => $e->getMessage()], 422);
        }

        $message = $newStatus === 'paused'
            ? 'تم إيقاف التثبيت مؤقتًا واستعادة أسعار الفترات القادمة وقيود الحجز عليها.'
            : 'تم استئناف التثبيت الأسبوعي وفق المواعيد المتاحة.';

        return response()->json([
            'success' => true,
            'message' => $message,
            'data'    => new RecurringScheduleResource($recurringSchedule->fresh(['pitch'])),
        ]);
    }

    /**
     * إلغاء الحجز الثابت بالكامل وتحرير جميع ساعاته المستقبلية
     * DELETE /api/v1/partner/recurring-schedules/{recurringSchedule}
     */
    public function destroy(Request $request, RecurringSchedule $recurringSchedule): JsonResponse
    {
        $this->authorizeTenantSchedule($request, $recurringSchedule);

        $this->scheduleService->cancelRecurringSchedule($recurringSchedule, $request->user());

        return response()->json([
            'success' => true,
            'message' => 'تم إلغاء التثبيت واستعادة أسعار الفترات القادمة وقيود الحجز عليها.',
        ]);
    }

    /**
     * اعتذار/إلغاء أسبوع واحد فقط لحجز ثابت بتمرير التاريخ مباشرة من شاشة الحجوزات الثابتة
     * POST /api/v1/partner/recurring-schedules/{recurringSchedule}/release-date
     */
    public function releaseDate(Request $request, RecurringSchedule $recurringSchedule): JsonResponse
    {
        $this->authorizeTenantSchedule($request, $recurringSchedule);

        $request->validate([
            'date' => ['required', 'date_format:Y-m-d'],
        ], [
            'date.required'    => 'تاريخ الأسبوع المراد فتحه مطلوب.',
            'date.date_format' => 'صيغة التاريخ يجب أن تكون بتنسيق YYYY-MM-DD.',
        ]);

        try {
            $slot = $this->scheduleService->releaseRecurringByDate($recurringSchedule, $request->date);

            return response()->json([
                'success' => true,
                'message' => "تم استثناء فترة يوم ({$request->date}) من الحجز الثابت لهذا الأسبوع فقط.",
                'data'    => new PitchSlotResource($slot),
            ]);
        } catch (Exception $e) {
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 422);
        }
    }

    /**
     * التحقق من صلاحية وصول الشريك للحجز الثابت
     */
    protected function authorizeTenantSchedule(Request $request, RecurringSchedule $schedule): void
    {
        $tenantId = $request->user()->tenant_id;
        if (!$tenantId || (int) $schedule->tenant_id !== (int) $tenantId) {
            abort(403, 'غير مصرح لك بالوصول لهذا الحجز الثابت.');
        }
    }

    /**
     * التحقق من صلاحية وصول الشريك للملعب
     */
    protected function authorizeTenantPitch(Request $request, Pitch $pitch): void
    {
        $tenantId = $request->user()->tenant_id;
        if (!$tenantId || (int) $pitch->tenant_id !== (int) $tenantId) {
            abort(403, 'غير مصرح لك بالوصول لهذا الملعب.');
        }
    }
}
