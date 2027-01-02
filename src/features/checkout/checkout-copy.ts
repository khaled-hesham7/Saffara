import type { Locale } from "@/i18n/config";
import type { PlayerBookingStatus } from "./adapters/booking-adapter";

export interface CheckoutCopy {
  readonly startCheckoutCta: string;
  readonly startingCheckoutLabel: string;
  readonly holdNotice: string;
  readonly reviewChangedTitle: string;
  readonly reviewChangedBody: string;
  readonly scheduleChangedTitle: string;
  readonly scheduleChangedBody: string;
  readonly ambiguousTitle: string;
  readonly ambiguousBody: string;
  readonly checkBookingStatusCta: string;
  readonly checkingBookingStatusLabel: string;
  readonly reconcileNotFoundNotice: string;
  readonly reconcileAmbiguousNotice: string;
  readonly reconcileErrorNotice: string;
  readonly confirmedHoldTitle: string;
  readonly confirmedHoldBody: (bookingCode: string) => string;
  readonly openBookingStatusCta: string;
  readonly checkoutErrorTitle: string;
  readonly checkoutErrorMessages: Readonly<{
    forbidden_origin: string;
    unauthorized: string;
    forbidden: string;
    invalid_request: string;
    not_found: string;
    validation_error: string;
    grouped_quote_unsupported: string;
    rate_limited: string;
    config_error: string;
    upstream_error: string;
  }>;
  readonly statusPageEyebrow: string;
  readonly statusPageNeutralEyebrow: string;
  readonly statusPageTitle: string;
  readonly statusLabels: Readonly<Record<PlayerBookingStatus, string>>;
  readonly referenceLabel: string;
  readonly copyCodeLabel: string;
  readonly copiedCodeLabel: string;
  readonly copyFailedLabel: string;
  readonly pitchLabel: string;
  readonly periodsCountLabel: string;
  readonly formatPeriodsCount: (count: number) => string;
  readonly actualDateLabel: string;
  readonly operatingDateLabel: string;
  readonly endsNextDayPrefix: string;
  readonly timeLabel: string;
  readonly minutesUnit: string;
  readonly breakdownHeading: string;
  readonly totalPriceLabel: string;
  readonly depositDueLabel: string;
  readonly paidSoFarLabel: string;
  readonly remainingUnpaidLabel: string;
  readonly projectedAfterDepositNote: (depositFormatted: string, projectedFormatted: string) => string;
  readonly currencyLabel: string;
  readonly holdTimerLabel: string;
  readonly holdTimerHint: string;
  readonly holdExpiredTitle: string;
  readonly holdExpiredBody: string;
  readonly holdMissingDeadlineTitle: string;
  readonly holdMissingDeadlineBody: string;
  readonly holdVerifyingLabel: string;
  readonly refreshFailedRetryNotice: string;
  readonly unverifiedActualDateLabel: string;
  readonly paymentStepPendingNotice: string;
  readonly mismatchBannerTitle: string;
  readonly mismatchBannerBody: string;
  readonly refreshStatusButton: string;
  readonly refreshingStatusLabel: string;
  readonly backToPitchCta: string;
  readonly browsePitchesCta: string;
  readonly statusNotFoundTitle: string;
  readonly statusNotFoundBody: string;
  readonly statusUnauthorizedTitle: string;
  readonly statusUnauthorizedBody: string;
  readonly signInCta: string;
  readonly statusForbiddenTitle: string;
  readonly statusForbiddenBody: string;
  readonly statusErrorTitle: string;
  readonly statusErrorBody: string;
  readonly pendingNotConfirmedNote: string;
  readonly cancelledNoBalanceDueNote: string;
  readonly sessionChangedNotice: string;
}

const AR: CheckoutCopy = {
  startCheckoutCta: "ابدأ الحجز المؤقت",
  startingCheckoutLabel: "جاري تثبيت الحجز المؤقت...",
  holdNotice:
    "الخطوة التالية تحجز جميع الفترات المختارة مؤقتاً (حتى 5 دقائق أو بداية أول فترة، أيهما أقرب)، وتحتاج لإكمال الدفع للاستمرار.",
  reviewChangedTitle: "تغيّر السعر أو الشروط قبل تثبيت الحجز",
  reviewChangedBody:
    "لم يتم إنشاء أي حجز. راجع تفاصيل العرض المحدّث أدناه واضغط «ابدأ الحجز المؤقت» مجدداً إذا كنت موافقاً.",
  scheduleChangedTitle: "تغيّر توقيت أو تفاصيل الفترة المختارة",
  scheduleChangedBody:
    "أعاد الخادم توقيتاً أو تاريخاً مختلفاً عمّا اخترته، لذلك تم إيقاف الحجز المؤقت ولم يتم اعتماد التوقيت الجديد تلقائياً. حدّث جدول المواعيد وأعد اختيار ومراجعة الفترة.",
  ambiguousTitle: "تعذّر التأكّد من نتيجة طلب الحجز",
  ambiguousBody:
    "انقطع الاتصال أو تأخّر رد الخادم ولم نتمكّن من تأكيد ما إذا كان الحجز المؤقت قد أُنشئ. لا تُعِد المحاولة تلقائياً — استخدم التحقّق من حالة الحجز أدناه.",
  checkBookingStatusCta: "تحقّق من حالة الحجز",
  checkingBookingStatusLabel: "جاري التحقّق من حجوزاتك...",
  reconcileNotFoundNotice:
    "لم نعثر على حجز مؤقت مطابق لهذا الاختيار في الصفحات الأخيرة حتى الآن. قد يكون لم يُنشأ أو ما زال قيد المعالجة — لا تعِد الإرسال إلا بعد مراجعة المواعيد.",
  reconcileAmbiguousNotice:
    "وُجد أكثر من حجز مؤقت مطابق. يُرجى مراجعة حجوزاتك أو التواصل مع الملعب لتأكيد المرجع الصحيح.",
  reconcileErrorNotice:
    "تعذّر التحقّق من قائمة الحجوزات حالياً. تحقّق من اتصالك وأعد المحاولة.",
  confirmedHoldTitle: "تم إنشاء الحجز المؤقت",
  confirmedHoldBody: (bookingCode) =>
    `تم تسجيل الحجز المؤقت برقم ${bookingCode}. جارٍ فتح صفحة حالة الحجز — لا تضغط إعادة الإرسال.`,
  openBookingStatusCta: "عرض حالة الحجز",
  checkoutErrorTitle: "تعذّر بدء الحجز المؤقت",
  checkoutErrorMessages: {
    forbidden_origin: "تعذّر التحقق من مصدر الطلب. أعد تحميل الصفحة ثم حاول مجدداً.",
    unauthorized: "انتهت جلستك أو يلزم تسجيل الدخول بحساب لاعب مفعّل.",
    forbidden: "هذا الحساب غير مؤهّل لإنشاء حجوزات لاعبين.",
    invalid_request: "بيانات الاختيار غير صالحة — أعد اختيار الفترات من الجدول.",
    not_found: "لم يتم العثور على إحدى الفترات المختارة. حدّث المواعيد وحاول مجدداً.",
    validation_error:
      "لم نتمكّن من حجز هذه الفترات معاً (قد تكون إحدى الفترات لم تعد متاحة أو تغيّرت إعداداتها). احتفظنا باختيارك الكامل بدون حذف أي فترة — حدّث المواعيد للمراجعة.",
    grouped_quote_unsupported:
      "الخادم المتصل لا يؤكّد حجز الفترات المتعددة معاً بعد، لذا لم يتم إنشاء حجز لجزء من اختيارك.",
    rate_limited: "عدد محاولات كبير خلال وقت قصير. انتظر قليلاً ثم أعد المحاولة.",
    config_error: "خدمة الحجز المؤقت غير مفعّلة في هذه البيئة.",
    upstream_error: "حدث خطأ مؤقت من الخادم. يمكنك تحديث المواعيد أو الاتصال بالملعب.",
  },
  statusPageEyebrow: "حالة الحجز المؤقت",
  statusPageNeutralEyebrow: "حالة الحجز",
  statusPageTitle: "تفاصيل الحجز",
  statusLabels: {
    pending_payment: "في انتظار الدفع",
    confirmed: "مؤكّد",
    completed: "مكتمل",
    cancelled: "ملغى",
    no_show: "لم يحضر",
  },
  referenceLabel: "رقم الحجز",
  copyCodeLabel: "نسخ الرقم",
  copiedCodeLabel: "تم النسخ",
  copyFailedLabel: "تعذّر النسخ",
  pitchLabel: "الملعب",
  periodsCountLabel: "عدد الفترات",
  formatPeriodsCount: (count: number) => {
    if (count === 1) return "فترة واحدة";
    if (count === 2) return "فترتان متتاليتان";
    if (count >= 3 && count <= 10) return `${count} فترات متتالية`;
    return `${count} فترة متتالية`;
  },
  actualDateLabel: "تاريخ اللعب الفعلي",
  operatingDateLabel: "تاريخ وردية الملعب",
  endsNextDayPrefix: "ينتهي",
  timeLabel: "التوقيت",
  minutesUnit: "دقيقة",
  breakdownHeading: "تفاصيل الفترات المحجوزة مؤقتاً",
  totalPriceLabel: "إجمالي قيمة الحجز",
  depositDueLabel: "المبلغ المستحق عند الحجز (العربون)",
  paidSoFarLabel: "المدفوع حتى الآن",
  remainingUnpaidLabel: "المتبقي غير المدفوع",
  projectedAfterDepositNote: (depositFormatted, projectedFormatted) =>
    `بعد دفع ${depositFormatted}، يصبح المتبقي المتوقع ${projectedFormatted}.`,
  currencyLabel: "العملة",
  holdTimerLabel: "الوقت المتبقي على الحجز المؤقت",
  holdTimerHint: "المؤقّت محسوب من موعد الخادم الرسمي ولا يتجدد بإعادة تحميل الصفحة.",
  holdExpiredTitle: "انتهت مهلة الحجز المؤقت",
  holdExpiredBody:
    "انتهى الوقت المحدّد أو لا توجد مهلة سارية. تم إيقاف الانتقال للدفع وتحديث حالة الحجز من الخادم.",
  holdMissingDeadlineTitle: "مهلة الحجز غير متوفّرة أو غير صالحة",
  holdMissingDeadlineBody:
    "لم نستلم موعد انتهاء صالح لهذا الحجز المؤقت من الخادم، لذلك تم إيقاف خطوة الدفع احترازياً.",
  holdVerifyingLabel: "جاري التحقق من حالة الحجز من الخادم...",
  refreshFailedRetryNotice:
    "تعذّر تحديث حالة الحجز من الخادم حالياً. أعد المحاولة قبل أي خطوة تالية.",
  unverifiedActualDateLabel: "التاريخ الفعلي غير محدّد بدون ساعات تشغيل مؤكّدة",
  paymentStepPendingNotice:
    "تم إنشاء الحجز المؤقت بنجاح. إرسال بيانات الدفع عبر الموقع غير متاح حالياً.",
  mismatchBannerTitle: "ملاحظة: تفاصيل الحجز المنشأ تختلف عن العرض السابق",
  mismatchBannerBody:
    "تغيّرت تفاصيل أو أسعار الحجز قبل التنفيذ الفعلي. يُرجى مراجعة الأرقام الرسمية المعروضة أدناه، وقد تم إيقاف الانتقال للدفع ولن يتم إنشاء حجز بديل تلقائياً.",
  refreshStatusButton: "تحديث حالة الحجز",
  refreshingStatusLabel: "جاري تحديث الحالة...",
  backToPitchCta: "العودة لصفحة الملعب",
  browsePitchesCta: "تصفّح الملاعب",
  statusNotFoundTitle: "لم يتم العثور على الحجز",
  statusNotFoundBody: "هذا الحجز غير موجود أو لا يرتبط بحسابك الحالي.",
  statusUnauthorizedTitle: "يلزم تسجيل الدخول لعرض الحجز",
  statusUnauthorizedBody: "بيانات الحجز خاصة بحساب اللاعب. سجّل دخولك لمتابعة حالة حجزك.",
  signInCta: "تسجيل الدخول",
  statusForbiddenTitle: "هذا الحساب غير مؤهّل لعرض الحجز",
  statusForbiddenBody: "صفحة تفاصيل الحجز متاحة لحساب اللاعب المفعّل صاحب الحجز فقط.",
  statusErrorTitle: "تعذّر جلب حالة الحجز حالياً",
  statusErrorBody: "حدث خطأ أثناء الاتصال بالخادم. أعد المحاولة بعد لحظات.",
  pendingNotConfirmedNote:
    "الحجز المؤقت لا يُعدّ مؤكّداً ولم يتم تحصيل أي مبلغ بعد.",
  cancelledNoBalanceDueNote:
    "هذا الحجز ملغى — لا يوجد مبلغ متبقٍ مستحق، وتُعرض أي طلبات استرداد بشكل منفصل.",
  sessionChangedNotice: "تغيّرت حالة تسجيل الدخول — جاري تحديث بيانات الجلسة.",
};

const EN: CheckoutCopy = {
  startCheckoutCta: "Start temporary booking",
  startingCheckoutLabel: "Creating temporary hold...",
  holdNotice:
    "The next step temporarily holds all selected periods (up to 5 minutes or the first period start, whichever comes first) and requires payment to progress.",
  reviewChangedTitle: "Price or terms changed before creating the hold",
  reviewChangedBody:
    "No booking was created. Please review the updated quote below and press “Start temporary booking” again to continue.",
  scheduleChangedTitle: "Selected period schedule changed",
  scheduleChangedBody:
    "The server returned a different time or date than the period you selected, so checkout was stopped and the changed schedule was not adopted. Refresh times, re-select, and review again.",
  ambiguousTitle: "Could not confirm booking outcome",
  ambiguousBody:
    "The request timed out or dropped before confirmation. Do not automatically resubmit — use the read-only status check below to verify whether a hold was created.",
  checkBookingStatusCta: "Check booking status",
  checkingBookingStatusLabel: "Checking your recent bookings...",
  reconcileNotFoundNotice:
    "No matching pending hold was found in recent bookings yet. It may not have been created or may still be processing — refresh times before trying again.",
  reconcileAmbiguousNotice:
    "More than one matching pending hold was found. Check your bookings or contact the venue to confirm the exact reference.",
  reconcileErrorNotice:
    "Could not check recent bookings right now. Check your connection and retry.",
  confirmedHoldTitle: "Temporary hold created",
  confirmedHoldBody: (bookingCode) =>
    `Temporary booking ${bookingCode} was created. Opening the booking status page — do not resubmit.`,
  openBookingStatusCta: "Open booking status",
  checkoutErrorTitle: "Could not start temporary booking",
  checkoutErrorMessages: {
    forbidden_origin: "Request origin could not be verified. Reload the page and try again.",
    unauthorized: "Your session expired or requires an active player sign-in.",
    forbidden: "This account is not eligible to create player bookings.",
    invalid_request: "The selected periods are invalid — please pick your slots again.",
    not_found: "One of the selected periods could not be found. Refresh availability and retry.",
    validation_error:
      "These periods could not be held together (one may no longer be available or may have updated settings). Your full selection was kept intact — refresh times to review.",
    grouped_quote_unsupported:
      "The connected server does not confirm grouped multi-period holds yet, so no partial hold was created.",
    rate_limited: "Too many attempts in a short time. Please wait a moment and retry.",
    config_error: "Temporary checkout is unavailable in this environment.",
    upstream_error: "A temporary server error occurred. Refresh availability or call the venue.",
  },
  statusPageEyebrow: "Temporary booking status",
  statusPageNeutralEyebrow: "Booking status",
  statusPageTitle: "Booking details",
  statusLabels: {
    pending_payment: "Pending payment",
    confirmed: "Confirmed",
    completed: "Completed",
    cancelled: "Cancelled",
    no_show: "No show",
  },
  referenceLabel: "Booking code",
  copyCodeLabel: "Copy code",
  copiedCodeLabel: "Copied",
  copyFailedLabel: "Copy failed",
  pitchLabel: "Pitch",
  periodsCountLabel: "Periods",
  formatPeriodsCount: (count: number) =>
    count === 1 ? "1 period" : `${count} consecutive periods`,
  actualDateLabel: "Actual playing date",
  operatingDateLabel: "Venue operating date",
  endsNextDayPrefix: "Ends",
  timeLabel: "Time",
  minutesUnit: "min",
  breakdownHeading: "Held period breakdown",
  totalPriceLabel: "Total booking price",
  depositDueLabel: "Due at booking (deposit)",
  paidSoFarLabel: "Paid so far",
  remainingUnpaidLabel: "Unpaid remaining balance",
  projectedAfterDepositNote: (depositFormatted, projectedFormatted) =>
    `After paying the ${depositFormatted} deposit, the remaining balance would be ${projectedFormatted}.`,
  currencyLabel: "Currency",
  holdTimerLabel: "Temporary hold time left",
  holdTimerHint: "Calculated from the authoritative server deadline — reloading never resets this clock.",
  holdExpiredTitle: "Temporary hold expired",
  holdExpiredBody:
    "The hold deadline has passed. Payment progression is stopped and the authoritative status was refreshed from the server.",
  holdMissingDeadlineTitle: "Hold deadline unavailable or invalid",
  holdMissingDeadlineBody:
    "No valid hold expiration timestamp was returned by the server, so payment progression is paused for safety.",
  holdVerifyingLabel: "Verifying booking status with server...",
  refreshFailedRetryNotice:
    "Could not refresh the booking status from the server right now. Please retry.",
  unverifiedActualDateLabel: "Actual playing date unverified without confirmed operating hours",
  paymentStepPendingNotice:
    "Temporary hold created. Online payment submission is not available yet.",
  mismatchBannerTitle: "Created booking differs from the previously reviewed quote",
  mismatchBannerBody:
    "Amounts or period details changed before the server finalized the hold. Review the authoritative figures below — payment progression is blocked and no replacement hold was created automatically.",
  refreshStatusButton: "Refresh booking status",
  refreshingStatusLabel: "Refreshing status...",
  backToPitchCta: "Back to pitch",
  browsePitchesCta: "Browse pitches",
  statusNotFoundTitle: "Booking not found",
  statusNotFoundBody: "This booking does not exist or does not belong to your account.",
  statusUnauthorizedTitle: "Sign in required to view booking",
  statusUnauthorizedBody: "Booking details are private to the owning player account. Sign in to continue.",
  signInCta: "Sign in",
  statusForbiddenTitle: "Account not eligible to view booking",
  statusForbiddenBody: "Booking details are available to the active player account that owns the booking.",
  statusErrorTitle: "Could not load booking status",
  statusErrorBody: "A server error occurred while loading your booking. Please retry shortly.",
  pendingNotConfirmedNote:
    "A temporary hold is not confirmed and no money has been collected yet.",
  cancelledNoBalanceDueNote:
    "This booking is cancelled — no unpaid balance is due. Any refunds are shown separately.",
  sessionChangedNotice: "Session state changed — refreshing account view.",
};

export function getCheckoutCopy(locale: Locale): CheckoutCopy {
  return locale === "en" ? EN : AR;
}
