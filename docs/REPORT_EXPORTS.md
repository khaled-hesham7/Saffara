# تنزيل تقارير النادي

التصدير متاح من مسارات التقارير الحالية نفسها. أرسل توكن الحساب في `Authorization: Bearer <token>`، واختر الصيغة في معامل `format`. المسارات أدناه تبدأ بـ `/api/v1/partner/`.

| التقرير | المسار | صلاحية الموظف |
|---|---|---|
| التحصيل، المصروفات، الأرباح، الحجوزات ونقدية الموظفين | `finance/summary` | `reports.financial_view` |
| عمليات الدفع والاسترداد المكتملة | `finance/transactions` | `reports.financial_view` |
| الإشغال والمقارنة بالفترة السابقة | `analytics/summary` | `reports.occupancy_view` |
| أوقات الذروة وأيام الأسبوع | `analytics/peak-times` | `reports.occupancy_view` |
| الإشغال ودقائق الحجز والسعة حسب اليوم والساعة | `analytics/heatmap` | `reports.occupancy_view` |
| تغير الإشغال بمرور الوقت | `analytics/trends` | `reports.occupancy_view` |
| قنوات الحجز والتثبيت الأسبوعي | `analytics/booking-types` | `reports.occupancy_view` |
| مقارنة الملاعب | `analytics/pitches` | `reports.occupancy_view` |
| الإتاحة المقبلة خلال 7 و30 و60 يومًا | `analytics/forecast` | `reports.occupancy_view` |

المالك له التقارير كلها داخل ناديه. صلاحية الإشغال لا تمنح وصولًا للبيانات المالية والعكس صحيح. لا توجد روابط عامة للملفات.

## أمثلة

```http
GET /api/v1/partner/finance/summary?period=month&format=pdf
GET /api/v1/partner/finance/transactions?date_from=2030-05-01&date_to=2030-05-31&payment_method=cash&format=xlsx
GET /api/v1/partner/analytics/trends?period=last_12_months&group_by=month&format=xlsx
GET /api/v1/partner/analytics/forecast?pitch_id=42&format=pdf
```

- بدون `format` أو مع `format=json` يبقى الرد الأصلي كما هو. استخدم `xlsx` لملف Excel و`pdf` لنسخة عربية للطباعة. أي صيغة أخرى ترجع خطأ تحقق `422`.
- عند النجاح `200` اقرأ الملف كبيانات ثنائية (Blob) واسم الملف من `Content-Disposition`. الأخطاء تظل JSON. لا تحفظ الرد في كاش عام.
- نفس فترة التقرير وفلاتره بتوقيت النادي. تصدير العمليات يشمل **كل** النتائج المطابقة، حتى عند إرسال `page` أو `per_page`. التاريخ هو وقت سداد العملية، وعمليات الاسترداد تظهر بمبلغ موجب ونوع «استرداد». ليست إيرادًا جديدًا.
- كل جدول في ورقة مستقلة في Excel. المبالغ أرقام بدقة عملة النادي. الرمز «—» يعني قيمة غير متاحة أو غير منطبقة وليس صفرًا. مثلًا عند تحديد موظف لا ننسب له الربح أو العمولة الكاملة.
- [إيصالات الحجز والتحصيل](./RECEIPTS.md) تخص حجزًا أو عملية بعينها ولا تحتاج صلاحية الاطلاع على التقرير المالي للنادي كله.

## التشغيل

ثبّت تبعيات النسخة المقفلة عبر `composer install` وطبّق الترحيلات عبر `php artisan migrate`. يحتاج التصدير امتدادات PHP المطلوبة في Composer، ومنها ZIP، ومساحة مؤقتة قابلة للكتابة. ملفات [خط DejaVu Sans](../resources/fonts/dejavu/) مضمّنة مع ترخيصها؛ تم توليد تعريفات TCPDF من الإصدار 2.37 (Regular وBold) بأداة `tc-lib-pdf-font/util/convert.php`. لا يلزم تحميل خطوط من الإنترنت وقت التصدير.
