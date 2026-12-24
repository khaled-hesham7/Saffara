import type { Locale } from "@/i18n/config";
import type { S04CallSummaryLabels, TimeSlotItem } from "@/components/suffara";

export interface ShowcaseCopy {
  readonly banner: string;
  readonly heading: string;
  readonly lead: string;
  readonly scopeNotice: string;
  readonly previewDirLegend: string;
  readonly previewThemeLegend: string;
  readonly themeLightLabel: string;
  readonly themeDarkLabel: string;
  readonly themeScopeNote: string;
  readonly tokensTitle: string;
  readonly tokensLead: string;
  readonly buttonsTitle: string;
  readonly buttonsLead: string;
  readonly btnPrimary: string;
  readonly btnSecondary: string;
  readonly btnOutline: string;
  readonly btnQuiet: string;
  readonly btnDestructive: string;
  readonly btnAccent: string;
  readonly btnPendingTest: string;
  readonly btnPendingLabel: string;
  readonly btnClickCount: string;
  readonly btnDisabled: string;
  readonly btnDisabledReason: string;
  readonly iconBtnLabel: string;
  readonly copySampleLabel: string;
  readonly copyCopiedLabel: string;
  readonly copyFailedLabel: string;
  readonly textLinkLabel: string;
  readonly fieldsTitle: string;
  readonly fieldsLead: string;
  readonly textFieldLabel: string;
  readonly textFieldHint: string;
  readonly textFieldError: string;
  readonly textFieldPlaceholder: string;
  readonly phoneFieldLabel: string;
  readonly phoneFieldHint: string;
  readonly moneyFieldLabel: string;
  readonly moneyFieldHint: string;
  readonly moneyFieldError: string;
  readonly moneyFieldEmptyError: string;
  readonly moneyFieldFormatError: string;
  readonly moneyFieldRemainingLabel: string;
  readonly moneyFieldShowcaseScope: string;
  readonly numberFieldLabel: string;
  readonly numberFieldReadOnly: string;
  readonly readOnlyTag: string;
  readonly selectLabel: string;
  readonly selectPlaceholder: string;
  readonly sportFootball: string;
  readonly sportPadel: string;
  readonly sportTennis: string;
  readonly paymentLegend: string;
  readonly paymentHint: string;
  readonly paymentError: string;
  readonly paymentFull: string;
  readonly paymentDeposit: string;
  readonly paymentUnpaid: string;
  readonly validateBtn: string;
  readonly checkboxLabel: string;
  readonly checkboxDesc: string;
  readonly badgesTitle: string;
  readonly badges: {
    readonly available: string;
    readonly selected: string;
    readonly booked: string;
    readonly deposit: string;
    readonly recurring: string;
    readonly locked: string;
    readonly cancelled: string;
    readonly unknown: string;
  };
  readonly tableTitle: string;
  readonly tableLead: string;
  readonly tableCaption: string;
  readonly colTime: string;
  readonly colDate: string;
  readonly colStatus: string;
  readonly colCustomer: string;
  readonly colPrice: string;
  readonly colAction: string;
  readonly tableSelectBtn: string;
  readonly tableSelectedBtn: string;
  readonly overlaysTitle: string;
  readonly overlaysLead: string;
  readonly openSheetBtn: string;
  readonly sheetTitle: string;
  readonly sheetDesc: string;
  readonly sheetBody: string;
  readonly sheetCloseLabel: string;
  readonly sheetDoneBtn: string;
  readonly openConfirmBtn: string;
  readonly confirmTitle: string;
  readonly confirmItem: string;
  readonly confirmEffect: string;
  readonly confirmCancel: string;
  readonly confirmAction: string;
  readonly confirmPending: string;
  readonly confirmDoneNotice: string;
  readonly feedbackTitle: string;
  readonly alertInfoTitle: string;
  readonly alertInfoDesc: string;
  readonly alertSuccessTitle: string;
  readonly alertWarningTitle: string;
  readonly alertDangerTitle: string;
  readonly showToastBtn: string;
  readonly toastMsg: string;
  readonly toastDismiss: string;
  readonly loadingLabel: string;
  readonly emptyTitle: string;
  readonly emptyDesc: string;
  readonly emptyAction: string;
  readonly errorTitle: string;
  readonly errorDesc: string;
  readonly errorRetry: string;
  readonly retryFeedback: string;
  readonly s04Title: string;
  readonly s04PitchName: string;
  readonly s04Labels: S04CallSummaryLabels;
  readonly legacyLinkLabel: string;
}

const AR_COPY: ShowcaseCopy = {
  banner: "معرض مكونات M02 · بيانات تجريبية وهمية فقط · محجوب في الإنتاج العادي",
  heading: "مكتبة مكونات Suffara المشتركة (Floodlights)",
  lead: "صفحة عرض تفاعلية معزولة لاختبار المكونات الحقيقية في العربي RTL والإنجليزي LTR باستخدام لوحة المفاتيح وحالات التحميل والخطأ والبيانات الطويلة.",
  scopeNotice:
    "لا توجد أي استدعاءات API أو مصادقة أو حجوزات حقيقية أو قرار نهائي لتفعيل الوضع الداكن العالمي قبل اعتماد النموذج التفاعلي في M04.",
  previewDirLegend: "اتجاه المعاينة",
  previewThemeLegend: "عينة الألوان",
  themeLightLabel: "فاتح",
  themeDarkLabel: "داكن",
  themeScopeNote: "تبديل محلي داخل قسم العينات فقط — ليس إعداداً عاماً للمنتج.",
  tokensTitle: "1. عينات الألوان والخطوط (Floodlights · A)",
  tokensLead:
    "الألوان تُستهلك عبر الأدوار الدلالية فقط. خط Alexandria للعربي والواجهة، و Barlow Condensed لعناوين الحملات الإنجليزية القصيرة فقط.",
  buttonsTitle: "2. الأزرار والروابط وعناصر النسخ",
  buttonsLead:
    "ارتفاع 44px على الأقل، قفل تلقائي ضد الضغط المزدوج أثناء الانتظار، وشرح مرئي بجانب الأزرار المعطّلة.",
  btnPrimary: "إجراء أساسي",
  btnSecondary: "إجراء الاتصال",
  btnOutline: "إطار ثانوي",
  btnQuiet: "هادئ",
  btnDestructive: "إجراء إلغاء",
  btnAccent: "تمييز الحملة",
  btnPendingTest: "اختبار منع التكرار",
  btnPendingLabel: "جاري الحفظ...",
  btnClickCount: "عدد الضغطات",
  btnDisabled: "غير متاح الآن",
  btnDisabledReason: "يتطلب اختيار موعد متاح أولاً.",
  iconBtnLabel: "اتصال هاتفي تجريبي",
  copySampleLabel: "نسخ الرقم",
  copyCopiedLabel: "تم النسخ",
  copyFailedLabel: "انسخ يدوياً",
  textLinkLabel: "فتح لوحة TailAdmin المحفوظة",
  fieldsTitle: "3. الحقول ومجموعات الاختيار والأرقام",
  fieldsLead:
    "حقول أصلية مرتبطة بتسميات واضحة وأخطاء تحقّق، مع تطبيع الأرقام العربية (٠–٩) وفصل الصفر الفعلي عن الحقل الفارغ.",
  textFieldLabel: "اسم العميل الكامل",
  textFieldHint: "مثال: محمد عبد الرحمن إبراهيم (اختبار التفاف الأسماء الطويلة)",
  textFieldError: "برجاء إدخال اسم العميل المكوّن من حرفين على الأقل.",
  textFieldPlaceholder: "اكتب الاسم هنا",
  phoneFieldLabel: "رقم الهاتف (مع الصفر البادئ)",
  phoneFieldHint: "يحافظ على اتجاه LTR والصفر الأول.",
  moneyFieldLabel: "المبلغ المدفوع (عربون)",
  moneyFieldHint: "الفراغ يختلف عن 0. عجلة الماوس لا تغيّر القيمة. يقبل الأرقام العربية واللاتينية بحد أقصى خانتين عشريتين.",
  moneyFieldError: "في هذا المثال التجريبي فقط، يجب أن يكون المبلغ بين 0 و 400 جنيه.",
  moneyFieldEmptyError: "أدخل مبلغاً أو اكتب 0 صراحةً.",
  moneyFieldFormatError: "أدخل رقماً عشرياً صحيحاً بدون فواصل أو أسس علمية أو صيغ ست عشرية (بحد أقصى خانتين عشريتين).",
  moneyFieldRemainingLabel: "المتبقي (حساب دقيق بالقروش)",
  moneyFieldShowcaseScope: "مثال معزول فقط (سقف 0–400 هنا ليس قاعدة عمل عامة).",
  numberFieldLabel: "سعر الساعة (للقراءة فقط)",
  numberFieldReadOnly: "400",
  readOnlyTag: "للقراءة فقط",
  selectLabel: "نوع الرياضة",
  selectPlaceholder: "اختر الرياضة",
  sportFootball: "كرة قدم",
  sportPadel: "بادل",
  sportTennis: "تنس",
  paymentLegend: "نية الدفع عند التسجيل اليدوي",
  paymentHint: "لا يوجد خيار محدد مسبقاً لتجنب أخطاء التسجيل.",
  paymentError: "يجب اختيار حالة الدفع قبل المتابعة.",
  paymentFull: "مدفوع بالكامل (400)",
  paymentDeposit: "عربون (100 مدفوع / 300 متبقي)",
  paymentUnpaid: "غير مدفوع (400 متبقي)",
  validateBtn: "تحقّق من الحقول",
  checkboxLabel: "تأكيد أنني أتحقّق من نموذج تجريبي فقط",
  checkboxDesc: "لا يتم إرسال أي بيانات أو حفظها على أي خادم.",
  badgesTitle: "4. شارات الحالة (أيقونة + نص + لون)",
  badges: {
    available: "متاح",
    selected: "محدد",
    booked: "محجوز",
    deposit: "عربون",
    recurring: "حجز أسبوعي",
    locked: "مغلق",
    cancelled: "ملغي",
    unknown: "غير معروف",
  },
  tableTitle: "5. جدول منضبط (تنظيم C بألوان Floodlights) وقائمة موبايل",
  tableLead:
    "على الشاشات الواسعة جدول دلالي بمحاذاة ثابتة للأرقام، وعلى الهواتف قائمة مدمجة مكافئة بنفس البيانات والإجراءات.",
  tableCaption: "عينة وردية الخميس 2026-12-24 (بيانات وهمية)",
  colTime: "الوقت",
  colDate: "التاريخ الفعلي",
  colStatus: "الحالة",
  colCustomer: "العميل / المجموعة",
  colPrice: "السعر",
  colAction: "الإجراء",
  tableSelectBtn: "تحديد",
  tableSelectedBtn: "محدد",
  overlaysTitle: "6. اللوح الجانبي (Sheet) ومربع التأكيد",
  overlaysLead:
    "يدعم حبس التركيز داخل النافذة (Focus trap)، الإغلاق بـ Escape، إعادة التركيز لزر الفتح، وبداية التركيز على خيار الإلغاء الآمن في الحذف/الإلغاء.",
  openSheetBtn: "فتح لوح المراجعة",
  sheetTitle: "تفاصيل الموعد التجريبي",
  sheetDesc: "مثال معزول للوح الجانبي المرسى عند نهاية القراءة.",
  sheetBody:
    "جرّب الضغط على Tab للتنقل داخل النافذة، ثم Escape لإغلاقها وملاحظة عودة التركيز تلقائياً إلى الزر الذي فتحها.",
  sheetCloseLabel: "إغلاق اللوح",
  sheetDoneBtn: "إغلاق",
  openConfirmBtn: "اختبار تأكيد إلغاء",
  confirmTitle: "تأكيد إلغاء تجريبي",
  confirmItem: "ملعب 1 · الجمعة 25 ديسمبر · 01:00–02:00",
  confirmEffect:
    "هذا إجراء محاكاة محلي فقط ولن يغيّر أي بيانات حقيقية أو يحوّل أي مبالغ.",
  confirmCancel: "تراجع (الاختيار الآمن)",
  confirmAction: "تأكيد الإلغاء التجريبي",
  confirmPending: "جاري التأكيد...",
  confirmDoneNotice: "تم تنفيذ المحاكاة المحلية للتأكيد بنجاح.",
  feedbackTitle: "7. التنبيهات وحالات التحميل والفراغ والخطأ",
  alertInfoTitle: "تنبيه إرشادي",
  alertInfoDesc: "يمكنك حفظ الرابط أو تجربة تغيير الاتجاه دون فقدان السياق.",
  alertSuccessTitle: "تم النسخ محلياً بنجاح (مثال بصري فقط).",
  alertWarningTitle: "بيانات جزئية: تعذّر قراءة ساعات اليوم السابق.",
  alertDangerTitle: "تعارض محاكاة: تغيّر سعر هذا الموعد منذ آخر قراءة.",
  showToastBtn: "إظهار إشعار Toast",
  toastMsg: "تم تحديث العينة المحلية دون إرسال أي طلب.",
  toastDismiss: "إخفاء الإشعار",
  loadingLabel: "جاري تحميل عينة المواعيد...",
  emptyTitle: "لا توجد مواعيد مطابقة للفلتر",
  emptyDesc: "جرّب إعادة ضبط الفلتر أو اختيار تاريخ آخر.",
  emptyAction: "إعادة الضبط",
  errorTitle: "تعذّر تحميل العينة",
  errorDesc: "هذا مثال بصري لحالة الخطأ مع إجراء إعادة محاولة واضح.",
  errorRetry: "إعادة المحاولة",
  retryFeedback: "تم النقر على إعادة المحاولة (محاكاة محلية).",
  s04Title: "8. مكوّن ملخص اتصال الزائر (S04 — بيانات وهمية)",
  s04PitchName: "ملعب الأضواء التجريبي (خماسي · نجيل صناعي)",
  s04Labels: {
    fictionalBanner: "بيانات وهمية · S04 Showcase فقط",
    heading: "اختر الموعد واتصل للتأكيد",
    pitchLabel: "الملعب",
    operatingShiftNote: "يوم التشغيل",
    selectedHeading: "ملخص الاختيار الحالي",
    noSelectionTitle: "لم يتم اختيار موعد",
    noSelectionBody: "يمكنك الاتصال للاستفسار العام أو اختيار موعد متاح.",
    staleTitle: "البيانات تحتاج تحديثاً",
    staleBody:
      "تغيّرت حالة هذا الموعد منذ آخر قراءة (محاكاة). اختر موعداً آخر أو أعد العرض.",
    dateLabel: "التاريخ الفعلي",
    timeLabel: "الوقت",
    durationLabel: "المدة",
    onlinePriceLabel: "سعر الأونلاين المعروض",
    callCtaLabel: "اتصل لتأكيد الميعاد والسعر",
    callDemoNotice:
      "محاكاة فقط: الزر في M02 لا يجري اتصالاً حقيقياً ولا ينشئ أي حجز.",
    callDisclaimer:
      "الضغط على اتصال لا يحجز الموعد، ولا يضمن السعر المعروض، ولا ينشئ طلباً. الموظف يؤكد السعر والموعد النهائي هاتفياً (D05).",
    phoneFallbackLabel: "رقم الهاتف للاتصال اليدوي (وهمي):",
    copyPhoneLabel: "نسخ الرقم",
    copiedPhoneLabel: "تم النسخ",
    copyFailedLabel: "انسخ يدوياً",
    simulateStaleLabel: "محاكاة بيانات قديمة",
    restoreSlotsLabel: "استعادة المواعيد",
    overnightBadge: "بعد منتصف الليل (D29)",
    selector: {
      legend: "المواعيد التجريبية المتاحة",
      selectedLabel: "محدد",
      availableLabel: "متاح",
      unavailableLabel: "غير متاح",
      staleLabel: "يحتاج تحديث",
      overnightLabel: "اليوم التالي",
      durationUnit: "دقيقة",
      clearSelectionLabel: "مسح الاختيار",
      onlinePriceLabel: "سعر أونلاين",
    },
  },
  legacyLinkLabel: "فتح لوحة TailAdmin المحفوظة",
};

const EN_COPY: ShowcaseCopy = {
  banner: "M02 component showcase · fictional data only · blocked in normal prod",
  heading: "Suffara shared component library (Floodlights)",
  lead: "Isolated interactive showcase exercising real reusable components in Arabic RTL and English LTR with keyboard navigation, loading/error states, and long content.",
  scopeNotice:
    "No live APIs, no auth, no real bookings, and no global dark-mode product decision before M04 prototype approval.",
  previewDirLegend: "Preview direction",
  previewThemeLegend: "Token sample",
  themeLightLabel: "Light",
  themeDarkLabel: "Dark",
  themeScopeNote: "Scoped locally to the token sample card only — not a global setting.",
  tokensTitle: "1. Color tokens and typography (Floodlights · A)",
  tokensLead:
    "Colors are consumed through semantic roles only. Alexandria serves Arabic and regular-width UI; Barlow Condensed is reserved for short English campaign lines.",
  buttonsTitle: "2. Buttons, links, and copy controls",
  buttonsLead:
    "Minimum 44px height, automatic duplicate-click lock while pending, and visible nearby explanations for disabled actions.",
  btnPrimary: "Primary action",
  btnSecondary: "Call action",
  btnOutline: "Secondary outline",
  btnQuiet: "Quiet",
  btnDestructive: "Cancel action",
  btnAccent: "Campaign accent",
  btnPendingTest: "Test duplicate lock",
  btnPendingLabel: "Saving...",
  btnClickCount: "Clicks recorded",
  btnDisabled: "Unavailable now",
  btnDisabledReason: "Select an available time slot first.",
  iconBtnLabel: "Simulated phone action",
  copySampleLabel: "Copy number",
  copyCopiedLabel: "Copied",
  copyFailedLabel: "Copy manually",
  textLinkLabel: "Open preserved TailAdmin dashboard",
  fieldsTitle: "3. Fields, choice groups, and numerals",
  fieldsLead:
    "Native controls with persistent labels and linked errors, Arabic-Indic digit normalization (٠–٩), and empty kept distinct from zero.",
  textFieldLabel: "Customer full name",
  textFieldHint: "Example: Mohamed Abdelrahman Ibrahim (long-name wrapping test)",
  textFieldError: "Enter a customer name of at least 2 characters.",
  textFieldPlaceholder: "Enter name",
  phoneFieldLabel: "Phone number (leading zero preserved)",
  phoneFieldHint: "Stays LTR with leading zero intact.",
  moneyFieldLabel: "Deposit received",
  moneyFieldHint: "Blank differs from 0. Mouse wheel never alters a charge. Accepts Arabic or Latin digits up to 2 decimal places.",
  moneyFieldError: "In this fictional showcase example only, amount must be between 0 and 400 EGP.",
  moneyFieldEmptyError: "Enter an amount or enter 0 explicitly.",
  moneyFieldFormatError: "Enter a valid decimal without commas, scientific notation, hex prefixes, or extra decimals (max 2 places).",
  moneyFieldRemainingLabel: "Balance due (exact minor-unit math)",
  moneyFieldShowcaseScope: "Showcase example only (0–400 cap is not a global business rule).",
  numberFieldLabel: "Hourly rate (read-only)",
  numberFieldReadOnly: "400",
  readOnlyTag: "Read-only",
  selectLabel: "Sport type",
  selectPlaceholder: "Choose a sport",
  sportFootball: "Football",
  sportPadel: "Padel",
  sportTennis: "Tennis",
  paymentLegend: "Payment intent (manual entry)",
  paymentHint: "No option is preselected to avoid accidental recording errors.",
  paymentError: "Select a payment intent before continuing.",
  paymentFull: "Paid in full (400)",
  paymentDeposit: "Deposit (100 paid / 300 due)",
  paymentUnpaid: "Unpaid (400 due)",
  validateBtn: "Validate fields",
  checkboxLabel: "Confirm this is an isolated component test",
  checkboxDesc: "Nothing is submitted or stored on any server.",
  badgesTitle: "4. Status badges (icon + text + token)",
  badges: {
    available: "Available",
    selected: "Selected",
    booked: "Booked",
    deposit: "Deposit",
    recurring: "Weekly",
    locked: "Locked",
    cancelled: "Cancelled",
    unknown: "Unknown",
  },
  tableTitle: "5. Precision table (C discipline, Floodlights palette) & compact list",
  tableLead:
    "Desktop renders a semantic table with aligned numerics; narrow screens render an equivalent labeled record list with the same actions.",
  tableCaption: "Sample Thursday shift 2026-12-24 (fictional data)",
  colTime: "Time",
  colDate: "Actual date",
  colStatus: "Status",
  colCustomer: "Customer / group",
  colPrice: "Price",
  colAction: "Action",
  tableSelectBtn: "Select",
  tableSelectedBtn: "Selected",
  overlaysTitle: "6. Sheet drawer & confirmation dialog",
  overlaysLead:
    "Includes Tab focus trap, Escape dismissal, focus restoration to the trigger, and safe initial focus on Cancel for destructive dialogs.",
  openSheetBtn: "Open review sheet",
  sheetTitle: "Sample slot details",
  sheetDesc: "Isolated drawer anchored at the logical reading end.",
  sheetBody:
    "Press Tab to move inside the dialog, then Escape to close and verify focus returns cleanly to the opening trigger.",
  sheetCloseLabel: "Close sheet",
  sheetDoneBtn: "Close",
  openConfirmBtn: "Test cancel confirmation",
  confirmTitle: "Confirm sample cancellation",
  confirmItem: "Pitch 1 · Friday 25 Dec · 01:00–02:00",
  confirmEffect:
    "Local simulation only — does not alter any real record or transfer funds.",
  confirmCancel: "Keep (safe choice)",
  confirmAction: "Confirm simulation",
  confirmPending: "Confirming...",
  confirmDoneNotice: "Local confirmation simulation completed.",
  feedbackTitle: "7. Alerts, loading, empty, and error states",
  alertInfoTitle: "Informational notice",
  alertInfoDesc: "Switch direction or language while keeping context intact.",
  alertSuccessTitle: "Copied locally (visual sample only).",
  alertWarningTitle: "Partial data: prior day operating hours could not be read.",
  alertDangerTitle: "Simulated conflict: this slot price changed since last read.",
  showToastBtn: "Show Toast notice",
  toastMsg: "Local sample state updated with zero network requests.",
  toastDismiss: "Dismiss notice",
  loadingLabel: "Loading sample slots...",
  emptyTitle: "No slots match this filter",
  emptyDesc: "Reset filters or choose another operating date.",
  emptyAction: "Reset filters",
  errorTitle: "Could not load sample",
  errorDesc: "Visual sample of an error state with an explicit retry action.",
  errorRetry: "Retry",
  retryFeedback: "Retry clicked (local simulation).",
  s04Title: "8. S04 guest call summary component (fictional data)",
  s04PitchName: "Floodlights Demo Pitch (5-a-side · Turf)",
  s04Labels: {
    fictionalBanner: "Fictional data · S04 showcase only",
    heading: "Choose a time and call to confirm",
    pitchLabel: "Pitch",
    operatingShiftNote: "Operating day",
    selectedHeading: "Selected time summary",
    noSelectionTitle: "No time selected",
    noSelectionBody: "You can call for general availability or select a slot.",
    staleTitle: "Selection needs refresh",
    staleBody:
      "This slot status changed since the last read (simulated). Pick another slot or refresh.",
    dateLabel: "Actual date",
    timeLabel: "Time",
    durationLabel: "Duration",
    onlinePriceLabel: "Displayed online price",
    callCtaLabel: "Call to confirm time and price",
    callDemoNotice:
      "Simulation only: this M02 button never places a real call or creates a booking.",
    callDisclaimer:
      "Calling does not hold a slot, guarantee the displayed price, or create a request. Staff confirm final details by phone (D05).",
    phoneFallbackLabel: "Manual phone number (fictional):",
    copyPhoneLabel: "Copy number",
    copiedPhoneLabel: "Copied",
    copyFailedLabel: "Copy manually",
    simulateStaleLabel: "Simulate stale slot",
    restoreSlotsLabel: "Restore slots",
    overnightBadge: "After midnight (D29)",
    selector: {
      legend: "Sample available times",
      selectedLabel: "Selected",
      availableLabel: "Available",
      unavailableLabel: "Unavailable",
      staleLabel: "Needs refresh",
      overnightLabel: "Next day",
      durationUnit: "min",
      clearSelectionLabel: "Clear selection",
      onlinePriceLabel: "Online price",
    },
  },
  legacyLinkLabel: "Open preserved TailAdmin dashboard",
};

export function getShowcaseCopy(locale: Locale): ShowcaseCopy {
  return locale === "ar" ? AR_COPY : EN_COPY;
}

export function getFictionalS04Slots(locale: Locale): TimeSlotItem[] {
  return [
    {
      id: "slot-2300",
      actualDate: "2026-12-24",
      startClock: "23:00",
      endClock: "00:00",
      durationMinutes: 60,
      onlinePrice: 350,
      state: "available",
      isOvernightRollover: false,
    },
    {
      id: "slot-0000",
      actualDate: "2026-12-25",
      startClock: "00:00",
      endClock: "01:00",
      durationMinutes: 60,
      onlinePrice: 400,
      state: "unavailable",
      isOvernightRollover: true,
      reason:
        locale === "ar"
          ? "غير متاح أونلاين — يُرجى الاتصال للاستفسار."
          : "Unavailable online — call to confirm.",
    },
    {
      id: "slot-0100",
      actualDate: "2026-12-25",
      startClock: "01:00",
      endClock: "02:00",
      durationMinutes: 60,
      onlinePrice: 400,
      state: "available",
      isOvernightRollover: true,
    },
  ];
}
