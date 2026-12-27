import type { Locale } from "@/i18n/config";
import type { ApplicationFieldErrorCode } from "./validators";

export interface ApplicationCopy {
  readonly metaTitle: string;
  readonly metaDesc: string;
  readonly backToForVenues: string;
  readonly eyebrow: string;
  readonly title: string;
  readonly subtitle: string;
  readonly trialTitle: string;
  readonly trialBody: string;
  readonly reviewNoticeTitle: string;
  readonly reviewNoticeBody: string;
  readonly simLabel: string;
  readonly simPending: string;
  readonly simDupEmail: string;
  readonly simDupPhone: string;
  readonly simTimeout: string;
  // Sections
  readonly ownerSectionTitle: string;
  readonly ownerSectionNote: string;
  readonly ownerNameLabel: string;
  readonly ownerPhoneLabel: string;
  readonly ownerPhoneHint: string;
  readonly ownerEmailLabel: string;
  readonly ownerPasswordLabel: string;
  readonly ownerPasswordHint: string;
  readonly venueSectionTitle: string;
  readonly venueSectionNote: string;
  readonly venueNameLabel: string;
  readonly cityLabel: string;
  readonly cityPlaceholder: string;
  readonly addressLabel: string;
  readonly addressPlaceholder: string;
  readonly venuePhoneLabel: string;
  readonly venuePhoneHint: string;
  readonly optionalToggleOpen: string;
  readonly optionalToggleClose: string;
  readonly companyNameLabel: string;
  readonly descriptionLabel: string;
  readonly coordsTitle: string;
  readonly coordsHint: string;
  readonly latitudeLabel: string;
  readonly longitudeLabel: string;
  readonly preferencesSectionTitle: string;
  readonly preferredPlanLabel: string;
  readonly preferredPlanHint: string;
  readonly planNone: string;
  readonly planSubscription: string;
  readonly planCommission: string;
  readonly planHybrid: string;
  readonly logoLabel: string;
  readonly logoHint: string;
  readonly logoOptionalBadge: string;
  readonly logoReplace: string;
  readonly logoRemove: string;
  readonly logoPreviewAlt: string;
  // Actions & summary
  readonly reviewStepButton: string;
  readonly summaryTitle: string;
  readonly summarySubtitle: string;
  readonly summaryPasswordHidden: string;
  readonly summaryNoLogo: string;
  readonly summaryEditButton: string;
  readonly submitButton: string;
  readonly submittingButton: string;
  // States
  readonly errorSummaryTitle: string;
  readonly unconfiguredTitle: string;
  readonly unconfiguredBody: string;
  readonly ambiguousTitle: string;
  readonly ambiguousBody: string;
  readonly manualRetryWarning: string;
  readonly payloadTooLargeBody: string;
  readonly requestTooLargeBody: string;
  // Pending success
  readonly pendingBadge: string;
  readonly pendingTitle: string;
  readonly pendingBody: string;
  readonly pendingRefLabel: string;
  readonly pendingStatusLabel: string;
  readonly pendingStatusValue: string;
  readonly pendingOwnerStatusLabel: string;
  readonly pendingOwnerStatusValue: string;
  readonly pendingNoSessionNote: string;
  readonly pendingBackHome: string;
  readonly pendingExplore: string;
  // Field errors
  readonly fieldErrors: Readonly<Record<ApplicationFieldErrorCode, string>>;
  readonly dupEmailServerError: string;
  readonly dupPhoneServerError: string;
}

const AR: ApplicationCopy = {
  metaTitle: "تقديم طلب تسجيل ملعب | صفّارة",
  metaDesc: "سجّل بيانات المالك والملعب لإرسال طلب انضمام قيد المراجعة على صفّارة.",
  backToForVenues: "العودة لصفحة أصحاب الملاعب",
  eyebrow: "انضمام الملاعب · مراجعة قبل التفعيل",
  title: "سجّل ملعبك على صفّارة",
  subtitle:
    "أرسل بيانات المالك والملعب ليتم مراجعة طلبك. مدة المراجعة منفصلة تماماً عن تجربتك المجانية لمدة 30 يوماً التي تبدأ من تاريخ التفعيل فقط.",
  trialTitle: "30 يوماً مجاناً تبدأ من التفعيل",
  trialBody:
    "لا يتم تحصيل أي رسوم عند إرسال الطلب، ولا ننشر باقات أسعار ثابتة — يُتفق على شروط الاشتراك مباشرة بعد المراجعة وقبل الانتقال للخطة المدفوعة.",
  reviewNoticeTitle: "وضع المعاينة البصرية · محاكاة معزولة",
  reviewNoticeBody:
    "الإرسال هنا محلي للمعاينة فقط — لا تُرسل أي بيانات أو كلمات مرور إلى خادم فعلي ولا يُنشأ حساب حقيقي.",
  simLabel: "سيناريو المعاينة عند الإرسال:",
  simPending: "نجاح — طلب قيد المراجعة",
  simDupEmail: "بريد المالك مكرر (422)",
  simDupPhone: "هاتف المالك مكرر (422)",
  simTimeout: "انقطاع/انتهاء مهلة غير محسوم (504)",
  ownerSectionTitle: "بيانات المالك (خاصة وسرّية)",
  ownerSectionNote:
    "رقم وهاتف المالك خاصان بإدارة الحساب والتواصل الرسمي مع صفّارة — لا يظهران للاعبين.",
  ownerNameLabel: "اسم المالك أو المسؤول",
  ownerPhoneLabel: "هاتف المالك (خاص)",
  ownerPhoneHint: "أدخل الرقم كما هو مع الأصفار الأولى (حتى 20 حرفاً).",
  ownerEmailLabel: "البريد الإلكتروني للمالك",
  ownerPasswordLabel: "كلمة المرور",
  ownerPasswordHint: "8 أحرف على الأقل — لا تظهر في ملخص المراجعة ولا تُحفظ في المتصفح.",
  venueSectionTitle: "بيانات الملعب (تظهر للاعبين)",
  venueSectionNote: "رقم التواصل هنا هو الرقم العام الذي يراه اللاعبون للاتصال بالملعب.",
  venueNameLabel: "اسم الملعب أو المجمّع",
  cityLabel: "المدينة",
  cityPlaceholder: "مثال: Cairo أو القاهرة",
  addressLabel: "العنوان التفصيلي",
  addressPlaceholder: "المنطقة، الشارع، أقرب معلم",
  venuePhoneLabel: "رقم تواصل الملعب (عام للاعبين)",
  venuePhoneHint: "أدخل الرقم مع الأصفار الأولى (حتى 20 حرفاً).",
  optionalToggleOpen: "إظهار التفاصيل الاختيارية (الشركة، الوصف، الإحداثيات)",
  optionalToggleClose: "إخفاء التفاصيل الاختيارية",
  companyNameLabel: "اسم الشركة (اختياري)",
  descriptionLabel: "وصف مختصر للملعب والخدمات (اختياري)",
  coordsTitle: "إحداثيات الموقع (اختياري)",
  coordsHint: "أدخل خط العرض والطول معاً أو اتركهما فارغين.",
  latitudeLabel: "خط العرض (Latitude)",
  longitudeLabel: "خط الطول (Longitude)",
  preferencesSectionTitle: "تفضيل الاشتراك والشعار (اختياري)",
  preferredPlanLabel: "تفضيل نظام التعاون (اختياري وغير مُلزم)",
  preferredPlanHint: "مجرد تفضيل مبدئي لمناقشته أثناء المراجعة — لا يفرض أي سعر أو تعاقد.",
  planNone: "لم أحدد بعد — ناقشوني أثناء المراجعة",
  planSubscription: "اشتراك ثابت",
  planCommission: "عمولة",
  planHybrid: "مختلط (اشتراك + عمولة)",
  logoLabel: "شعار الملعب أو صورة تمهيدية",
  logoHint: "JPEG أو PNG أو WebP — بحد أقصى 4 ميجابايت للرفع المباشر الآمن (ويمكن الإرسال بدون شعار).",
  logoOptionalBadge: "اختياري",
  logoReplace: "استبدال الصورة",
  logoRemove: "إزالة الصورة",
  logoPreviewAlt: "معاينة الشعار المختار",
  reviewStepButton: "مراجعة البيانات قبل الإرسال",
  summaryTitle: "ملخص الطلب قبل الإرسال",
  summarySubtitle: "راجع بياناتك جيداً — يمكنك التعديل قبل إرسال الطلب للمراجعة.",
  summaryPasswordHidden: "تم تعيين كلمة مرور (مخفية لحمايتك)",
  summaryNoLogo: "بدون شعار (يمكن رفعه لاحقاً بعد التفعيل)",
  summaryEditButton: "تعديل البيانات",
  submitButton: "إرسال الطلب للمراجعة",
  submittingButton: "جاري إرسال الطلب...",
  errorSummaryTitle: "يُرجى مراجعة الحقول التالية",
  unconfiguredTitle: "بوابة إرسال الطلبات غير متصلة حالياً",
  unconfiguredBody:
    "لم يتم ربط خادم التسجيل في نسخة التشغيل الحالية. لم يتم إرسال أي بيانات أو إنشاء طلب وهمي.",
  ambiguousTitle: "تعذّر تأكيد استلام الطلب",
  ambiguousBody:
    "انتهت مهلة الاتصال قبل وصول رد مؤكد من الخادم. قد يكون الطلب قد سُجّل بالفعل، لذلك لا نعيد الإرسال تلقائياً لتجنّب التكرار.",
  manualRetryWarning:
    "قبل المحاولة مجدداً، تأكّد من استقرار اتصالك أو راجع بريدك الإلكتروني عند التفعيل. إذا كنت متأكداً، يمكنك إعادة الإرسال يدوياً.",
  payloadTooLargeBody:
    "حجم الشعار أو الطلب أكبر من الحد المسموح للرفع المباشر الآمن (4 ميجابايت). استبدل الصورة أو أزلها لإرسال الطلب بدون شعار.",
  requestTooLargeBody:
    "إجمالي حجم الطلب (الشعار مع النصوص والبيانات) يتجاوز الحد الأقصى المسموح (4.5 ميجابايت / 4,500,000 بايت). قلّل طول الوصف أو اختر صورة أصغر ثم أعد المحاولة.",
  pendingBadge: "طلب قيد المراجعة",
  pendingTitle: "تم استلام طلب تسجيل ملعبك للمراجعة",
  pendingBody:
    "شكراً لتقديمك على صفّارة. طلبك الآن قيد المراجعة من الفريق الإداري — لم يتم تفعيل الحساب أو بدء جلسة دخول أو بدء الـ 30 يوماً المجانية بعد.",
  pendingRefLabel: "رقم الطلب المرجعي",
  pendingStatusLabel: "حالة الملعب",
  pendingStatusValue: "قيد المراجعة",
  pendingOwnerStatusLabel: "حالة حساب المالك",
  pendingOwnerStatusValue: "غير مفعّل حتى الموافقة",
  pendingNoSessionNote:
    "لا تبدأ التجربة المجانية لمدة 30 يوماً إلا بعد الموافقة الرسمية وتفعيل الملعب.",
  pendingBackHome: "العودة للرئيسية",
  pendingExplore: "تصفّح الملاعب كزائر",
  fieldErrors: {
    required: "هذا الحقل مطلوب.",
    max_length: "النص أطول من الحد المسموح.",
    min_length: "كلمة المرور يجب أن تكون 8 أحرف على الأقل.",
    invalid_email: "أدخل بريداً إلكترونياً صحيحاً.",
    invalid_number: "أدخل رقماً عشرياً صحيحاً.",
    pair_required: "يجب إدخال خط العرض والطول معاً.",
    lat_range: "خط العرض يجب أن يكون بين -90 و90.",
    lng_range: "خط الطول يجب أن يكون بين -180 و180.",
    invalid_plan: "اختر تفضيلاً صحيحاً من القائمة.",
    invalid_logo_type: "صيغة الصورة غير مدعومة. استخدم JPEG أو PNG أو WebP.",
    logo_exceeds_backend_limit: "حجم الصورة يتجاوز حد 5 ميجابايت. اختر صورة أصغر أو أزلها.",
    logo_exceeds_transport_budget:
      "حجم الصورة يتجاوز حد الرفع المباشر الآمن (4 ميجابايت). استبدلها بصورة أصغر أو أرسل بدون شعار.",
    request_exceeds_transport_budget:
      "إجمالي حجم الطلب يتجاوز الحد الأقصى المسموح (4.5 ميجابايت / 4,500,000 بايت). قلّل النصوص أو اختر صورة أصغر.",
  },
  dupEmailServerError: "البريد الإلكتروني للمالك مسجّل بالفعل — استخدم بريداً آخر.",
  dupPhoneServerError: "رقم هاتف المالك مسجّل بالفعل — استخدم رقماً آخر.",
};

const EN: ApplicationCopy = {
  metaTitle: "Apply to list your venue | Suffara",
  metaDesc: "Submit owner and venue details for review on Suffara.",
  backToForVenues: "Back to For Venues",
  eyebrow: "Venue onboarding · Reviewed before activation",
  title: "Apply to list your venue",
  subtitle:
    "Send your owner and venue details for review. Review time is separate from your 30-day free trial, which starts only on activation.",
  trialTitle: "30 days free from activation",
  trialBody:
    "No payment is collected when applying and no fixed public prices are published — subscription terms are agreed directly during review.",
  reviewNoticeTitle: "Visual Review Mode · Isolated Simulation",
  reviewNoticeBody:
    "Submissions run locally for review only — no credentials or files reach a live server and no real account is created.",
  simLabel: "Review outcome to simulate:",
  simPending: "Success — pending review",
  simDupEmail: "Duplicate owner email (422)",
  simDupPhone: "Duplicate owner phone (422)",
  simTimeout: "Uncertain timeout (504)",
  ownerSectionTitle: "Owner details (private)",
  ownerSectionNote:
    "Owner email and phone stay private for account access and official communication — never shown publicly to players.",
  ownerNameLabel: "Owner full name",
  ownerPhoneLabel: "Owner phone (private)",
  ownerPhoneHint: "Leading zeros are preserved (up to 20 characters).",
  ownerEmailLabel: "Owner email",
  ownerPasswordLabel: "Password",
  ownerPasswordHint: "At least 8 characters — hidden from the summary and never persisted in storage.",
  venueSectionTitle: "Venue details (public to players)",
  venueSectionNote: "This venue phone number is what players dial to confirm bookings.",
  venueNameLabel: "Venue or complex name",
  cityLabel: "City",
  cityPlaceholder: "e.g. Cairo",
  addressLabel: "Street address",
  addressPlaceholder: "District, street, nearest landmark",
  venuePhoneLabel: "Venue contact phone (public)",
  venuePhoneHint: "Leading zeros are preserved (up to 20 characters).",
  optionalToggleOpen: "Show optional details (company, description, coordinates)",
  optionalToggleClose: "Hide optional details",
  companyNameLabel: "Company name (optional)",
  descriptionLabel: "Short venue description (optional)",
  coordsTitle: "Map coordinates (optional)",
  coordsHint: "Supply both latitude and longitude together, or leave both blank.",
  latitudeLabel: "Latitude",
  longitudeLabel: "Longitude",
  preferencesSectionTitle: "Plan preference & logo (optional)",
  preferredPlanLabel: "Preferred collaboration model (optional, nonbinding)",
  preferredPlanHint: "An initial preference to discuss during review — no price or contract is implied.",
  planNone: "Undecided — discuss during review",
  planSubscription: "Fixed subscription",
  planCommission: "Commission",
  planHybrid: "Hybrid (subscription + commission)",
  logoLabel: "Venue logo or preview image",
  logoHint: "JPEG, PNG, or WebP — up to 4 MB for safe direct upload (you can submit without a logo).",
  logoOptionalBadge: "Optional",
  logoReplace: "Replace image",
  logoRemove: "Remove image",
  logoPreviewAlt: "Selected logo preview",
  reviewStepButton: "Review details before submitting",
  summaryTitle: "Review your application",
  summarySubtitle: "Double-check everything below before submitting for review.",
  summaryPasswordHidden: "Password entered (hidden for security)",
  summaryNoLogo: "No logo attached (can be added after activation)",
  summaryEditButton: "Edit details",
  submitButton: "Submit application for review",
  submittingButton: "Submitting application...",
  errorSummaryTitle: "Please review the highlighted fields",
  unconfiguredTitle: "Application submission is not connected",
  unconfiguredBody:
    "No registration API origin is configured in this build. Nothing was submitted and no fake approval was created.",
  ambiguousTitle: "Submission outcome could not be confirmed",
  ambiguousBody:
    "The request timed out before receiving a confirmed response. Your application may already have been saved, so we never auto-retry.",
  manualRetryWarning:
    "Check your connection before trying again manually to avoid duplicate submissions.",
  payloadTooLargeBody:
    "The selected logo or payload exceeds the safe 4 MB direct upload budget. Replace it with a smaller file or remove it to submit without a logo.",
  requestTooLargeBody:
    "The total request size (logo plus text fields) exceeds the 4.5 MB (4,500,000-byte) limit. Shorten the text or choose a smaller image and try again.",
  pendingBadge: "Pending review",
  pendingTitle: "Your venue application is pending review",
  pendingBody:
    "Thanks for applying to Suffara. Our team will review your submission — no login session, activation, or 30-day trial has started yet.",
  pendingRefLabel: "Application reference",
  pendingStatusLabel: "Venue status",
  pendingStatusValue: "Pending review",
  pendingOwnerStatusLabel: "Owner account status",
  pendingOwnerStatusValue: "Inactive until approved",
  pendingNoSessionNote:
    "Your 30-day free trial starts only after your venue is officially approved and activated.",
  pendingBackHome: "Back to home",
  pendingExplore: "Browse pitches as a guest",
  fieldErrors: {
    required: "This field is required.",
    max_length: "Value exceeds the maximum allowed length.",
    min_length: "Password must be at least 8 characters.",
    invalid_email: "Enter a valid email address.",
    invalid_number: "Enter a valid decimal number.",
    pair_required: "Provide both latitude and longitude together.",
    lat_range: "Latitude must be between -90 and 90.",
    lng_range: "Longitude must be between -180 and 180.",
    invalid_plan: "Choose a valid option from the list.",
    invalid_logo_type: "Unsupported image format. Use JPEG, PNG, or WebP.",
    logo_exceeds_backend_limit: "Image exceeds the 5 MB limit. Choose a smaller file or remove it.",
    logo_exceeds_transport_budget:
      "Image exceeds the safe 4 MB direct upload budget. Replace it with a smaller file or submit without a logo.",
    request_exceeds_transport_budget:
      "Total request size exceeds the 4.5 MB (4,500,000-byte) limit. Shorten the text fields or choose a smaller image.",
  },
  dupEmailServerError: "This owner email address is already registered — please use a different email.",
  dupPhoneServerError: "This owner phone number is already registered — please use a different phone number.",
};

export function getApplicationCopy(locale: Locale): ApplicationCopy {
  return locale === "en" ? EN : AR;
}
