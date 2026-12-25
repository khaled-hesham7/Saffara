<?php

use App\Http\Controllers\Api\Admin\AdminTenantApprovalController;
use App\Http\Controllers\Api\Auth\LoginController;
use App\Http\Controllers\Api\Auth\RegisterController;
use App\Http\Controllers\Api\Auth\TenantRegisterController;
use App\Http\Controllers\Api\Player\PlayerBookingController;
use App\Http\Controllers\Api\Tenant\PartnerBookingController;
use App\Http\Middleware\EnsureOperationalTenant;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API Routes - Saffara (v1)
|--------------------------------------------------------------------------
*/

Route::prefix('v1')->group(function () {

    // =====================================
    // 1. Unified Authentication Routes
    // =====================================
    Route::prefix('auth')->group(function () {
        // تسجيل الدخول الموحد للجميع (سوبر أدمن، صاحب منشأة، موظف، لاعب)
        Route::post('login', [LoginController::class, 'login']);

        // تسجيل لاعب جديد
        Route::post('register', [RegisterController::class, 'register']);

        // تقديم طلب تسجيل منشأة جديدة (نادي/ملاعب)
        Route::post('tenant/register', [TenantRegisterController::class, 'register']);
        Route::get('tenant/markets', [TenantRegisterController::class, 'markets']);

        // المسارات المحمية بالتوكن (الملف الشخصي وتسجيل الخروج)
        Route::middleware('auth:sanctum')->group(function () {
            Route::get('me', [LoginController::class, 'me']);
            Route::post('logout', [LoginController::class, 'logout']);
        });
    });

    // =====================================
    // 2. Tenant Subscription & Billing Routes
    // =====================================
    Route::prefix('partner/subscription')->middleware(['auth:sanctum', 'role:tenant_owner'])->group(function () {
        Route::get('/', [\App\Http\Controllers\Api\Tenant\TenantSubscriptionController::class, 'show']);
        Route::post('pay', [\App\Http\Controllers\Api\Tenant\TenantSubscriptionController::class, 'pay']);
    });

    // =====================================
    // 3. Partner Pitch Management Routes (CRUD)
    // =====================================
    Route::prefix('partner/pitches')->middleware(['auth:sanctum', 'role:tenant_owner|tenant_staff', EnsureOperationalTenant::class])->group(function () {
        Route::get('/', [\App\Http\Controllers\Api\Tenant\PartnerPitchController::class, 'index'])
            ->middleware('role_or_permission:tenant_owner|pitches.view|pitches.manage');
        Route::post('/', [\App\Http\Controllers\Api\Tenant\PartnerPitchController::class, 'store'])
            ->middleware('role_or_permission:tenant_owner|pitches.manage');
        Route::get('{pitch}', [\App\Http\Controllers\Api\Tenant\PartnerPitchController::class, 'show'])
            ->middleware('role_or_permission:tenant_owner|pitches.view|pitches.manage');
        Route::post('{pitch}', [\App\Http\Controllers\Api\Tenant\PartnerPitchController::class, 'update']) // POST to support multipart/form-data with media files
            ->middleware('role_or_permission:tenant_owner|pitches.manage');
        Route::patch('{pitch}/toggle-status', [\App\Http\Controllers\Api\Tenant\PartnerPitchController::class, 'toggleStatus'])
            ->middleware('role_or_permission:tenant_owner|pitches.manage');
        Route::delete('{pitch}', [\App\Http\Controllers\Api\Tenant\PartnerPitchController::class, 'destroy'])
            ->middleware('role_or_permission:tenant_owner|pitches.manage');

        // جدول الساعات والتحكم في اليوم
        Route::get('{pitch}/slots', [\App\Http\Controllers\Api\Tenant\PartnerSlotController::class, 'index'])
            ->middleware('role_or_permission:tenant_owner|slots.view');
        Route::post('{pitch}/slots/toggle-day', [\App\Http\Controllers\Api\Tenant\PartnerSlotController::class, 'toggleBlockDay'])
            ->middleware('role_or_permission:tenant_owner|slots.toggle_day');
    });

    // =====================================
    // 4. Partner Slot Actions (Single Slot Block & Manual Booking)
    // =====================================
    Route::prefix('partner/slots')->middleware(['auth:sanctum', 'role:tenant_owner|tenant_staff', EnsureOperationalTenant::class])->group(function () {
        Route::patch('{slot}/toggle-block', [\App\Http\Controllers\Api\Tenant\PartnerSlotController::class, 'toggleBlockSlot'])
            ->middleware('role_or_permission:tenant_owner|slots.toggle_status');
        Route::patch('{slot}/update-price', [\App\Http\Controllers\Api\Tenant\PartnerSlotController::class, 'updatePrice'])
            ->middleware('role_or_permission:tenant_owner|slots.update_price');
        Route::post('{slot}/manual-book', [\App\Http\Controllers\Api\Tenant\PartnerSlotController::class, 'manualBook'])
            ->middleware('role_or_permission:tenant_owner|bookings.manual_create');
        Route::post('{slot}/cancel-booking', [\App\Http\Controllers\Api\Tenant\PartnerSlotController::class, 'cancelBooking'])
            ->middleware('role_or_permission:tenant_owner|bookings.cancel');
    });

    Route::get('partner/bookings', [PartnerBookingController::class, 'index'])
        ->middleware(['auth:sanctum', 'role:tenant_owner|tenant_staff', EnsureOperationalTenant::class, 'role_or_permission:tenant_owner|bookings.view']);

    // =====================================
    // 5. Partner Recurring Schedules (الحجوزات الأسبوعية الثابتة)
    // =====================================

    Route::prefix('partner/recurring-schedules')->middleware(['auth:sanctum', 'role:tenant_owner|tenant_staff', EnsureOperationalTenant::class])->group(function () {
        Route::get('/', [\App\Http\Controllers\Api\Tenant\PartnerRecurringScheduleController::class, 'index'])
            ->middleware('role_or_permission:tenant_owner|recurring.view');
        Route::post('/', [\App\Http\Controllers\Api\Tenant\PartnerRecurringScheduleController::class, 'store'])
            ->middleware('role_or_permission:tenant_owner|recurring.create');
        Route::get('{recurringSchedule}', [\App\Http\Controllers\Api\Tenant\PartnerRecurringScheduleController::class, 'show'])
            ->middleware('role_or_permission:tenant_owner|recurring.view');
        Route::match(['put', 'patch'], '{recurringSchedule}', [\App\Http\Controllers\Api\Tenant\PartnerRecurringScheduleController::class, 'update'])
            ->middleware('role_or_permission:tenant_owner|recurring.update');
        Route::patch('{recurringSchedule}/toggle-pause', [\App\Http\Controllers\Api\Tenant\PartnerRecurringScheduleController::class, 'togglePause'])
            ->middleware('role_or_permission:tenant_owner|recurring.pause');
        Route::delete('{recurringSchedule}', [\App\Http\Controllers\Api\Tenant\PartnerRecurringScheduleController::class, 'destroy'])
            ->middleware('role_or_permission:tenant_owner|recurring.cancel');
        Route::post('{recurringSchedule}/release-date', [\App\Http\Controllers\Api\Tenant\PartnerRecurringScheduleController::class, 'releaseDate'])
            ->middleware('role_or_permission:tenant_owner|recurring.release_single');
    });

    // =====================================
    // 6. Partner Staff Management (إدارة موظفي المنشأة)
    // =====================================
    Route::prefix('partner/staff')->middleware(['auth:sanctum', 'role:tenant_owner', EnsureOperationalTenant::class])->group(function () {
        Route::get('permissions-list', [\App\Http\Controllers\Api\Tenant\PartnerStaffController::class, 'permissionsList']);
        Route::get('/', [\App\Http\Controllers\Api\Tenant\PartnerStaffController::class, 'index']);
        Route::post('/', [\App\Http\Controllers\Api\Tenant\PartnerStaffController::class, 'store']);
        Route::get('{staff}', [\App\Http\Controllers\Api\Tenant\PartnerStaffController::class, 'show']);
        Route::match(['put', 'patch'], '{staff}', [\App\Http\Controllers\Api\Tenant\PartnerStaffController::class, 'update']);
        Route::patch('{staff}/toggle-status', [\App\Http\Controllers\Api\Tenant\PartnerStaffController::class, 'toggleStatus']);
        Route::delete('{staff}', [\App\Http\Controllers\Api\Tenant\PartnerStaffController::class, 'destroy']);
    });

    // =====================================
    // 7. Profile Management (الملف الشخصي للمستخدم الحالي)
    // =====================================
    Route::prefix('profile')->middleware('auth:sanctum')->group(function () {
        Route::get('/', [\App\Http\Controllers\Api\Profile\ProfileController::class, 'show']);
        Route::match(['put', 'patch'], '/', [\App\Http\Controllers\Api\Profile\ProfileController::class, 'update']);
        Route::put('change-password', [\App\Http\Controllers\Api\Profile\ProfileController::class, 'changePassword']);
        Route::post('avatar', [\App\Http\Controllers\Api\Profile\ProfileController::class, 'uploadAvatar']);
    });

    // =====================================
    // 8. Super Admin Approval Routes
    // =====================================
    Route::prefix('admin')->middleware(['auth:sanctum', 'role:super_admin'])->group(function () {
        Route::get('tenants', [AdminTenantApprovalController::class, 'index']);
        Route::get('tenants/{tenant}', [AdminTenantApprovalController::class, 'show']);
        Route::post('tenants/{tenant}/approve', [AdminTenantApprovalController::class, 'approve']);
        Route::post('tenants/{tenant}/reject', [AdminTenantApprovalController::class, 'reject']);
    });

    // =====================================
    // 9. Player Exploration & Marketplace Routes (عام للمتصفحين واللاعبين)
    // =====================================
    Route::prefix('player')->group(function () {
        Route::get('explore', [\App\Http\Controllers\Api\Player\PlayerPitchExploreController::class, 'explore']);
        Route::get('pitches/{pitch}', [\App\Http\Controllers\Api\Player\PlayerPitchExploreController::class, 'show']);
        Route::get('pitches/{pitch}/available-slots', [\App\Http\Controllers\Api\Player\PlayerPitchExploreController::class, 'availableSlots']);

        Route::middleware(['auth:sanctum', 'role:player'])->group(function () {
            Route::get('bookings', [PlayerBookingController::class, 'index']);
            Route::get('bookings/{booking}', [PlayerBookingController::class, 'show'])->whereNumber('booking');
        });
    });
});
