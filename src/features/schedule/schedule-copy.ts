import type { Locale } from "@/i18n/config";
import type { PaymentDisplayState, SlotAvailabilityStatus } from "./schedule-types";

export interface ScheduleCopy {
  readonly screenTitle: string;
  readonly prototypeNoticeShort: string;
  readonly prototypeNoticeDetail: string;
  readonly pitchLabel: string;
  readonly operatingDateLabel: string;
  readonly prevDayLabel: string;
  readonly nextDayLabel: string;
  readonly todayLabel: string;
  readonly refreshLabel: string;
  readonly operatingHoursPrefix: string;
  readonly unresolvedHoursTitle: string;
  readonly unresolvedHoursBody: string;
  readonly statsTotal: string;
  readonly statsAvailable: string;
  readonly statsBooked: string;
  readonly statsRecurring: string;
  readonly statsBlocked: string;
  readonly statsBookedValue: string;
  readonly statsBookedValueHint: string;
  readonly statsOverlapNote: string;
  readonly tableCaption: string;
  readonly colTime: string;
  readonly colActualDate: string;
  readonly colStatus: string;
  readonly colCustomer: string;
  readonly colManualPrice: string;
  readonly colPayment: string;
  readonly colAction: string;
  readonly channelManualLabel: string;
  readonly channelOnlineLabel: string;
  readonly endDatePrefix: string;
  readonly midnightSeparatorPrefix: string;
  readonly lockedMarker: string;
  readonly recurringMarker: string;
  readonly restrictedField: string;
  readonly unavailableValue: string;
  readonly emptyDash: string;
  readonly manualPriceFootnote: string;
  readonly actionBook: string;
  readonly actionDetails: string;
  readonly actionViewSeries: string;
  readonly statusLabels: Record<SlotAvailabilityStatus, string>;
  readonly paymentLabels: Record<PaymentDisplayState, string>;
  readonly viewLoadingLabel: string;
  readonly viewEmptyTitle: string;
  readonly viewEmptyBody: string;
  readonly viewErrorTitle: string;
  readonly viewErrorBody: string;
  readonly viewRetryLabel: string;
  readonly viewStaleTitle: string;
  readonly viewStaleBody: string;
  readonly detailTitle: string;
  readonly detailCloseLabel: string;
  readonly detailEmptyPrompt: string;
  readonly detailOperatingDate: string;
  readonly detailActualDate: string;
  readonly detailDuration: string;
  readonly detailMinutesUnit: string;
  readonly detailBookingCode: string;
  readonly detailCustomer: string;
  readonly detailPhone: string;
  readonly detailPaid: string;
  readonly detailRemaining: string;
  readonly detailWeeklySeriesTitle: string;
  readonly detailBlockedReasonManual: string;
  readonly detailBlockedReasonAll: string;
  readonly detailBlockedReasonOnline: string;
  readonly detailLockedExplanation: string;
  readonly detailExpiredExplanation: string;
  readonly detailNoWriteNote: string;
  readonly actionCancelBooking: string;
  readonly actionToggleBlock: string;
  readonly editorTitle: string;
  readonly editorDraftOnlyWarning: string;
  readonly editorCustomerName: string;
  readonly editorCustomerPhone: string;
  readonly editorPaymentLegend: string;
  readonly editorPaymentUnpaid: string;
  readonly editorPaymentUnpaidDesc: string;
  readonly editorPaymentDeposit: string;
  readonly editorPaymentDepositDesc: string;
  readonly editorPaymentFull: string;
  readonly editorPaymentFullDesc: string;
  readonly editorDepositLabel: string;
  readonly editorDepositHint: string;
  readonly editorBalanceLabel: string;
  readonly editorPaidNowLabel: string;
  readonly editorRemainingLabel: string;
  readonly editorNotesLabel: string;
  readonly editorNotesHint: string;
  readonly editorSubmitLabel: string;
  readonly editorSubmittingLabel: string;
  readonly editorCancelLabel: string;
  readonly editorPreviewSuccessTitle: string;
  readonly editorPreviewSuccessBody: string;
  readonly conflictUnavailableTitle: string;
  readonly conflictUnavailableBody: string;
  readonly conflictPriceTitle: string;
  readonly conflictPriceBody: string;
  readonly conflictAcceptNewPrice: string;
  readonly refreshPriceChangedTitle: string;
  readonly refreshPriceChangedBody: string;
  readonly conflictLockedTitle: string;
  readonly conflictLockedBody: string;
  readonly conflictFailedTitle: string;
  readonly conflictFailedBody: string;
  readonly conflictReloadLabel: string;
  readonly conflictRetryLabel: string;
  readonly cancelDialogTitle: string;
  readonly cancelDialogBody: string;
  readonly cancelDialogConfirm: string;
  readonly cancelDialogKeep: string;
}

const AR_COPY: ScheduleCopy = {
  screenTitle: "جدول اليوم",
  prototypeNoticeShort: "نموذج أوّلي M04 · بيانات وهمية فقط",
  prototypeNoticeDetail:
    "هذا نموذج تفاعلي للمراجعة البصرية فقط (S10). لا يتم تنفيذ أي حجز فعلي أو تحصيل مالي أو اتصال بالخادم.",
  pitchLabel: "الملعب",
  operatingDateLabel: "تاريخ الوردية (تاريخ التشغيل)",
  prevDayLabel: "اليوم السابق",
  nextDayLabel: "اليوم التالي",
  todayLabel: "اليوم",
  refreshLabel: "تحديث",
  operatingHoursPrefix: "ساعات التشغيل",
  unresolvedHoursTitle: "تعذّر تحديد التاريخ الفعلي تلقائياً",
  unresolvedHoursBody:
    "ساعات الفتح والإغلاق متساوية أو غير مؤكدة لهذا الملعب. لن يتم تخمين الترحيل بعد منتصف الليل حتى تتأكد ساعات التشغيل، وتُعطّل إجراءات الحجز مؤقتاً.",
  statsTotal: "إجمالي الفترات",
  statsAvailable: "متاح",
  statsBooked: "محجوز",
  statsRecurring: "حجز أسبوعي",
  statsBlocked: "مغلق",
  statsBookedValue: "قيمة محجوزة",
  statsBookedValueHint: "قيمة الحجوزات المسجلة وليست نقداً محصّلاً بالضرورة",
  statsOverlapNote: "قد تتداخل عدّادات المحجوز والأسبوعي — لا تُجمع معاً.",
  tableCaption: "فترات وردية التشغيل مرتبة زمنياً مع التاريخ الفعلي لكل فترة",
  colTime: "الوقت",
  colActualDate: "التاريخ الفعلي",
  colStatus: "الحالة",
  colCustomer: "المجموعة / العميل",
  colManualPrice: "السعر اليدوي",
  colPayment: "الدفع",
  colAction: "الإجراء",
  channelManualLabel: "يدوي",
  channelOnlineLabel: "أونلاين",
  endDatePrefix: "النهاية",
  midnightSeparatorPrefix: "بعد منتصف الليل",
  lockedMarker: "مؤمّن مؤقتاً",
  recurringMarker: "حجز أسبوعي",
  restrictedField: "مخفي بالصلاحيات",
  unavailableValue: "غير متاح",
  emptyDash: "—",
  manualPriceFootnote:
    "السعر اليدوي هو سعر تسجيل الحجز في الملعب. راجع المبلغ المدفوع والمتبقي في تفاصيل الحجز.",
  actionBook: "تسجيل حجز",
  actionDetails: "التفاصيل",
  actionViewSeries: "عرض السلسلة",
  statusLabels: {
    available: "متاح",
    booked: "محجوز",
    blocked_online: "مغلق أونلاين فقط",
    blocked_manual: "مغلق يدوياً فقط",
    blocked_all: "مغلق بالكامل",
    expired: "منتهي",
    unknown: "حالة غير معروفة",
  },
  paymentLabels: {
    none: "—",
    paid: "مدفوع بالكامل",
    deposit: "عربون",
    unpaid: "غير مدفوع",
    unknown: "غير متاح",
  },
  viewLoadingLabel: "جاري تحميل جدول الوردية التجريبي...",
  viewEmptyTitle: "لا توجد فترات مجدولة لهذا اليوم",
  viewEmptyBody: "جرّب يوماً آخر أو بدّل الملعب لمراجعة فترات وردية متاحة.",
  viewErrorTitle: "تعذّر تحميل جدول اليوم",
  viewErrorBody: "حدث خطأ محاكى أثناء قراءة الجدول. لم تتغير بيانات العرض.",
  viewRetryLabel: "إعادة المحاولة",
  viewStaleTitle: "بيانات الجدول قد تكون قديمة",
  viewStaleBody:
    "تم تعديل إحدى الفترات من جلسة أخرى (محاكاة). يُنصح بالتحديث قبل تسجيل أي حجز جديد.",
  detailTitle: "تفاصيل الفترة",
  detailCloseLabel: "إغلاق التفاصيل",
  detailEmptyPrompt: "اختر أي فترة من الجدول لعرض تفاصيلها أو بدء مسودة حجز يدوي.",
  detailOperatingDate: "تاريخ الوردية (الخادم)",
  detailActualDate: "التاريخ الفعلي",
  detailDuration: "المدة",
  detailMinutesUnit: "دقيقة",
  detailBookingCode: "كود الحجز",
  detailCustomer: "العميل",
  detailPhone: "الهاتف",
  detailPaid: "المدفوع المسجّل",
  detailRemaining: "المتبقي",
  detailWeeklySeriesTitle: "تفاصيل السلسلة الأسبوعية (تجريبي)",
  detailBlockedReasonManual: "الحجز اليدوي مغلق لهذه الفترة.",
  detailBlockedReasonAll: "الفترة مغلقة بالكامل للقنوات اليدوية والأونلاين.",
  detailBlockedReasonOnline:
    "الأونلاين فقط مغلق — لا يزال متاحاً تسجيل حجز يدوي للمتصل.",
  detailLockedExplanation:
    "هذه الفترة مؤمّنة مؤقتاً. يُمنع تسجيل حجز جديد حتى يُرفع القفل.",
  detailExpiredExplanation: "انتهى وقت هذه الفترة ولا تقبل حجوزات جديدة.",
  detailNoWriteNote: "وضع المعاينة M04: لا يتم حفظ أي تعديلات على خادم حقيقي.",
  actionCancelBooking: "معاينة إلغاء الحجز",
  actionToggleBlock: "معاينة تغيير الإغلاق",
  editorTitle: "مسودة حجز يدوي",
  editorDraftOnlyWarning:
    "مسودة للمراجعة البصرية فقط — لن يُنشأ حجز حقيقي ولن يتم تحصيل أي مبلغ.",
  editorCustomerName: "اسم العميل",
  editorCustomerPhone: "رقم هاتف العميل",
  editorPaymentLegend: "حالة الدفع المتفق عليها (مطلوب اختيار صريح)",
  editorPaymentUnpaid: "بدون دفع الآن (0 مدفوع)",
  editorPaymentUnpaidDesc: "يسجّل المبلغ المدفوع صفراً ويبقى كامل السعر اليدوي مستحقاً.",
  editorPaymentDeposit: "عربون جزئي",
  editorPaymentDepositDesc: "أدخل مبلغ العربون بدقة عشرية ليُحسب المتبقي فوراً.",
  editorPaymentFull: "دفع كامل المبلغ",
  editorPaymentFullDesc: "يغطي كامل السعر اليدوي ويكون المتبقي صفراً.",
  editorDepositLabel: "قيمة العربون (ج.م)",
  editorDepositHint: "مثال لسعر 400: أدخل 100 ليبقى المتبقي 300.",
  editorBalanceLabel: "ملخص الحساب الدقيق (بدون تقريب عائم)",
  editorPaidNowLabel: "المدفوع المسجّل",
  editorRemainingLabel: "المتبقي",
  editorNotesLabel: "ملاحظات (اختيارية)",
  editorNotesHint: "تُتحقق محلياً فقط ولا تُحفظ في هذا النموذج التجريبي.",
  editorSubmitLabel: "تأكيد المسودة",
  editorSubmittingLabel: "جاري التحقق...",
  editorCancelLabel: "إلغاء والعودة",
  editorPreviewSuccessTitle: "تم التحقق من المسودة محلياً فقط (لا يوجد حجز حقيقي)",
  editorPreviewSuccessBody:
    "في التشغيل الفعلي (M12) لا يظهر تأكيد الحجز إلا بعد استجابة خادم مؤكدة من Laravel.",
  conflictUnavailableTitle: "الفترة لم تعد متاحة (تعارض محاكى)",
  conflictUnavailableBody:
    "قام موظف آخر بحجز هذه الفترة قبل التأكيد. احتفظنا ببيانات العميل الآمنة لتختار فترة أخرى أو تحدّث الجدول.",
  conflictPriceTitle: "تغيّر السعر اليدوي أثناء التحرير (تعارض محاكى)",
  conflictPriceBody:
    "السعر المحدّث للفترة هو {newPrice} بدلاً من {oldPrice} — يجب تأكيد السعر الجديد قبل متابعة المسودة.",
  conflictAcceptNewPrice: "تأكيد السعر الجديد والمتابعة",
  refreshPriceChangedTitle: "تغيّر السعر المعتمد بعد تحديث الجدول",
  refreshPriceChangedBody:
    "أعاد تحديث الجدول السعر المعتمد {newPrice} بدلاً من {oldPrice}. تم تحديث الحسابات، ويلزم تأكيد السعر قبل التحقق من المسودة.",
  conflictLockedTitle: "الفترة مؤمّنة مؤقتاً (تعارض محاكى)",
  conflictLockedBody:
    "توجد عملية جارية على هذه الفترة. انتظر أو حدّث الجدول قبل إعادة المحاولة.",
  conflictFailedTitle: "فشل تنفيذ العملية (محاكاة خطأ)",
  conflictFailedBody:
    "لم تُؤكّد العملية بسبب خطأ اتصال محاكى. تم الاحتفاظ ببيانات المسودة الآمنة ولم يتكرر الطلب تلقائياً.",
  conflictReloadLabel: "تحديث الجدول",
  conflictRetryLabel: "إعادة المحاولة بعد المراجعة",
  cancelDialogTitle: "معاينة إلغاء الحجز (لن يُحذف سجل حقيقي)",
  cancelDialogBody:
    "في التشغيل الفعلي ستعيد هذه الخطوة فتح الفترة وتُسجّل اختيار الاسترداد منفصلاً عن أي تحويل بنكي.",
  cancelDialogConfirm: "تأكيد المعاينة",
  cancelDialogKeep: "إبقاء الحجز",
};

const EN_COPY: ScheduleCopy = {
  screenTitle: "Day schedule",
  prototypeNoticeShort: "M04 Prototype · Fictional data only",
  prototypeNoticeDetail:
    "Interactive visual review prototype for S10. Zero real bookings, payments, or server requests are executed.",
  pitchLabel: "Pitch",
  operatingDateLabel: "Operating shift date",
  prevDayLabel: "Previous day",
  nextDayLabel: "Next day",
  todayLabel: "Today",
  refreshLabel: "Refresh",
  operatingHoursPrefix: "Operating hours",
  unresolvedHoursTitle: "Actual calendar date unresolved",
  unresolvedHoursBody:
    "Opening and closing hours are equal or unconfirmed for this pitch. Overnight rollover is never guessed, and booking edits stay disabled until hours are verified.",
  statsTotal: "Total slots",
  statsAvailable: "Available",
  statsBooked: "Booked",
  statsRecurring: "Weekly",
  statsBlocked: "Blocked",
  statsBookedValue: "Booked value",
  statsBookedValueHint: "Booked amount only — not necessarily cash received",
  statsOverlapNote: "Booked and weekly counts may overlap — do not sum them.",
  tableCaption: "Operating shift slots ordered chronologically with actual calendar dates",
  colTime: "Time",
  colActualDate: "Actual date",
  colStatus: "Status",
  colCustomer: "Customer / series",
  colManualPrice: "Manual price",
  colPayment: "Payment",
  colAction: "Action",
  channelManualLabel: "Manual",
  channelOnlineLabel: "Online",
  endDatePrefix: "Ends",
  midnightSeparatorPrefix: "After midnight",
  lockedMarker: "Temporarily locked",
  recurringMarker: "Weekly reservation",
  restrictedField: "Restricted by permission",
  unavailableValue: "Unavailable",
  emptyDash: "—",
  manualPriceFootnote:
    "Manual price is the venue desk rate. Review paid and remaining amounts in booking details.",
  actionBook: "Record booking",
  actionDetails: "Details",
  actionViewSeries: "View series",
  statusLabels: {
    available: "Available",
    booked: "Booked",
    blocked_online: "Online closed only",
    blocked_manual: "Manual closed only",
    blocked_all: "Fully closed",
    expired: "Expired",
    unknown: "Unknown status",
  },
  paymentLabels: {
    none: "—",
    paid: "Fully paid",
    deposit: "Deposit",
    unpaid: "Unpaid",
    unknown: "Unavailable",
  },
  viewLoadingLabel: "Loading demo shift schedule...",
  viewEmptyTitle: "No slots scheduled for this date",
  viewEmptyBody: "Try another day or switch pitches to inspect available shift slots.",
  viewErrorTitle: "Unable to load day schedule",
  viewErrorBody: "Simulated read failure. Existing view state remains untouched.",
  viewRetryLabel: "Retry",
  viewStaleTitle: "Schedule data may be stale",
  viewStaleBody:
    "Another session changed a slot (simulated). Refresh before recording a new booking.",
  detailTitle: "Slot details",
  detailCloseLabel: "Close details",
  detailEmptyPrompt: "Select any slot to inspect details or start a manual booking draft.",
  detailOperatingDate: "Operating date (server)",
  detailActualDate: "Actual date",
  detailDuration: "Duration",
  detailMinutesUnit: "min",
  detailBookingCode: "Booking code",
  detailCustomer: "Customer",
  detailPhone: "Phone",
  detailPaid: "Recorded paid",
  detailRemaining: "Remaining",
  detailWeeklySeriesTitle: "Weekly series summary (demo)",
  detailBlockedReasonManual: "Manual bookings are closed for this slot.",
  detailBlockedReasonAll: "Slot is fully closed for both manual and online channels.",
  detailBlockedReasonOnline:
    "Online bookings are closed — manual phone bookings remain permitted.",
  detailLockedExplanation:
    "This slot is temporarily locked. New bookings are blocked until the lock clears.",
  detailExpiredExplanation: "This slot has elapsed and cannot accept new bookings.",
  detailNoWriteNote: "M04 preview mode: no changes are persisted to a live backend.",
  actionCancelBooking: "Preview cancellation",
  actionToggleBlock: "Preview block change",
  editorTitle: "Manual booking draft",
  editorDraftOnlyWarning:
    "Visual review draft only — no real booking is created and no payment is processed.",
  editorCustomerName: "Customer name",
  editorCustomerPhone: "Customer phone",
  editorPaymentLegend: "Agreed payment intent (explicit choice required)",
  editorPaymentUnpaid: "Unpaid now (0 paid)",
  editorPaymentUnpaidDesc: "Records zero paid and leaves the full manual price due.",
  editorPaymentDeposit: "Partial deposit",
  editorPaymentDepositDesc: "Enter an exact decimal deposit to compute the balance.",
  editorPaymentFull: "Full payment",
  editorPaymentFullDesc: "Covers the full manual price with zero remaining.",
  editorDepositLabel: "Deposit amount (EGP)",
  editorDepositHint: "Example for 400: enter 100 to leave 300 remaining.",
  editorBalanceLabel: "Exact balance summary (no floating-point math)",
  editorPaidNowLabel: "Recorded paid",
  editorRemainingLabel: "Remaining",
  editorNotesLabel: "Notes (optional)",
  editorNotesHint: "Validated locally only — not persisted in this prototype.",
  editorSubmitLabel: "Preview draft confirmation",
  editorSubmittingLabel: "Checking...",
  editorCancelLabel: "Cancel and return",
  editorPreviewSuccessTitle: "Draft validated locally only (no real booking created)",
  editorPreviewSuccessBody:
    "In production (M12), booking confirmation only appears after a verified Laravel response.",
  conflictUnavailableTitle: "Slot is no longer available (simulated conflict)",
  conflictUnavailableBody:
    "Another operator booked this slot before confirmation. Safe customer inputs were kept so you can pick another slot or refresh.",
  conflictPriceTitle: "Manual price changed while editing (simulated conflict)",
  conflictPriceBody:
    "The updated price is {newPrice} instead of {oldPrice}. Confirm the new price before continuing.",
  conflictAcceptNewPrice: "Confirm new price and continue",
  refreshPriceChangedTitle: "Authoritative price changed after refresh",
  refreshPriceChangedBody:
    "Refreshing the schedule returned {newPrice} instead of {oldPrice}. Payment calculations were updated — confirm the new price before validating the draft.",
  conflictLockedTitle: "Slot temporarily locked (simulated conflict)",
  conflictLockedBody:
    "Another action is active on this slot. Wait or refresh the schedule before retrying.",
  conflictFailedTitle: "Operation failed (simulated error)",
  conflictFailedBody:
    "The action was not confirmed due to a simulated failure. Your draft inputs are preserved without auto-retry.",
  conflictReloadLabel: "Refresh schedule",
  conflictRetryLabel: "Retry after review",
  cancelDialogTitle: "Preview cancellation (no real record deleted)",
  cancelDialogBody:
    "In production, this reopens the slot and records a refund flag separately from any actual transfer.",
  cancelDialogConfirm: "Confirm preview",
  cancelDialogKeep: "Keep booking",
};

export function getScheduleCopy(locale: Locale): ScheduleCopy {
  return locale === "ar" ? AR_COPY : EN_COPY;
}
