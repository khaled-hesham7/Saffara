<?php

use Illuminate\Support\Facades\Schedule;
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

// مراجعة التثبيت الأسبوعي على الفترات الموجودة فقط داخل الستين يومًا.
Schedule::command('schedules:apply')->weekly()->timezone(VenueTime::timezone());
