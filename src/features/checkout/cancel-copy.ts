import type { Locale } from "@/i18n/config";

export interface CancelCopy {
  readonly openCancelCta: string;
  readonly dialogTitle: string;
  readonly effectDescription: string;
  readonly allPeriodsIrreversibleNote: string;
  readonly pendingTransferWarning: string;
  readonly keepBookingCta: string;
  readonly confirmCancelCta: string;
  readonly cancellingLabel: string;
  readonly summaryCodeLabel: string;
  readonly summaryPitchLabel: string;
  readonly summaryDatesLabel: string;
  readonly summaryPeriodsLabel: string;
  readonly summaryPaidLabel: string;
  readonly endsNextDayPrefix: string;
  readonly unverifiedDateLabel: string;
  readonly reasonLabel: string;
  readonly reasonPlaceholder: string;
  readonly reasonHint: (max: number) => string;
  readonly reasonCounter: (used: number, max: number) => string;
  readonly validationReasonTooLong: string;
  readonly validationReasonInvalid: string;
  readonly cashRestrictedTitle: string;
  readonly cashRestrictedBody: string;
  readonly timingUnknownTitle: string;
  readonly timingUnknownBody: string;
  readonly cancelledSuccessTitle: string;
  readonly cancelledSuccessBody: string;
  readonly alreadyCancelledNotice: string;
  readonly reviewChangedTitle: string;
  readonly reviewChangedBody: string;
  readonly ambiguousTitle: string;
  readonly ambiguousBody: string;
  readonly checkStatusCta: string;
  readonly startedNoticeTitle: string;
  readonly startedNoticeBody: string;
  readonly errorTitle: string;
  readonly errorMessages: Readonly<{
    forbidden_origin: string;
    unauthorized: string;
    forbidden: string;
    invalid_request: string;
    not_found: string;
    conflict: string;
    validation_error: string;
    rate_limited: string;
    config_error: string;
    upstream_error: string;
  }>;
  readonly formatPeriodsCount: (count: number) => string;
  readonly minutesUnit: string;
}

const AR: CancelCopy = {
  openCancelCta: "إلغاء الحجز",
  dialogTitle: "تأكيد إلغاء الحجز",
  effectDescription:
    "الإلغاء يشمل كل فترات الحجز. استرداد أي مبلغ مدفوع بيخضع لسياسة الملعب، وممكن ما تستردش المبلغ لو ألغيت متأخر.",
  allPeriodsIrreversibleNote:
    "سيتم إلغاء جميع الفترات المرتبطة بهذا الحجز معاً ولا يمكن التراجع عن الإلغاء.",
  pendingTransferWarning:
    "توجد مطالبة تحويل قيد المراجعة لهذا الحجز. راجع نتيجة المراجعة لاحقاً ولا تقم بإرسال تحويل آخر.",
  keepBookingCta: "احتفظ بالحجز",
  confirmCancelCta: "أكّد إلغاء الحجز",
  cancellingLabel: "جاري إلغاء الحجز...",
  summaryCodeLabel: "رقم الحجز",
  summaryPitchLabel: "الملعب",
  summaryDatesLabel: "التاريخ والوقت",
  summaryPeriodsLabel: "الفترات",
  summaryPaidLabel: "المدفوع المسجّل",
  endsNextDayPrefix: "ينتهي",
  unverifiedDateLabel: "التاريخ الفعلي غير مؤكّد بدون ساعات تشغيل موثّقة",
  reasonLabel: "سبب الإلغاء (اختياري)",
  reasonPlaceholder: "يمكنك كتابة سبب مختصر (اختياري)",
  reasonHint: (max) => `حتى ${max} حرف. يُرسل مع طلب الإلغاء فقط ولا يُحفظ في رابط الصفحة أو المتصفح.`,
  reasonCounter: (used, max) => `${used}/${max}`,
  validationReasonTooLong: "سبب الإلغاء يجب ألا يتجاوز 255 حرفاً.",
  validationReasonInvalid: "سبب الإلغاء يحتوي على رموز غير صالحة.",
  cashRestrictedTitle: "لا يمكن إلغاء هذا الحجز أونلاين",
  cashRestrictedBody:
    "تم تسجيل دفعة نقدية مكتملة على هذا الحجز. يُرجى التواصل مباشرةً مع إدارة الملعب لإتمام الإلغاء وتسوية المبلغ النقدي.",
  timingUnknownTitle: "تعذّر التأكّد من موعد بداية الحجز",
  timingUnknownBody:
    "لم تتوفّر بيانات كاملة للتوقيت الفعلي لأول فترة. حدّث حالة الحجز للتحقّق قبل الإلغاء.",
  cancelledSuccessTitle: "تم إلغاء الحجز",
  cancelledSuccessBody:
    "تم تسجيل الإلغاء من الخادم. راجع المبلغ المدفوع السابق وأي حالة استرداد منفصلة في قسم حالة المدفوعات — وجود رصيد متبقٍ صفر لا يعني اكتمال الاسترداد.",
  alreadyCancelledNotice: "تم إلغاء هذا الحجز بالفعل من الخادم.",
  reviewChangedTitle: "تغيّرت حالة أو تفاصيل الحجز",
  reviewChangedBody:
    "تم تحديث بيانات الحجز من الخادم قبل تنفيذ الإلغاء. راجع التفاصيل الجديدة وأعد التأكيد إذا كنت ما زلت ترغب في الإلغاء.",
  ambiguousTitle: "تعذّر التأكّد من نتيجة طلب الإلغاء",
  ambiguousBody:
    "انقطع الاتصال أو تأخّر رد الخادم ولم نتمكّن من تأكيد ما إذا كان الحجز قد أُلغي. لا تُعِد الإرسال تلقائياً — اضغط «تحقّق من حالة الحجز» أولاً.",
  checkStatusCta: "تحقّق من حالة الحجز",
  startedNoticeTitle: "بدأ موعد هذا الحجز بالفعل",
  startedNoticeBody:
    "بدأت أول فترة في الحجز، لذلك لم يعد الإلغاء أونلاين متاحاً. تواصل مباشرةً مع الملعب لأي استفسار.",
  errorTitle: "تعذّر إلغاء الحجز",
  errorMessages: {
    forbidden_origin: "تعذّر التحقق من مصدر الطلب. أعد تحميل الصفحة وحاول مجدداً.",
    unauthorized: "انتهت جلستك. سجّل دخولك مجدداً لمتابعة حالة الحجز.",
    forbidden: "هذا الحساب غير مؤهّل لإلغاء حجوزات اللاعبين.",
    invalid_request: "بيانات طلب الإلغاء غير صالحة.",
    not_found: "لم يتم العثور على الحجز أو لا ينتمي لحسابك.",
    conflict:
      "لا يمكن إلغاء الحجز حالياً (قد يكون بدأ بالفعل أو تغيّرت حالته). حدّث حالة الحجز للتحقّق.",
    validation_error: "تحقّق من نص سبب الإلغاء (حتى 255 حرفاً).",
    rate_limited: "محاولات كثيرة خلال وقت قصير. انتظر قليلاً ثم حدّث حالة الحجز.",
    config_error: "خدمة إلغاء الحجز غير مفعّلة في هذه البيئة.",
    upstream_error: "حدث خطأ مؤقت من الخادم. تحقّق من حالة الحجز قبل أي محاولة أخرى.",
  },
  formatPeriodsCount: (count: number) => {
    if (count === 1) return "فترة واحدة";
    if (count === 2) return "فترتان متتاليتان";
    if (count >= 3 && count <= 10) return `${count} فترات متتالية`;
    return `${count} فترة متتالية`;
  },
  minutesUnit: "دقيقة",
};

const EN: CancelCopy = {
  openCancelCta: "Cancel booking",
  dialogTitle: "Confirm booking cancellation",
  effectDescription:
    "Cancellation applies to all periods of this booking. Any refund of paid amounts depends on the venue policy, and late cancellations may not be refunded.",
  allPeriodsIrreversibleNote:
    "All periods linked to this booking will be cancelled together and this action cannot be undone.",
  pendingTransferWarning:
    "A transfer claim is currently under review for this booking. Check the review outcome later and do not send another transfer.",
  keepBookingCta: "Keep booking",
  confirmCancelCta: "Confirm cancellation",
  cancellingLabel: "Cancelling booking...",
  summaryCodeLabel: "Booking code",
  summaryPitchLabel: "Pitch",
  summaryDatesLabel: "Date & time",
  summaryPeriodsLabel: "Periods",
  summaryPaidLabel: "Recorded paid amount",
  endsNextDayPrefix: "Ends",
  unverifiedDateLabel: "Actual date unverified without confirmed operating hours",
  reasonLabel: "Cancellation reason (optional)",
  reasonPlaceholder: "Write a brief optional reason",
  reasonHint: (max) => `Up to ${max} characters. Sent only with the cancel request and never stored in URLs or browser storage.`,
  reasonCounter: (used, max) => `${used}/${max}`,
  validationReasonTooLong: "Cancellation reason must be 255 characters or fewer.",
  validationReasonInvalid: "Cancellation reason contains invalid characters.",
  cashRestrictedTitle: "Online cancellation unavailable",
  cashRestrictedBody:
    "A completed cash payment is recorded on this booking. Contact the venue directly to cancel and settle any cash amount.",
  timingUnknownTitle: "Could not verify booking start time",
  timingUnknownBody:
    "Reliable timing data for the first period is unavailable. Refresh status before cancelling.",
  cancelledSuccessTitle: "Booking cancelled",
  cancelledSuccessBody:
    "The server recorded the cancellation. Review prior paid amounts and any separate refund status in the payments section — a zero remaining balance does not mean a refund has completed.",
  alreadyCancelledNotice: "This booking is already cancelled on the server.",
  reviewChangedTitle: "Booking status or details changed",
  reviewChangedBody:
    "The booking was refreshed from the server before cancellation. Review the updated details and confirm again if you still want to cancel.",
  ambiguousTitle: "Could not confirm cancellation outcome",
  ambiguousBody:
    "The response timed out or dropped before confirmation. Do not resubmit automatically — check the booking status first.",
  checkStatusCta: "Check booking status",
  startedNoticeTitle: "This booking has already started",
  startedNoticeBody:
    "The first period has started, so online cancellation is no longer available. Contact the venue directly if you need help.",
  errorTitle: "Could not cancel booking",
  errorMessages: {
    forbidden_origin: "Request origin could not be verified. Reload and try again.",
    unauthorized: "Your session expired. Sign in again to continue.",
    forbidden: "This account is not eligible to cancel player bookings.",
    invalid_request: "Invalid cancellation request data.",
    not_found: "Booking not found or does not belong to your account.",
    conflict:
      "This booking cannot be cancelled right now (it may have already started or changed state). Refresh status to verify.",
    validation_error: "Check your cancellation reason (up to 255 characters).",
    rate_limited: "Too many attempts. Please wait briefly and refresh status.",
    config_error: "Booking cancellation is unavailable in this environment.",
    upstream_error: "A temporary server error occurred. Check booking status before retrying.",
  },
  formatPeriodsCount: (count: number) =>
    count === 1 ? "1 period" : `${count} consecutive periods`,
  minutesUnit: "min",
};

export function getCancelCopy(locale: Locale): CancelCopy {
  return locale === "en" ? EN : AR;
}
