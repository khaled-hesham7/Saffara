import type { Locale } from "@/i18n/config";
import type { PlayerBookingStatus, PlayerPaymentStatus } from "./adapters/booking-adapter";

export interface BookingsListCopy {
  readonly metaTitle: string;
  readonly metaDescription: string;
  readonly eyebrow: string;
  readonly pageTitle: string;
  readonly pageSubtitle: string;
  readonly refreshCta: string;
  readonly refreshingLabel: string;
  readonly loadingLabel: string;
  readonly listAriaLabel: string;
  readonly statusLabels: Readonly<Record<PlayerBookingStatus, string>>;
  readonly claimUnderReviewBadge: string;
  readonly claimRejectedBadge: string;
  readonly paymentsUnknownBadge: string;
  readonly refundStatusBadges: Readonly<Record<PlayerPaymentStatus, string>>;
  readonly bookingCodeLabel: string;
  readonly actualDateLabel: string;
  readonly operatingDateLabel: string;
  readonly operatingDateUnverifiedSuffix: string;
  readonly endsNextDayPrefix: string;
  readonly timeLabel: string;
  readonly minutesUnit: string;
  readonly formatPeriodsCount: (count: number) => string;
  readonly totalLabel: string;
  readonly paidLabel: string;
  readonly unpaidLabel: string;
  readonly noBalanceDueLabel: string;
  readonly historicalDepositLabel: string;
  readonly currencyLabel: string;
  readonly viewDetailsCta: string;
  readonly backToListCta: string;
  readonly paginationNavAria: string;
  readonly previousPageCta: string;
  readonly nextPageCta: string;
  readonly pageSummary: (current: number, last: number) => string;
  readonly emptyTitle: string;
  readonly emptyBody: string;
  readonly exploreCta: string;
  readonly outOfRangeTitle: string;
  readonly outOfRangeBody: (requested: number, lastValid: number) => string;
  readonly goToPageOneCta: string;
  readonly goToLastPageCta: (lastValid: number) => string;
  readonly invalidPageTitle: string;
  readonly invalidPageBody: string;
  readonly unauthorizedTitle: string;
  readonly unauthorizedBody: string;
  readonly signInCta: string;
  readonly forbiddenTitle: string;
  readonly forbiddenBody: string;
  readonly unavailableTitle: string;
  readonly unavailableBody: string;
  readonly offlineTitle: string;
  readonly offlineBody: string;
  readonly rateLimitedTitle: string;
  readonly rateLimitedBody: string;
  readonly retryCta: string;
  readonly sessionChangedNotice: string;
}

const AR: BookingsListCopy = {
  metaTitle: "حجوزاتي | صفّارة",
  metaDescription: "راجع حجوزات الملاعب الخاصة بك وحالات الدفع والمراجعة.",
  eyebrow: "حساب اللاعب",
  pageTitle: "حجوزاتي",
  pageSubtitle: "سجل حجوزاتك مرتباً من الأحدث إلى الأقدم، مع عرض الحالة الرسمية من الخادم.",
  refreshCta: "تحديث القائمة",
  refreshingLabel: "جاري تحديث الحجوزات...",
  loadingLabel: "جاري تحميل حجوزاتك...",
  listAriaLabel: "قائمة حجوزات اللاعب",
  statusLabels: {
    pending_payment: "في انتظار الدفع",
    confirmed: "مؤكّد",
    completed: "مكتمل",
    cancelled: "ملغى",
    no_show: "لم يحضر",
  },
  claimUnderReviewBadge: "التحويل قيد المراجعة",
  claimRejectedBadge: "تم رفض إثبات التحويل",
  paymentsUnknownBadge: "حالة المدفوعات غير معروفة",
  refundStatusBadges: {
    pending: "استرداد قيد المراجعة",
    completed: "تم ردّ المبلغ",
    failed: "تعذّر الاسترداد",
  },
  bookingCodeLabel: "رقم الحجز",
  actualDateLabel: "تاريخ اللعب",
  operatingDateLabel: "تاريخ وردية الملعب",
  operatingDateUnverifiedSuffix: "التاريخ الفعلي غير مؤكّد",
  endsNextDayPrefix: "ينتهي",
  timeLabel: "التوقيت",
  minutesUnit: "دقيقة",
  formatPeriodsCount: (count: number) => {
    if (count === 1) return "فترة واحدة";
    if (count === 2) return "فترتان متتاليتان";
    if (count >= 3 && count <= 10) return `${count} فترات متتالية`;
    return `${count} فترة متتالية`;
  },
  totalLabel: "الإجمالي",
  paidLabel: "المدفوع",
  unpaidLabel: "المتبقي",
  noBalanceDueLabel: "لا يوجد مستحق",
  historicalDepositLabel: "العربون (سابق)",
  currencyLabel: "العملة",
  viewDetailsCta: "عرض التفاصيل",
  backToListCta: "العودة إلى حجوزاتي",
  paginationNavAria: "صفحات الحجوزات",
  previousPageCta: "السابق",
  nextPageCta: "التالي",
  pageSummary: (current, last) => `صفحة ${current} من ${last}`,
  emptyTitle: "لا توجد حجوزات حتى الآن",
  emptyBody: "ابدأ بتصفّح الملاعب المتاحة واختر الوقت المناسب لفريقك.",
  exploreCta: "تصفّح الملاعب",
  outOfRangeTitle: "هذه الصفحة خارج النطاق المتاح",
  outOfRangeBody: (requested, lastValid) =>
    `طلبت الصفحة ${requested}، لكن آخر صفحة تحتوي على حجوزات هي الصفحة ${lastValid}.`,
  goToPageOneCta: "الصفحة الأولى",
  goToLastPageCta: (lastValid) => `الانتقال إلى الصفحة ${lastValid}`,
  invalidPageTitle: "رقم الصفحة غير صالح",
  invalidPageBody: "تأكّد من رقم الصفحة في الرابط أو عد إلى الصفحة الأولى من حجوزاتك.",
  unauthorizedTitle: "يلزم تسجيل الدخول لعرض حجوزاتك",
  unauthorizedBody: "قائمة الحجوزات خاصة بحساب اللاعب. سجّل دخولك لمتابعة حجوزاتك.",
  signInCta: "تسجيل الدخول",
  forbiddenTitle: "هذا الحساب غير مؤهّل لعرض حجوزات اللاعبين",
  forbiddenBody: "صفحة حجوزاتي متاحة لحساب اللاعب المفعّل فقط.",
  unavailableTitle: "تعذّر تحميل حجوزاتك حالياً",
  unavailableBody: "حدث خطأ مؤقت من الخادم. لا يُعدّ ذلك حساباً فارغاً — أعد المحاولة بعد لحظات.",
  offlineTitle: "يبدو أنك غير متصل بالإنترنت",
  offlineBody: "تحقّق من اتصالك بالشبكة ثم أعد المحاولة.",
  rateLimitedTitle: "طلبات كثيرة خلال وقت قصير",
  rateLimitedBody: "انتظر لحظات قليلة ثم أعد تحديث القائمة.",
  retryCta: "إعادة المحاولة",
  sessionChangedNotice: "تغيّرت حالة تسجيل الدخول — جاري تحديث بيانات الجلسة.",
};

const EN: BookingsListCopy = {
  metaTitle: "My bookings | Suffara",
  metaDescription: "Review your pitch bookings, payment claims, and authoritative status.",
  eyebrow: "Player account",
  pageTitle: "My bookings",
  pageSubtitle: "Your bookings ordered newest first with authoritative status from the server.",
  refreshCta: "Refresh list",
  refreshingLabel: "Refreshing bookings...",
  loadingLabel: "Loading your bookings...",
  listAriaLabel: "Player bookings list",
  statusLabels: {
    pending_payment: "Pending payment",
    confirmed: "Confirmed",
    completed: "Completed",
    cancelled: "Cancelled",
    no_show: "No show",
  },
  claimUnderReviewBadge: "Transfer under review",
  claimRejectedBadge: "Transfer claim rejected",
  paymentsUnknownBadge: "Payment status unknown",
  refundStatusBadges: {
    pending: "Refund pending review",
    completed: "Refund completed",
    failed: "Refund failed",
  },
  bookingCodeLabel: "Booking code",
  actualDateLabel: "Playing date",
  operatingDateLabel: "Venue operating date",
  operatingDateUnverifiedSuffix: "Actual date unverified",
  endsNextDayPrefix: "Ends",
  timeLabel: "Time",
  minutesUnit: "min",
  formatPeriodsCount: (count: number) =>
    count === 1 ? "1 period" : `${count} consecutive periods`,
  totalLabel: "Total",
  paidLabel: "Paid",
  unpaidLabel: "Unpaid",
  noBalanceDueLabel: "No balance due",
  historicalDepositLabel: "Deposit (historical)",
  currencyLabel: "Currency",
  viewDetailsCta: "View details",
  backToListCta: "Back to my bookings",
  paginationNavAria: "Bookings pagination",
  previousPageCta: "Previous",
  nextPageCta: "Next",
  pageSummary: (current, last) => `Page ${current} of ${last}`,
  emptyTitle: "No bookings yet",
  emptyBody: "Start exploring available pitches and pick a time that works for your team.",
  exploreCta: "Explore pitches",
  outOfRangeTitle: "This page is out of range",
  outOfRangeBody: (requested, lastValid) =>
    `You requested page ${requested}, but the last page with bookings is page ${lastValid}.`,
  goToPageOneCta: "First page",
  goToLastPageCta: (lastValid) => `Go to page ${lastValid}`,
  invalidPageTitle: "Invalid page number",
  invalidPageBody: "Check the page number in the URL or return to page 1 of your bookings.",
  unauthorizedTitle: "Sign in required to view your bookings",
  unauthorizedBody: "Your booking history is private to your player account. Sign in to continue.",
  signInCta: "Sign in",
  forbiddenTitle: "Account not eligible for player bookings",
  forbiddenBody: "My bookings is available only to active player accounts.",
  unavailableTitle: "Could not load your bookings right now",
  unavailableBody: "A temporary server error occurred. This does not mean your account is empty — please retry.",
  offlineTitle: "You appear to be offline",
  offlineBody: "Check your connection and try again.",
  rateLimitedTitle: "Too many requests",
  rateLimitedBody: "Please wait a moment and retry loading your bookings.",
  retryCta: "Retry",
  sessionChangedNotice: "Session state changed — refreshing account view.",
};

export function getBookingsListCopy(locale: Locale): BookingsListCopy {
  return locale === "en" ? EN : AR;
}
