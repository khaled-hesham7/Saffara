import type { Locale } from "@/i18n/config";
import type { PlayerPaymentStatus } from "./adapters/booking-adapter";
import type { SupportedTransferMethod } from "./payment-types";

export interface PaymentCopy {
  readonly sectionTitle: string;
  readonly recipientUnavailableTitle: string;
  readonly recipientUnavailableBody: string;
  readonly paymentsUnloadedTitle: string;
  readonly paymentsUnloadedBody: string;
  readonly refreshToCheckClaimsCta: string;
  readonly methodLabels: Readonly<Record<SupportedTransferMethod | "cash" | "online_gateway", string>>;
  readonly methodLabel: string;
  readonly recipientCardTitle: string;
  readonly recipientScopePlatform: string;
  readonly recipientScopeVenue: string;
  readonly recipientLabelField: string;
  readonly recipientDestinationField: string;
  readonly amountToTransferLabel: string;
  readonly bookingCodeField: string;
  readonly copyDestinationLabel: string;
  readonly copiedLabel: string;
  readonly copyFailedLabel: string;
  readonly stepsTitle: string;
  readonly steps: readonly [string, string, string];
  readonly referenceDistinctionNote: string;
  readonly transactionRefLabel: string;
  readonly transactionRefPlaceholder: string;
  readonly transactionRefHint: string;
  readonly privacyNote: string;
  readonly mismatchAckLabel: string;
  readonly mismatchAckRequiredError: string;
  readonly submitCta: string;
  readonly submittingLabel: string;
  readonly validationMethodRequired: string;
  readonly validationRefRequired: string;
  readonly validationRefTooLong: string;
  readonly validationRefInvalidChars: string;
  readonly claimUnderReviewTitle: string;
  readonly claimUnderReviewBody: string;
  readonly claimUnderReviewExpiredTitle: string;
  readonly claimUnderReviewExpiredBody: string;
  readonly claimCompletedTitle: string;
  readonly claimCompletedBody: string;
  readonly claimCompletedPendingBookingNote: string;
  readonly claimFailedTitle: string;
  readonly claimFailedBody: string;
  readonly claimCodeLabel: string;
  readonly claimMethodLabel: string;
  readonly claimAmountLabel: string;
  readonly claimStatusLabel: string;
  readonly paymentStatusLabels: Readonly<Record<PlayerPaymentStatus, string>>;
  readonly refundSectionTitle: string;
  readonly refundDistinctNote: string;
  readonly refundStatusLabels: Readonly<Record<PlayerPaymentStatus, string>>;
  readonly replayedNotice: string;
  readonly submittedNotice: string;
  readonly ambiguousTitle: string;
  readonly ambiguousBody: string;
  readonly checkStatusCta: string;
  readonly reviewChangedTitle: string;
  readonly reviewChangedBody: string;
  readonly holdExpiredSubmitTitle: string;
  readonly holdExpiredSubmitBody: string;
  readonly alreadySubmittedNotice: string;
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
    mismatch_ack_required: string;
    upstream_error: string;
  }>;
  readonly cancelledBookingNote: string;
}

const AR: PaymentCopy = {
  sectionTitle: "بيانات التحويل وإثبات الدفع",
  recipientUnavailableTitle: "بيانات جهة التحويل الموثّقة غير متوفّرة حالياً",
  recipientUnavailableBody:
    "لا يعرض الخادم حالياً حساباً موثّقاً لاستلام التحويل (إنستاباي أو تحويل بنكي أو فودافون كاش)، لذلك تم تعطيل تعليمات التحويل وإرسال رقم المرجع احترازياً. لا تحوّل أي مبلغ إلى رقم هاتف الملعب أو أي رقم غير موثّق.",
  paymentsUnloadedTitle: "تعذّر التأكّد من وجود مطالبات دفع سابقة",
  paymentsUnloadedBody:
    "لم تتضمّن هذه الاستجابة سجل المدفوعات. حدّث حالة الحجز قبل أي خطوة حتى لا يتم إرسال مرجع مكرّر.",
  refreshToCheckClaimsCta: "تحديث حالة الحجز",
  methodLabels: {
    instapay: "إنستاباي (InstaPay)",
    bank_transfer: "تحويل بنكي",
    vodafone_cash: "فودافون كاش",
    cash: "نقداً في الملعب",
    online_gateway: "بوابة دفع إلكترونية",
  },
  methodLabel: "طريقة التحويل",
  recipientCardTitle: "بيانات التحويل الموثّقة",
  recipientScopePlatform: "جهة التحويل: المنصة",
  recipientScopeVenue: "جهة التحويل: الملعب",
  recipientLabelField: "اسم المستلم",
  recipientDestinationField: "الحساب / المعرّف المعتمد",
  amountToTransferLabel: "المبلغ المطلوب تحويله (العربون)",
  bookingCodeField: "رقم الحجز",
  copyDestinationLabel: "نسخ",
  copiedLabel: "تم النسخ",
  copyFailedLabel: "تعذّر النسخ",
  stepsTitle: "خطوات إرسال مرجع التحويل",
  steps: [
    "حوّل المبلغ الموضّح فقط إلى الحساب الموثّق أعلاه قبل انتهاء المهلة.",
    "احتفظ بمرجع أو رقم العملية الظاهر في إيصال التحويل من البنك أو التطبيق.",
    "أدخل مرجع التحويل في الحقل أدناه واضغط إرسال لتسجيل المطالبة للمراجعة اليدوية.",
  ],
  referenceDistinctionNote:
    "مهم: «رقم الحجز» يخص صفّارة فقط، بينما المطلوب في الحقل أدناه هو «مرجع التحويل» الصادر من تطبيق التحويل أو البنك.",
  transactionRefLabel: "مرجع التحويل (Transaction ID)",
  transactionRefPlaceholder: "أدخل رقم أو مرجع العملية كما يظهر في الإيصال",
  transactionRefHint: "حتى 100 حرف. يُرسل مباشرة للمراجعة ولا يُحفظ في رابط الصفحة أو المتصفح.",
  privacyNote: "لا نحتفظ بمرجع التحويل في الرابط أو التخزين المحلي بالمتصفح.",
  mismatchAckLabel: "راجعتُ المبالغ والتواريخ المحدّثة المعروضة أعلاه وأوافق على المتابعة بها.",
  mismatchAckRequiredError: "يجب تأكيد مراجعتك للأرقام المحدّثة قبل إرسال مرجع التحويل.",
  submitCta: "إرسال مرجع التحويل للمراجعة",
  submittingLabel: "جاري إرسال مرجع التحويل...",
  validationMethodRequired: "اختر طريقة التحويل أولاً.",
  validationRefRequired: "أدخل مرجع التحويل الصادر من جهة التحويل.",
  validationRefTooLong: "مرجع التحويل يجب ألا يتجاوز 100 حرف.",
  validationRefInvalidChars: "مرجع التحويل يحتوي على رموز غير صالحة.",
  claimUnderReviewTitle: "التحويل قيد المراجعة",
  claimUnderReviewBody:
    "تم تسجيل مطالبة التحويل بنجاح وهي بانتظار المراجعة اليدوية. لم يتم تأكيد الحجز ولم يُخصم أي مبلغ من المتبقي غير المدفوع حتى تُعتمد العملية رسمياً.",
  claimUnderReviewExpiredTitle: "التحويل قيد المراجعة (انتهت مهلة الحجز المؤقت)",
  claimUnderReviewExpiredBody:
    "لديك مطالبة تحويل قيد المراجعة لكن مهلة الحجز المؤقت قد انتهت. لا تُعِد التحويل — انتظر نتيجة المراجعة أو حدّث حالة الحجز لاحقاً.",
  claimCompletedTitle: "تم تسجيل دفعة معتمدة",
  claimCompletedBody: "تظهر هذه الدفعة كمكتملة في سجل الحجز الرسمي.",
  claimCompletedPendingBookingNote:
    "حالة الحجز لا تزال قيد التحديث من الخادم؛ تحقّق من حالة الحجز الرسمية أعلاه.",
  claimFailedTitle: "تم رفض إثبات التحويل",
  claimFailedBody:
    "لم يتم اعتماد مطالبة التحويل السابقة. راجع حالة الحجز أو تواصل مع الدعم قبل أي إجراء آخر.",
  claimCodeLabel: "رمز المطالبة",
  claimMethodLabel: "الطريقة",
  claimAmountLabel: "المبلغ المسجّل من الخادم",
  claimStatusLabel: "الحالة",
  paymentStatusLabels: {
    pending: "قيد المراجعة",
    completed: "مكتملة",
    failed: "مرفوضة",
  },
  refundSectionTitle: "حالة الاسترداد",
  refundDistinctNote: "مبالغ الاسترداد منفصلة تماماً عن مدفوعات الحجز الواردة.",
  refundStatusLabels: {
    pending: "استرداد قيد المراجعة",
    completed: "تم ردّ المبلغ",
    failed: "تعذّر الاسترداد",
  },
  replayedNotice: "هذا المرجع مسجّل بالفعل لهذا الحجز ولم يتم إنشاء مطالبة مكرّرة أو تمديد المهلة.",
  submittedNotice: "تم تسجيل مطالبة التحويل للمراجعة. جاري عرض حالة الحجز الرسمية.",
  ambiguousTitle: "تعذّر التأكّد من استلام مرجع التحويل",
  ambiguousBody:
    "انقطع الاتصال قبل تأكيد الاستجابة. لا تحوّل المبلغ مرة أخرى ولا تُعِد الإرسال تلقائياً — اضغط «تحقّق من حالة الحجز» أولاً.",
  checkStatusCta: "تحقّق من حالة الحجز",
  reviewChangedTitle: "تغيّرت تفاصيل أو مبالغ الحجز",
  reviewChangedBody:
    "تم تحديث تفاصيل الحجز الرسمية من الخادم قبل إرسال أي مرجع. راجع الأرقام الجديدة أولاً.",
  holdExpiredSubmitTitle: "انتهت مهلة الحجز المؤقت أو لم يعد متاحاً",
  holdExpiredSubmitBody: "تم إيقاف إرسال مرجع التحويل لأن مهلة الحجز غير سارية.",
  alreadySubmittedNotice: "توجد مطالبة تحويل مسجّلة بالفعل لهذا الحجز.",
  errorTitle: "تعذّر إرسال مرجع التحويل",
  errorMessages: {
    forbidden_origin: "تعذّر التحقق من مصدر الطلب. أعد تحميل الصفحة وحاول مجدداً.",
    unauthorized: "انتهت جلستك. سجّل دخولك مجدداً لمتابعة حالة الحجز.",
    forbidden: "هذا الحساب غير مؤهّل لإرسال إثبات دفع لهذا الحجز.",
    invalid_request: "بيانات الطلب غير صالحة.",
    not_found: "لم يتم العثور على الحجز أو لا ينتمي لحسابك.",
    conflict:
      "تم تسجيل مطالبة مختلفة مسبقاً أو انتهت مهلة الحجز المؤقت. حدّث حالة الحجز للتحقّق قبل أي محاولة جديدة.",
    validation_error: "تحقّق من طريقة التحويل ومرجع العملية (1 إلى 100 حرف).",
    rate_limited: "محاولات كثيرة خلال وقت قصير. انتظر قليلاً ثم حدّث حالة الحجز.",
    config_error: "خدمة إرسال إثبات الدفع غير مفعّلة في هذه البيئة.",
    mismatch_ack_required: "يجب تأكيد مراجعة الأرقام المحدّثة قبل الإرسال.",
    upstream_error: "حدث خطأ مؤقت من الخادم. تحقّق من حالة الحجز أولاً قبل أي إعادة محاولة.",
  },
  cancelledBookingNote:
    "هذا الحجز ملغى — لا تقم بإرسال أي تحويل جديد لهذا الرقم.",
};

const EN: PaymentCopy = {
  sectionTitle: "Transfer instructions & payment claim",
  recipientUnavailableTitle: "Verified transfer recipient details are unavailable",
  recipientUnavailableBody:
    "The server does not currently provide a verified account to receive transfers (InstaPay, bank transfer, or Vodafone Cash), so transfer instructions and reference submission are disabled. Do not transfer funds to a venue phone number or any unverified account.",
  paymentsUnloadedTitle: "Could not verify prior payment claims",
  paymentsUnloadedBody:
    "This response omitted the payment history. Refresh the booking status before continuing to avoid duplicate submissions.",
  refreshToCheckClaimsCta: "Refresh booking status",
  methodLabels: {
    instapay: "InstaPay",
    bank_transfer: "Bank transfer",
    vodafone_cash: "Vodafone Cash",
    cash: "Cash at venue",
    online_gateway: "Online gateway",
  },
  methodLabel: "Transfer method",
  recipientCardTitle: "Verified transfer destination",
  recipientScopePlatform: "Recipient: Platform",
  recipientScopeVenue: "Recipient: Venue",
  recipientLabelField: "Account label",
  recipientDestinationField: "Verified account / handle",
  amountToTransferLabel: "Amount due (deposit)",
  bookingCodeField: "Booking code",
  copyDestinationLabel: "Copy",
  copiedLabel: "Copied",
  copyFailedLabel: "Copy failed",
  stepsTitle: "Steps to submit your transfer reference",
  steps: [
    "Transfer only the exact amount shown above to the verified destination before the hold expires.",
    "Keep the transaction reference shown on your bank or wallet receipt.",
    "Enter the transfer reference below and submit to register your claim for manual review.",
  ],
  referenceDistinctionNote:
    "Important: your booking code belongs to Suffara only. Enter the transfer reference issued by your bank or transfer app below.",
  transactionRefLabel: "Transfer reference (Transaction ID)",
  transactionRefPlaceholder: "Enter the reference shown on your transfer receipt",
  transactionRefHint: "Up to 100 characters. Never stored in the URL or browser storage.",
  privacyNote: "Transfer references are never placed in URLs, local storage, or shared caches.",
  mismatchAckLabel: "I reviewed the updated amounts and dates above and agree to proceed with them.",
  mismatchAckRequiredError: "Please confirm you reviewed the updated figures before submitting.",
  submitCta: "Submit transfer reference",
  submittingLabel: "Submitting transfer reference...",
  validationMethodRequired: "Select a transfer method first.",
  validationRefRequired: "Enter the transfer reference from your receipt.",
  validationRefTooLong: "Transfer reference must be 100 characters or fewer.",
  validationRefInvalidChars: "Transfer reference contains invalid characters.",
  claimUnderReviewTitle: "Transfer under review",
  claimUnderReviewBody:
    "Your transfer claim was recorded and is awaiting manual review. Your booking is not confirmed yet and the unpaid balance has not changed.",
  claimUnderReviewExpiredTitle: "Transfer under review (temporary hold expired)",
  claimUnderReviewExpiredBody:
    "You have a transfer claim pending review, but the temporary hold deadline has passed. Do not transfer again — wait for review or refresh status later.",
  claimCompletedTitle: "Payment recorded as completed",
  claimCompletedBody: "This payment appears as completed in the authoritative booking record.",
  claimCompletedPendingBookingNote:
    "Booking status is still reflecting the server record; check the status badge above.",
  claimFailedTitle: "Transfer claim rejected",
  claimFailedBody:
    "The previous transfer claim was not approved. Refresh status or contact support before taking further action.",
  claimCodeLabel: "Claim code",
  claimMethodLabel: "Method",
  claimAmountLabel: "Server-recorded amount",
  claimStatusLabel: "Status",
  paymentStatusLabels: {
    pending: "Under review",
    completed: "Completed",
    failed: "Rejected",
  },
  refundSectionTitle: "Refund status",
  refundDistinctNote: "Refund entries are separate from incoming booking payments.",
  refundStatusLabels: {
    pending: "Refund pending review",
    completed: "Refund completed",
    failed: "Refund failed",
  },
  replayedNotice:
    "This exact reference was already recorded for this booking. No duplicate claim was created and the hold deadline was not extended.",
  submittedNotice: "Transfer claim recorded for review. Showing the latest server booking status.",
  ambiguousTitle: "Could not confirm transfer submission",
  ambiguousBody:
    "The response was interrupted. Do not transfer again and do not resubmit automatically — check the booking status first.",
  checkStatusCta: "Check booking status",
  reviewChangedTitle: "Booking amounts or periods changed",
  reviewChangedBody:
    "Authoritative booking details changed before submission. Review the updated numbers first.",
  holdExpiredSubmitTitle: "Hold expired or no longer eligible",
  holdExpiredSubmitBody: "Reference submission was stopped because the hold deadline is no longer active.",
  alreadySubmittedNotice: "A transfer claim is already registered for this booking.",
  errorTitle: "Could not submit transfer reference",
  errorMessages: {
    forbidden_origin: "Request origin could not be verified. Reload and try again.",
    unauthorized: "Your session expired. Sign in again to continue.",
    forbidden: "This account is not eligible to submit payment for this booking.",
    invalid_request: "Invalid request data.",
    not_found: "Booking not found or does not belong to your account.",
    conflict:
      "A different claim already exists or the hold expired. Refresh booking status before trying anything else.",
    validation_error: "Check the transfer method and reference (1–100 characters).",
    rate_limited: "Too many attempts. Please wait briefly and refresh booking status.",
    config_error: "Transfer submission is unavailable in this environment.",
    mismatch_ack_required: "Confirm that you reviewed the updated amounts before submitting.",
    upstream_error: "A temporary server error occurred. Check booking status before retrying.",
  },
  cancelledBookingNote: "This booking is cancelled — do not send a new transfer for this code.",
};

export function getPaymentCopy(locale: Locale): PaymentCopy {
  return locale === "en" ? EN : AR;
}
