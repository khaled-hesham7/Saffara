import type { Locale } from "@/i18n/config";
import type { QuoteClientErrorCode } from "./client/quote-api";

export interface PriceReviewCopy {
  readonly reviewPriceCta: string;
  readonly refreshingQuoteLabel: string;
  readonly loadingQuoteLabel: string;
  readonly panelEyebrow: string;
  readonly panelTitle: string;
  readonly pitchLabel: string;
  readonly periodsCountLabel: string;
  readonly formatPeriodsCount: (count: number) => string;
  readonly actualDateLabel: string;
  readonly operatingDateLabel: string;
  readonly endsNextDayPrefix: string;
  readonly timeLabel: string;
  readonly durationLabel: string;
  readonly minutesUnit: string;
  readonly breakdownHeading: string;
  readonly totalLabel: string;
  readonly dueAtBookingLabel: string;
  readonly remainingLabel: string;
  readonly currencyLabel: string;
  readonly fullPaymentBadge: string;
  readonly fullPaymentNote: string;
  readonly cancellationLabel: string;
  readonly cancellationZero: string;
  readonly cancellationHours: (hours: number) => string;
  readonly noHoldDisclaimer: string;
  readonly priceChangedTitle: string;
  readonly priceChangedBody: (oldFormatted: string, newFormatted: string) => string;
  readonly itemPricesChangedTitle: string;
  readonly itemPricesChangedSameTotalBody: string;
  readonly itemPriceChangedDetail: (
    windowLabel: string,
    oldFormatted: string,
    newFormatted: string
  ) => string;
  readonly refreshQuoteButton: string;
  readonly changeTimeButton: string;
  readonly guestExplain: string;
  readonly guestSignInCta: string;
  readonly differentOperatingDatesNotice: string;
  readonly rangeTooLargeNotice: string;
  readonly nonPlayerNotice: string;
  readonly signInAgainCta: string;
  readonly refreshTimesCta: string;
  readonly errorTitle: string;
  readonly errorMessages: Readonly<Record<QuoteClientErrorCode, string>>;
}

const AR: PriceReviewCopy = {
  reviewPriceCta: "راجع السعر",
  refreshingQuoteLabel: "جاري تحديث السعر...",
  loadingQuoteLabel: "جاري جلب تفاصيل السعر الرسمي...",
  panelEyebrow: "مراجعة السعر الأونلاين",
  panelTitle: "تفاصيل المبلغ وشروط الإلغاء",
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
  durationLabel: "المدة",
  minutesUnit: "دقيقة",
  breakdownHeading: "تفاصيل سعر كل فترة",
  totalLabel: "الإجمالي الرسمي",
  dueAtBookingLabel: "المستحق عند الحجز",
  remainingLabel: "المتبقي لاحقاً",
  currencyLabel: "العملة",
  fullPaymentBadge: "سداد كامل عند الحجز",
  fullPaymentNote: "المبلغ الكامل مستحق عند الحجز · المتبقي 0.",
  cancellationLabel: "مهلة الإلغاء",
  cancellationZero: "بدون مهلة إلغاء قبل الميعاد (0 ساعة)",
  cancellationHours: (hours: number) => {
    if (hours === 0) return "بدون مهلة إلغاء قبل الميعاد (0 ساعة)";
    if (hours === 1) return "حتى ساعة واحدة قبل بدء الميعاد";
    if (hours === 2) return "حتى ساعتين قبل بدء الميعاد";
    if (hours >= 3 && hours <= 10) return `حتى ${hours} ساعات قبل بدء الميعاد`;
    return `حتى ${hours} ساعة قبل بدء الميعاد`;
  },
  noHoldDisclaimer:
    "هذه المراجعة لا تحجز الميعاد، ولا تثبّته، ولا تنشئ أي طلب أو عملية دفع.",
  priceChangedTitle: "تغيّر السعر منذ آخر عرض",
  priceChangedBody: (oldFormatted, newFormatted) =>
    `كان التقدير السابق ${oldFormatted}، والسعر الرسمي الحالي هو ${newFormatted}. يُرجى مراجعة المبلغ الجديد قبل أي خطوة تالية.`,
  itemPricesChangedTitle: "تغيّرت أسعار بعض الفترات",
  itemPricesChangedSameTotalBody:
    "ظل الإجمالي النهائي كما هو، لكن سعر فترة أو أكثر تغيّر مقارنة بالتقدير السابق:",
  itemPriceChangedDetail: (windowLabel, oldFormatted, newFormatted) =>
    `${windowLabel}: ${oldFormatted} ← ${newFormatted}`,
  refreshQuoteButton: "تحديث السعر",
  changeTimeButton: "تغيير الميعاد",
  guestExplain:
    "تقدر تتصفّح وتتصل كزائر دائماً. لمراجعة السعر الأونلاين وشروط العربون لاختيارك الكامل، سجّل دخولك بحساب لاعب.",
  guestSignInCta: "سجّل دخولك لمراجعة السعر",
  differentOperatingDatesNotice:
    "الفترات المختارة تنتمي إلى يومَي تشغيل مختلفَين، لذلك لا يمكن تسعيرها في عرض واحد أونلاين. احتفظنا باختيارك الكامل ويمكنك الاتصال بالملعب لتأكيد جميع الفترات.",
  rangeTooLargeNotice:
    "عدد الفترات المختارة يتجاوز الحد الأقصى لمراجعة السعر في طلب واحد. يمكنك تقليل الفترات أو الاتصال بالملعب مباشرة.",
  nonPlayerNotice:
    "مراجعة السعر الأونلاين متاحة لحسابات اللاعبين المفعّلة فقط. ما زال بإمكانك التصفّح والاتصال بالملعب مباشرة.",
  signInAgainCta: "تسجيل الدخول مجدداً",
  refreshTimesCta: "تحديث جدول المواعيد",
  errorTitle: "تعذّر جلب عرض السعر حالياً",
  errorMessages: {
    unauthorized: "انتهت جلستك أو تحتاج إلى تسجيل الدخول بحساب لاعب لمراجعة السعر.",
    forbidden: "هذا الحساب غير مؤهّل لمراجعة السعر الأونلاين (يتطلّب حساب لاعب مفعّل).",
    invalid_request: "بيانات الاختيار غير صالحة — أعد اختيار الفترات من الجدول.",
    not_found:
      "لم نتمكّن من العثور على إحدى الفترات حالياً. حدّث جدول المواعيد لاختيار فترة متاحة أو اتصل بالملعب.",
    validation_error:
      "تعذّر حساب عرض السعر للاختيار الحالي (قد تكون إحدى الفترات غير متاحة، أو غير متتالية، أو تحتاج إعداد تسعير من الملعب). لم نُزل أي فترة تلقائياً — حدّث المواعيد أو اتصل بالملعب مباشرة.",
    grouped_quote_unsupported:
      "الخادم المتصل حالياً لا يؤكّد تسعير الفترات المتعددة معاً في عرض واحد، لذلك لم نعرض سعر فترة واحدة كإجمالي. احتفظنا باختيارك الكامل ويمكنك الاتصال بالملعب لتأكيد جميع الفترات.",
    rate_limited: "عدد محاولات كبير خلال وقت قصير. انتظر قليلاً ثم أعد المحاولة.",
    timeout: "انتهت مهلة الاتصال أثناء جلب السعر. يمكنك إعادة المحاولة أو الاتصال بالملعب.",
    network_error: "تعذّر الاتصال بالخادم حالياً. تحقّق من اتصالك وأعد المحاولة.",
    malformed_response:
      "استلمنا بيانات سعر غير مكتملة أو غير متسقة مع الفترات المختارة — لم نعرض أي مبلغ احترازياً. أعد المحاولة أو اتصل بالملعب.",
    config_error: "خدمة مراجعة السعر غير متاحة حالياً في بيئة التشغيل.",
    upstream_error: "حدث خطأ مؤقت من الخادم. أعد المحاولة أو اتصل بالملعب مباشرة.",
  },
};

const EN: PriceReviewCopy = {
  reviewPriceCta: "Review price",
  refreshingQuoteLabel: "Refreshing quote...",
  loadingQuoteLabel: "Loading official price breakdown...",
  panelEyebrow: "Online price review",
  panelTitle: "Amount & cancellation terms",
  pitchLabel: "Pitch",
  periodsCountLabel: "Periods",
  formatPeriodsCount: (count: number) =>
    count === 1 ? "1 period" : `${count} consecutive periods`,
  actualDateLabel: "Actual playing date",
  operatingDateLabel: "Venue operating date",
  endsNextDayPrefix: "Ends",
  timeLabel: "Time",
  durationLabel: "Duration",
  minutesUnit: "min",
  breakdownHeading: "Per-period breakdown",
  totalLabel: "Server total",
  dueAtBookingLabel: "Due at booking",
  remainingLabel: "Remaining balance",
  currencyLabel: "Currency",
  fullPaymentBadge: "Full payment due at booking",
  fullPaymentNote: "The full amount is due at booking · Remaining balance 0.",
  cancellationLabel: "Cancellation window",
  cancellationZero: "No cancellation window before start (0 hours)",
  cancellationHours: (hours: number) => {
    if (hours === 0) return "No cancellation window before start (0 hours)";
    if (hours === 1) return "Up to 1 hour before start";
    return `Up to ${hours} hours before start`;
  },
  noHoldDisclaimer:
    "This review does not hold the period, create a booking, or start any payment.",
  priceChangedTitle: "Price updated since your last view",
  priceChangedBody: (oldFormatted, newFormatted) =>
    `Previous estimate was ${oldFormatted}, and the current server quote is ${newFormatted}. Please review the updated amount before proceeding.`,
  itemPricesChangedTitle: "Individual period prices changed",
  itemPricesChangedSameTotalBody:
    "The total amount stayed the same, but one or more period prices changed compared with your previous estimate:",
  itemPriceChangedDetail: (windowLabel, oldFormatted, newFormatted) =>
    `${windowLabel}: ${oldFormatted} → ${newFormatted}`,
  refreshQuoteButton: "Refresh quote",
  changeTimeButton: "Change time",
  guestExplain:
    "Browsing and calling are always open to guests. Sign in with a player account to review the online price and booking terms for your full selection.",
  guestSignInCta: "Sign in to review price",
  differentOperatingDatesNotice:
    "Your selected periods span two different venue operating dates, so they cannot be priced together in one online quote. Your full selection remains intact — call the venue to confirm all periods.",
  rangeTooLargeNotice:
    "The number of selected periods exceeds the limit for a single price quote. Reduce the range or call the venue directly.",
  nonPlayerNotice:
    "Online price review is available for active player accounts only. You can still browse pitches and call venues directly.",
  signInAgainCta: "Sign in again",
  refreshTimesCta: "Refresh times",
  errorTitle: "Could not load price review",
  errorMessages: {
    unauthorized: "Your session expired or requires an active player sign-in to review the price.",
    forbidden: "This account cannot request player price reviews (an active player account is required).",
    invalid_request: "The selected periods are invalid — please pick your slots again.",
    not_found:
      "We could not find one of the selected periods right now. Refresh the schedule to pick available slots or call the venue.",
    validation_error:
      "A quote could not be calculated for this selection right now (a period may be unavailable, non-contiguous, or need a pricing configuration update by the venue). No period was removed automatically — refresh times or call the venue directly.",
    grouped_quote_unsupported:
      "The connected server does not yet confirm multi-period quotes together, so a single-period amount was not shown as the total. Your full selection remains intact — call the venue to confirm all periods.",
    rate_limited: "Too many quote requests in a short time. Please wait a moment and retry.",
    timeout: "The quote request timed out. Retry or call the venue directly.",
    network_error: "Could not reach the server right now. Check your connection and retry.",
    malformed_response:
      "We received incomplete or inconsistent quote data for your selection — no price was displayed for safety. Retry or call the venue.",
    config_error: "Online price review is unavailable in the current environment.",
    upstream_error: "A temporary server issue occurred. Retry or call the venue directly.",
  },
};

export function getPriceReviewCopy(locale: Locale): PriceReviewCopy {
  return locale === "en" ? EN : AR;
}
