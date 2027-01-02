<?php

use Illuminate\Support\Facades\Schedule;
use Illuminate\Support\Facades\DB;
use App\Support\VenueTime;

/*
|--------------------------------------------------------------------------
| Console Commands & Task Scheduler (جدولة المهام المجمّعة في الخلفية)
|--------------------------------------------------------------------------
*/

// كل منشأة تضيف يومًا عند تغيّر تاريخها المحلي، حتى لو تخطى التوقيت الصيفي منتصف الليل.
Schedule::command('slots:generate --rollover')->everyFiveMinutes()->timezone('UTC')->withoutOverlapping(15);

// 2. فك القفل المؤقت عن الفترات المنتهية المهلة أوتوماتيكياً كل دقيقة
Schedule::command('slots:release-locks')->everyMinute();

// The API checks expiry itself; this only removes stale rows.
Schedule::call(function () {
    foreach (['email_otps', 'registration_otps'] as $table) {
        DB::table($table)->where('expires_at', '<=', now())->delete();
    }
})->name('email-otps:prune')->hourly();

// مراجعة التثبيت الأسبوعي على الفترات الموجودة فقط داخل الستين يومًا.
Schedule::command('schedules:apply')->weekly()->timezone(VenueTime::timezone());
