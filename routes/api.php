<?php

use App\Http\Controllers\Api\Admin\AdminSubscriptionPaymentController;
use App\Http\Controllers\Api\Admin\AdminBookingPaymentController;
use App\Http\Controllers\Api\Admin\AdminPayoutAccountController;
use App\Http\Controllers\Api\Admin\AdminPayoutController;
use App\Http\Controllers\Api\Admin\AdminTenantApprovalController;
use App\Http\Controllers\Api\Auth\EmailOtpController;
use App\Http\Controllers\Api\Auth\LoginController;
use App\Http\Controllers\Api\Auth\RegisterController;
use App\Http\Controllers\Api\Auth\TenantRegisterController;
use App\Http\Controllers\Api\Player\PlayerBookingController;
use App\Http\Controllers\Api\Player\PlayerCheckoutController;
use App\Http\Controllers\Api\ReceiptController;
use App\Http\Controllers\Api\Tenant\PartnerActivityController;
use App\Http\Controllers\Api\Tenant\PartnerAnalyticsController;
use App\Http\Controllers\Api\Tenant\PartnerBookingController;
use App\Http\Controllers\Api\Tenant\PartnerBookingLinkController;
use App\Http\Controllers\Api\Tenant\PartnerBookingMoveController;
use App\Http\Controllers\Api\Tenant\PartnerClubController;
use App\Http\Controllers\Api\Tenant\PartnerCollectionController;
use App\Http\Controllers\Api\Tenant\PartnerCustomerController;
use App\Http\Controllers\Api\Tenant\PartnerExpenseController;
use App\Http\Controllers\Api\Tenant\PartnerFinanceController;
use App\Http\Controllers\Api\Tenant\PartnerPayoutAccountController;
use App\Http\Controllers\Api\Tenant\PartnerShiftController;
use App\Http\Controllers\Api\Tenant\PartnerStaffController;
use App\Http\Controllers\Api\Tenant\PartnerWalletController;
use App\Http\Controllers\Api\Tenant\TenantSubscriptionController;
use App\Http\Middleware\EnsureActiveAdmin;
use App\Http\Middleware\EnsureOperationalTenant;
use App\Http\Middleware\PartnerAction;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Http\Middleware\CheckAbilities;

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
        Route::post('login', [LoginController::class, 'login'])->middleware('throttle:5,1');

        // تسجيل لاعب جديد
        Route::post('register', [RegisterController::class, 'register'])->middleware('throttle:10,1,signup:');
        Route::post('registration/send-otp', [EmailOtpController::class, 'sendRegistration'])->middleware('throttle:6,1,registration-send:');
        Route::post('registration/verify-otp', [EmailOtpController::class, 'verifyRegistration'])->middleware('throttle:10,1,registration-verify:');
        Route::post('forgot-password', [EmailOtpController::class, 'forgot'])->middleware('throttle:6,1,forgot:');
        Route::post('reset-password', [EmailOtpController::class, 'reset'])->middleware('throttle:10,1,reset:');

        // تقديم طلب تسجيل منشأة جديدة (نادي/ملاعب)
        Route::post('tenant/register', [TenantRegisterController::class, 'register']);
        Route::get('tenant/markets', [TenantRegisterController::class, 'markets']);

        // المسارات المحمية بالتوكن (الملف الشخصي وتسجيل الخروج)
        Route::middleware('auth:sanctum')->group(function () {
            Route::middleware(CheckAbilities::class.':account')->group(function () {
                Route::post('email/send-otp', [EmailOtpController::class, 'send'])->middleware('throttle:6,1,email-send:');
                Route::post('email/verify', [EmailOtpController::class, 'verify'])->middleware('throttle:10,1,email-verify:');
            });
            Route::get('me', [LoginController::class, 'me'])->middleware(CheckAbilities::class.':account');
            Route::post('logout', [LoginController::class, 'logout']);
        });
    });

    // =====================================
    // 2. Tenant Subscription & Billing Routes
    // =====================================
    Route::prefix('partner/subscription')->middleware(['auth:sanctum', 'role:tenant_owner|tenant_staff', PartnerAction::class])->group(function () {
        Route::get('/', [TenantSubscriptionController::class, 'show'])
            ->middleware('role_or_permission:tenant_owner|subscription.view|subscription.pay');
        Route::post('pay', [TenantSubscriptionController::class, 'pay'])
            ->middleware('role_or_permission:tenant_owner|subscription.pay');
    });

    // =====================================
    // 3. Partner Pitch Management Routes (CRUD)
    // =====================================
    $partner = ['auth:sanctum', 'role:tenant_owner|tenant_staff', EnsureOperationalTenant::class, PartnerAction::class];
    Route::prefix('partner/pitches')->middleware($partner)->group(function () {
        Route::get('/', [\App\Http\Controllers\Api\Tenant\PartnerPitchController::class, 'index'])
            ->middleware('role_or_permission:tenant_owner|pitches.view|pitches.manage');
        Route::post('/', [\App\Http\Controllers\Api\Tenant\PartnerPitchController::class, 'store'])
            ->middleware('role_or_permission:tenant_owner|pitches.create|pitches.manage');
        Route::get('{pitch}', [\App\Http\Controllers\Api\Tenant\PartnerPitchController::class, 'show'])
            ->middleware('role_or_permission:tenant_owner|pitches.view|pitches.manage');
        Route::post('{pitch}', [\App\Http\Controllers\Api\Tenant\PartnerPitchController::class, 'update']) // POST to support multipart/form-data with media files
            ->middleware('role_or_permission:tenant_owner|pitches.update|pitches.manage');
        Route::patch('{pitch}/toggle-status', [\App\Http\Controllers\Api\Tenant\PartnerPitchController::class, 'toggleStatus'])
            ->middleware('role_or_permission:tenant_owner|pitches.toggle_status|pitches.manage');
        Route::delete('{pitch}', [\App\Http\Controllers\Api\Tenant\PartnerPitchController::class, 'destroy'])
            ->middleware('role_or_permission:tenant_owner|pitches.delete|pitches.manage');

        // جدول الساعات والتحكم في اليوم
        Route::get('{pitch}/slots', [\App\Http\Controllers\Api\Tenant\PartnerSlotController::class, 'index'])
            ->middleware('role_or_permission:tenant_owner|slots.view');
        Route::post('{pitch}/slots/toggle-day', [\App\Http\Controllers\Api\Tenant\PartnerSlotController::class, 'toggleBlockDay'])
            ->middleware('role_or_permission:tenant_owner|slots.toggle_day');
    });

    // =====================================
    // 4. Partner Slot Actions (Single Slot Block & Manual Booking)
    // =====================================
    Route::prefix('partner/slots')->middleware($partner)->group(function () {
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

    Route::prefix('partner')->middleware($partner)->group(function () {
        Route::get('club', [PartnerClubController::class, 'show'])
            ->middleware('role_or_permission:tenant_owner|club.view|club.update');
        Route::match(['post', 'put', 'patch'], 'club', [PartnerClubController::class, 'update'])
            ->middleware('role_or_permission:tenant_owner|club.update');
        Route::middleware('role_or_permission:tenant_owner|customers.view')->group(function () {
            Route::get('customers', [PartnerCustomerController::class, 'index']);
            Route::get('customers/lookup', [PartnerCustomerController::class, 'lookup'])
                ->middleware('throttle:90,1,customer-lookup:');
            Route::get('customers/history', [PartnerCustomerController::class, 'history']);
        });
        Route::get('activity', PartnerActivityController::class)
            ->middleware('role_or_permission:tenant_owner|activity.view');
        Route::prefix('booking-links')->middleware('role_or_permission:tenant_owner|bookings.link_player')->group(function () {
            Route::post('/', [PartnerBookingLinkController::class, 'store'])->middleware('throttle:30,1,booking-links:');
            Route::get('{id}', [PartnerBookingLinkController::class, 'show'])->whereNumber('id');


            Route::delete('{id}', [PartnerBookingLinkController::class, 'destroy'])->whereNumber('id');
        });
        Route::post('bookings/{booking}/move', PartnerBookingMoveController::class)
            ->whereNumber('booking')->middleware('role_or_permission:tenant_owner|bookings.move');
        Route::get('bookings/{booking}/receipt', [ReceiptController::class, 'partnerBooking'])
            ->whereNumber('booking')->middleware('role_or_permission:tenant_owner|bookings.view');
        Route::get('payments/{payment}/receipt', [ReceiptController::class, 'partnerPayment'])
            ->whereNumber('payment')->middleware('role_or_permission:tenant_owner|bookings.view|bookings.collect');
        Route::middleware('role_or_permission:tenant_owner|bookings.collect')->group(function () {
            Route::post('bookings/{booking}/payments', [PartnerCollectionController::class, 'collect']);
            Route::post('recurring-schedules/{recurringSchedule}/payments', [PartnerCollectionController::class, 'recurring']);
        });
        Route::prefix('analytics')->middleware('role_or_permission:tenant_owner|reports.occupancy_view')->group(function () {
            foreach (['summary', 'peak-times', 'heatmap', 'trends', 'booking-types', 'pitches', 'forecast'] as $metric) {
                Route::get($metric, PartnerAnalyticsController::class)->defaults('metric', $metric);
            }
        });
        Route::prefix('finance')->middleware('role_or_permission:tenant_owner|reports.financial_view')->group(function () {
            Route::get('summary', [PartnerFinanceController::class, 'summary']);
            Route::get('transactions', [PartnerFinanceController::class, 'transactions']);
        });
        Route::middleware('role_or_permission:tenant_owner|shifts.self|shifts.view_all')->group(function () {
            Route::get('shifts', [PartnerShiftController::class, 'index']);
            Route::get('shifts/{shift}', [PartnerShiftController::class, 'show']);
        });
        Route::middleware('role_or_permission:tenant_owner|shifts.self|shifts.manage')->group(function () {
            Route::post('shifts', [PartnerShiftController::class, 'store']);
            Route::post('shifts/{shift}/close', [PartnerShiftController::class, 'close']);
        });
        Route::post('shifts/{shift}/confirm', [PartnerShiftController::class, 'confirm'])
            ->middleware('role_or_permission:tenant_owner|shifts.confirm');
        Route::post('shifts/{shift}/force-close', [PartnerShiftController::class, 'forceClose'])
            ->middleware('role_or_permission:tenant_owner|shifts.manage');

        Route::apiResource('expenses', PartnerExpenseController::class)
            ->middlewareFor(['index', 'show'], 'role_or_permission:tenant_owner|expenses.view')
            ->middlewareFor('store', 'role_or_permission:tenant_owner|expenses.create')
            ->middlewareFor('update', 'role_or_permission:tenant_owner|expenses.update')
            ->middlewareFor('destroy', 'role_or_permission:tenant_owner|expenses.void');

        Route::middleware('role_or_permission:tenant_owner|wallet.view')->group(function () {
            Route::get('wallet', [PartnerWalletController::class, 'show']);
            Route::get('wallet/payouts', [PartnerWalletController::class, 'payouts']);
        });
        Route::post('wallet/payouts', [PartnerWalletController::class, 'store'])
            ->middleware('role_or_permission:tenant_owner|wallet.request_payout');
        Route::prefix('wallet/payout-accounts')->group(function () {
            Route::get('/', [PartnerPayoutAccountController::class, 'index'])
                ->middleware('role_or_permission:tenant_owner|wallet.manage_payout_accounts|wallet.request_payout');
            Route::middleware('role_or_permission:tenant_owner|wallet.manage_payout_accounts')->group(function () {
                Route::get('{payoutAccount}', [PartnerPayoutAccountController::class, 'show']);
                Route::post('/', [PartnerPayoutAccountController::class, 'store']);
                Route::put('{payoutAccount}', [PartnerPayoutAccountController::class, 'update']);
                Route::delete('{payoutAccount}', [PartnerPayoutAccountController::class, 'destroy']);
            });
        });
        Route::get('payment-policy', [PartnerWalletController::class, 'policy'])
            ->middleware('role_or_permission:tenant_owner|payment_policy.view');
        Route::put('payment-policy', [PartnerWalletController::class, 'updatePolicy'])
            ->middleware('role_or_permission:tenant_owner|payment_policy.update');
    });

    // =====================================
    // 5. Partner Recurring Schedules (الحجوزات الأسبوعية الثابتة)
    // =====================================

    Route::prefix('partner/recurring-schedules')->middleware($partner)->group(function () {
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
    Route::prefix('partner/staff')->middleware($partner)->group(function () {
        Route::middleware('role_or_permission:tenant_owner|staff.manage')->group(function () {
            Route::get('permissions-list', [PartnerStaffController::class, 'permissionsList']);
            Route::post('/', [PartnerStaffController::class, 'store']);
            Route::match(['put', 'patch'], '{staff}', [PartnerStaffController::class, 'update']);
            Route::patch('{staff}/toggle-status', [PartnerStaffController::class, 'toggleStatus']);
            Route::delete('{staff}', [PartnerStaffController::class, 'destroy']);
        });
        Route::middleware('role_or_permission:tenant_owner|staff.view|staff.manage')->group(function () {
            Route::get('/', [PartnerStaffController::class, 'index']);
            Route::get('{staff}', [PartnerStaffController::class, 'show']);
        });
    });

    // =====================================
    // 7. Profile Management (الملف الشخصي للمستخدم الحالي)
    // =====================================
    Route::prefix('profile')->middleware(['auth:sanctum', CheckAbilities::class.':account'])->group(function () {
        Route::get('/', [\App\Http\Controllers\Api\Profile\ProfileController::class, 'show']);
        Route::match(['put', 'patch'], '/', [\App\Http\Controllers\Api\Profile\ProfileController::class, 'update']);
        Route::put('change-password', [\App\Http\Controllers\Api\Profile\ProfileController::class, 'changePassword']);
        Route::post('avatar', [\App\Http\Controllers\Api\Profile\ProfileController::class, 'uploadAvatar']);
    });

    // =====================================
    // 8. Super Admin Approval Routes
    // =====================================
    Route::prefix('admin')->middleware(['auth:sanctum', 'role:super_admin', EnsureActiveAdmin::class])->group(function () {
        Route::get('tenants', [AdminTenantApprovalController::class, 'index']);
        Route::get('tenants/{tenant}', [AdminTenantApprovalController::class, 'show']);
        Route::post('tenants/{tenant}/approve', [AdminTenantApprovalController::class, 'approve']);
        Route::post('tenants/{tenant}/reject', [AdminTenantApprovalController::class, 'reject']);
        Route::get('subscription-payments', [AdminSubscriptionPaymentController::class, 'index']);
        Route::post('subscription-payments/{payment}/approve', [AdminSubscriptionPaymentController::class, 'approve']);
        Route::post('subscription-payments/{payment}/reject', [AdminSubscriptionPaymentController::class, 'reject']);
        Route::get('payouts', [AdminPayoutController::class, 'index']);
        Route::get('payouts/{payout}', [AdminPayoutController::class, 'show']);
        Route::post('payouts/{payout}/confirm', [AdminPayoutController::class, 'confirm']);
        Route::post('payouts/{payout}/reject', [AdminPayoutController::class, 'reject']);
        Route::get('payout-accounts', [AdminPayoutAccountController::class, 'index']);
        Route::get('payout-accounts/{payoutAccount}', [AdminPayoutAccountController::class, 'show']);
        Route::post('payout-accounts/{payoutAccount}/approve', [AdminPayoutAccountController::class, 'approve']);
        Route::post('payout-accounts/{payoutAccount}/reject', [AdminPayoutAccountController::class, 'reject']);
        Route::get('booking-payments', [AdminBookingPaymentController::class, 'index']);
        Route::post('booking-payments/{payment}/confirm', [AdminBookingPaymentController::class, 'confirm']);
        Route::post('booking-payments/{payment}/reject', [AdminBookingPaymentController::class, 'reject']);
    });

    // =====================================
    // 9. Player Exploration & Marketplace Routes (عام للمتصفحين واللاعبين)
    // =====================================
    Route::prefix('player')->group(function () {
        Route::get('explore', [\App\Http\Controllers\Api\Player\PlayerPitchExploreController::class, 'explore']);
        Route::get('explore/filters', [\App\Http\Controllers\Api\Player\PlayerPitchExploreController::class, 'filters']);
        Route::get('pitches/{pitch}', [\App\Http\Controllers\Api\Player\PlayerPitchExploreController::class, 'show']);
        Route::get('pitches/{pitch}/available-slots', [\App\Http\Controllers\Api\Player\PlayerPitchExploreController::class, 'availableSlots']);

        Route::middleware(['auth:sanctum', 'role:player'])->group(function () {
            Route::post('booking-links/accept', [PlayerBookingController::class, 'acceptLink'])
                ->middleware('throttle:10,1,accept-booking-link:');
            Route::get('slots/{slot}/quote', [PlayerCheckoutController::class, 'quote']);
            Route::post('slots/{slot}/checkout', [PlayerCheckoutController::class, 'store'])->middleware('throttle:10,1');
            Route::post('bookings/{booking}/payment', [PlayerCheckoutController::class, 'submit'])->middleware('throttle:10,1');
            Route::post('bookings/{booking}/cancel', [PlayerCheckoutController::class, 'cancel']);
            Route::get('bookings', [PlayerBookingController::class, 'index']);
            Route::get('bookings/{booking}', [PlayerBookingController::class, 'show'])->whereNumber('booking');
            Route::get('bookings/{booking}/receipt', [ReceiptController::class, 'playerBooking'])->whereNumber('booking');
            Route::get('payments/{payment}/receipt', [ReceiptController::class, 'playerPayment'])->whereNumber('payment');
        });
    });
});
