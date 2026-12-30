import type { Locale } from "@/i18n/config";
import type { AuthOutcomeKind } from "./types";
import type { AuthFieldErrorCode } from "./validators";

export interface AuthCopy {
  readonly loginMetaTitle: string;
  readonly loginMetaDesc: string;
  readonly registerMetaTitle: string;
  readonly registerMetaDesc: string;
  readonly loginEyebrow: string;
  readonly loginTitle: string;
  readonly loginSubtitle: string;
  readonly registerEyebrow: string;
  readonly registerTitle: string;
  readonly registerSubtitle: string;
  readonly identifierLabel: string;
  readonly identifierPlaceholder: string;
  readonly passwordLabel: string;
  readonly passwordHintLogin: string;
  readonly passwordHintRegister: string;
  readonly showPassword: string;
  readonly hidePassword: string;
  readonly nameLabel: string;
  readonly phoneLabel: string;
  readonly phoneHint: string;
  readonly emailLabel: string;
  readonly signInButton: string;
  readonly signingInButton: string;
  readonly createAccountButton: string;
  readonly creatingAccountButton: string;
  readonly noAccountPrompt: string;
  readonly createPlayerLink: string;
  readonly haveAccountPrompt: string;
  readonly signInLink: string;
  readonly browseGuestLink: string;
  readonly venueOwnerPrompt: string;
  readonly venueOwnerGuidance: string;
  readonly venueOwnerApplyLink: string;
  readonly errorSummaryTitle: string;
  readonly registerErrorSummaryTitle: string;
  readonly reviewBannerTitle: string;
  readonly reviewBannerBody: string;
  readonly fieldErrors: Readonly<Record<AuthFieldErrorCode, string>>;
  readonly dupEmailError: string;
  readonly dupPhoneError: string;
  readonly outcomes: Readonly<
    Record<
      Exclude<AuthOutcomeKind, "active">,
      { readonly title: string; readonly body: string }
    >
  >;
  readonly rejectionReasonLabel: string;
  readonly signedInTitle: string;
  readonly signedInRoleLabel: string;
  readonly signedInVenueLabel: string;
  readonly venueStatusLabel: string;
  readonly roleNames: Readonly<{
    player: string;
    tenant_owner: string;
    tenant_staff: string;
    super_admin: string;
  }>;
  readonly deferredPartnerTitle: string;
  readonly deferredPartnerBody: string;
  readonly deferredAdminTitle: string;
  readonly deferredAdminBody: string;
  readonly ownerBillingAwaitingTitle: string;
  readonly ownerBillingSuspendedTitle: string;
  readonly ownerBillingBody: string;
  readonly ownerBillingPriceLabel: string;
  readonly ownerBillingExpiryLabel: string;
  readonly ownerBillingNoExpiry: string;
  readonly restrictedNeutralTitle: string;
  readonly restrictedNeutralBody: string;
  readonly restrictedActivatedTitle: string;
  readonly restrictedActivatedBody: string;
  readonly restrictedUnavailableTitle: string;
  readonly restrictedUnavailableBody: string;
  readonly staffContactOwnerTitle: string;
  readonly staffContactOwnerBody: string;
  readonly staffContactOwnerNote: string;
  readonly signOutButton: string;
  readonly signingOutButton: string;
  readonly signedOutConfirmed: string;
  readonly signedOutUncertainTitle: string;
  readonly signedOutUncertainBody: string;
  readonly logoutFailedTitle: string;
  readonly logoutFailedBody: string;
  readonly sessionExpiredTitle: string;
  readonly sessionExpiredBody: string;
  readonly goToExplore: string;
  readonly goToForVenues: string;
  readonly navSignIn: string;
  readonly navAccountLabel: string;
  readonly navSignOut: string;
  readonly reviewHintsTitle: string;
}

const AR: AuthCopy = {
  loginMetaTitle: "تسجيل الدخول | صفّارة",
  loginMetaDesc: "ادخل لحسابك على صفّارة باستخدام رقم الهاتف أو البريد الإلكتروني.",
  registerMetaTitle: "إنشاء حساب لاعب | صفّارة",
  registerMetaDesc: "سجّل حساب لاعب اختياري على صفّارة — يمكنك أيضاً التصفّح والاتصال كزائر.",
  loginEyebrow: "الدخول الآمن",
  loginTitle: "أهلاً بعودتك إلى صفّارة",
  loginSubtitle: "أدخل رقم هاتفك أو بريدك الإلكتروني وكلمة المرور للمتابعة.",
  registerEyebrow: "حساب لاعب اختياري",
  registerTitle: "أنشئ حساب لاعب على صفّارة",
  registerSubtitle: "التسجيل اختياري بالكامل — يمكنك تصفّح الملاعب والاتصال مباشرة كزائر بدون حساب.",
  identifierLabel: "رقم الهاتف أو البريد الإلكتروني",
  identifierPlaceholder: "هاتف أو بريد إلكتروني",
  passwordLabel: "كلمة المرور",
  passwordHintLogin: "بيانات دخولك محمية ولا تُحفظ في المتصفح.",
  passwordHintRegister: "8 أحرف على الأقل.",
  showPassword: "إظهار كلمة المرور",
  hidePassword: "إخفاء كلمة المرور",
  nameLabel: "الاسم الكامل",
  phoneLabel: "رقم الهاتف",
  phoneHint: "أدخل الرقم كما هو مع الأصفار الأولى (حتى 20 حرفاً).",
  emailLabel: "البريد الإلكتروني",
  signInButton: "تسجيل الدخول",
  signingInButton: "جاري التحقق...",
  createAccountButton: "إنشاء الحساب والمتابعة",
  creatingAccountButton: "جاري إنشاء الحساب...",
  noAccountPrompt: "ليس لديك حساب؟",
  createPlayerLink: "أنشئ حساب لاعب اختياري",
  haveAccountPrompt: "لديك حساب بالفعل؟",
  signInLink: "تسجيل الدخول",
  browseGuestLink: "المتابعة كزائر وتصفّح الملاعب",
  venueOwnerPrompt: "صاحب ملعب أو مجمّع رياضي؟",
  venueOwnerGuidance:
    "حساب اللاعب هنا لا يفتح لوحة إدارة الملاعب. قدّم طلب انضمام مخصّص للملعب ليتم مراجعته وتفعيله مع تجربة مجانية 30 يوماً تبدأ من التفعيل.",
  venueOwnerApplyLink: "قدّم طلب تسجيل ملعبك",
  errorSummaryTitle: "يُرجى مراجعة بيانات الدخول",
  registerErrorSummaryTitle: "يُرجى مراجعة بيانات إنشاء الحساب",
  reviewBannerTitle: "وضع المعاينة البصرية · حسابات تجريبية معزولة",
  reviewBannerBody:
    "معاينة محلية بحسابات تجريبية فقط — غير متصلة بخادم فعلي.",
  fieldErrors: {
    required: "هذا الحقل مطلوب.",
    max_length: "النص أطول من الحد المسموح.",
    min_length: "كلمة المرور يجب أن تكون 8 أحرف على الأقل.",
    invalid_email: "أدخل بريداً إلكترونياً صحيحاً.",
    invalid_phone: "أدخل رقم هاتف صحيحاً (7 أرقام على الأقل بدون حروف).",
    invalid_login: "أدخل رقم هاتف أو بريداً إلكترونياً صحيحاً.",
  },
  dupEmailError: "هذا البريد الإلكتروني مسجّل بالفعل — استخدم بريداً آخر أو سجّل الدخول.",
  dupPhoneError: "رقم الهاتف مسجّل بالفعل — استخدم رقماً آخر أو سجّل الدخول.",
  outcomes: {
    invalid_credentials: {
      title: "بيانات الدخول غير صحيحة",
      body: "تأكّد من رقم الهاتف أو البريد الإلكتروني وكلمة المرور ثم أعد المحاولة.",
    },
    validation_error: {
      title: "تحقّق من الحقول المطلوبة",
      body: "يُرجى تصحيح الحقول المحددة أدناه.",
    },
    pending: {
      title: "طلب تسجيل الملعب قيد المراجعة",
      body: "ما زال طلبك قيد المراجعة الإدارية. لا يمكن الدخول قبل الموافقة والتفعيل — ولا تبدأ التجربة المجانية إلا من تاريخ التفعيل.",
    },
    rejected: {
      title: "لم تتم الموافقة على طلب الملعب",
      body: "تم رفض طلب الانضمام السابق.",
    },
    inactive: {
      title: "الحساب غير مفعّل حالياً",
      body: "حسابك متوقف حالياً. إن كنت موظفاً، يُرجى التواصل مع صاحب الملعب لتفعيل حسابك.",
    },
    banned: {
      title: "تم إيقاف الحساب",
      body: "تم حظر هذا الحساب من الدخول. يُرجى التواصل مع دعم المنصة لمزيد من التفاصيل.",
    },
    no_tenant: {
      title: "لا يوجد ملعب مرتبط بهذا الحساب",
      body: "تعذّر ربط الحساب بمنشأة مفعّلة. يُرجى التواصل مع مدير الملعب أو الدعم.",
    },
    awaiting_payment: {
      title: "اشتراك الملعب بانتظار التفعيل",
      body: "تم قبول الطلب، ولكن حالة الاشتراك حالياً بانتظار السداد قبل فتح لوحة التشغيل.",
    },
    suspended: {
      title: "اشتراك الملعب معلّق مؤقتاً",
      body: "انتهت صلاحية الاشتراك أو تم تعليق المنشأة. يُرجى مراجعة حالة الاشتراك.",
    },
    rate_limited: {
      title: "عدد محاولات كبير",
      body: "أُرسلت محاولات كثيرة خلال وقت قصير. انتظر قليلاً ثم أعد المحاولة.",
    },
    network_error: {
      title: "تعذّر التأكّد من نتيجة الطلب",
      body: "حدث انقطاع أو انتهاء مهلة أثناء الاتصال بالخادم. لا نعيد إرسال بيانات التسجيل تلقائياً — تحقّق من اتصالك ثم أعد المحاولة يدوياً.",
    },
    config_error: {
      title: "خدمة الحسابات غير متصلة حالياً",
      body: "لم يتم تفعيل خادم الحسابات أو مفتاح الجلسات في نسخة التشغيل الحالية. لم يتم إرسال أي بيانات.",
    },
    unverified_identity: {
      title: "تعذّر التحقق من هوية الجلسة",
      body: "لم نتمكّن من تأكيد بيانات حسابك بشكل موثوق. تم إيقاف الدخول احترازياً — يمكنك المحاولة مجدداً.",
    },
    contradictory_identity: {
      title: "بيانات الحساب غير متسقة",
      body: "استقبلنا بيانات دور أو منشأة غير مكتملة أو متعارضة. حفاظاً على أمانك لم نمنح أي صلاحيات افتراضية.",
    },
    forbidden: {
      title: "الطلب مرفوض أمنياً",
      body: "تعذّر قبول هذا الطلب. تأكّد من تحديث الصفحة وإعادة المحاولة من داخل صفّارة.",
    },
  },
  rejectionReasonLabel: "سبب الرفض المسجّل:",
  signedInTitle: "تم التحقق من هويتك بنجاح",
  signedInRoleLabel: "الدور الموثّق:",
  signedInVenueLabel: "المنشأة المرتبطة:",
  venueStatusLabel: "حالة الاشتراك:",
  roleNames: {
    player: "لاعب",
    tenant_owner: "صاحب ملعب",
    tenant_staff: "موظف ملعب",
    super_admin: "إدارة المنصة",
  },
  deferredPartnerTitle: "لوحة إدارة الملعب قريباً",
  deferredPartnerBody:
    "تم التحقق من حسابك بنجاح، وستُتاح أدوات إدارة الجدول والملاعب والموظفين في التحديث القادم. يمكنك الآن تصفّح الملاعب أو تسجيل الخروج بأمان.",
  deferredAdminTitle: "لوحة مراجعة المنصة قريباً",
  deferredAdminBody:
    "تم التحقق من صلاحية إدارة المنصة بنجاح، وستُتاح أدوات مراجعة طلبات الملاعب في التحديث القادم.",
  ownerBillingAwaitingTitle: "حسابك مقبول وبانتظار إتمام الاشتراك",
  ownerBillingSuspendedTitle: "اشتراك ملعبك معلّق ويحتاج لتجديد",
  ownerBillingBody:
    "هذا الدخول المقيّد مخصّص لصاحب الملعب فقط لإدارة الاشتراك. صفحة سداد وتفاصيل الاشتراك ستُتاح في التحديث القادم، ولا توجد عمليات دفع متصلة حالياً.",
  ownerBillingPriceLabel: "قيمة الاشتراك المسجّلة:",
  ownerBillingExpiryLabel: "تاريخ الانتهاء المسجّل:",
  ownerBillingNoExpiry: "غير محدد بعد",
  restrictedNeutralTitle: "وصول مقيّد لحالة الاشتراك",
  restrictedNeutralBody:
    "هذا الدخول مؤقت لمتابعة حالة اشتراك المنشأة فقط ولا يمنح وصولاً لحسابك الكامل أو لوحة التشغيل. لا نعرض التفاصيل المالية هنا قبل التحقق الموثوق من هوية صاحب المنشأة.",
  restrictedActivatedTitle: "تم تفعيل المنشأة — سجّل الدخول مجدداً",
  restrictedActivatedBody:
    "انتهت جلسة الاشتراك المؤقتة لأن المنشأة أصبحت مفعّلة. يُرجى تسجيل الخروج ثم تسجيل الدخول من جديد لبدء جلسة حساب كاملة.",
  restrictedUnavailableTitle: "تعذّر التحقق من حالة الاشتراك حالياً",
  restrictedUnavailableBody:
    "حدث عطل مؤقت أثناء مراجعة حالة الوصول. لم نعرض أي بيانات مالية احترازياً — يمكنك إعادة المحاولة أو تسجيل الخروج.",
  staffContactOwnerTitle: "تواصل مع صاحب الملعب",
  staffContactOwnerBody:
    "لا يمتلك حساب الموظف صلاحية الوصول لصفحة الاشتراك أو السداد. يُرجى التواصل مع صاحب الملعب لمراجعة حالة الحساب والمنشأة.",
  staffContactOwnerNote: "الوصول لبيانات الاشتراك مقتصر على صاحب الملعب فقط.",
  signOutButton: "تسجيل الخروج",
  signingOutButton: "جاري تسجيل الخروج...",
  signedOutConfirmed: "تم تسجيل خروجك ومسح الجلسة المحلية بنجاح.",
  signedOutUncertainTitle: "تم مسح جلستك المحلية — تعذّر تأكيد الإلغاء على الخادم",
  signedOutUncertainBody:
    "حُذفت الجلسة من هذا المتصفح بالكامل، لكن لم يصل رد مؤكد من الخادم بإلغاء رمز الدخول. إن كنت على جهاز مشترك، يُنصح بتأكيد خروجك عند عودة الاتصال.",
  logoutFailedTitle: "تعذّر تسجيل الخروج",
  logoutFailedBody:
    "لم يتم قبول طلب تسجيل الخروج أو مسح الجلسة. حدّث الصفحة وحاول مجدداً من داخل صفّارة.",
  sessionExpiredTitle: "انتهت صلاحية الجلسة",
  sessionExpiredBody: "لم تعد جلستك صالحة (ربما بسبب تسجيل دخول من جهاز آخر أو انتهاء المدة). يُرجى تسجيل الدخول مجدداً.",
  goToExplore: "تصفّح الملاعب",
  goToForVenues: "صفحة أصحاب الملاعب",
  navSignIn: "دخول",
  navAccountLabel: "الحساب",
  navSignOut: "خروج",
  reviewHintsTitle: "حسابات المعاينة التجريبية (لا تظهر في الإنتاج)",
};

const EN: AuthCopy = {
  loginMetaTitle: "Sign in | Suffara",
  loginMetaDesc: "Sign in to Suffara using your phone number or email address.",
  registerMetaTitle: "Create player account | Suffara",
  registerMetaDesc: "Create an optional player account on Suffara — or continue browsing as a guest.",
  loginEyebrow: "Secure sign-in",
  loginTitle: "Welcome back to Suffara",
  loginSubtitle: "Enter your phone number or email and password to continue.",
  registerEyebrow: "Optional player account",
  registerTitle: "Create a player account",
  registerSubtitle: "Registration is completely optional — you can browse pitches and call venues directly as a guest.",
  identifierLabel: "Phone number or email",
  identifierPlaceholder: "Phone or email",
  passwordLabel: "Password",
  passwordHintLogin: "Your sign-in stays protected and is never saved in your browser.",
  passwordHintRegister: "At least 8 characters.",
  showPassword: "Show password",
  hidePassword: "Hide password",
  nameLabel: "Full name",
  phoneLabel: "Phone number",
  phoneHint: "Leading zeros are preserved (up to 20 characters).",
  emailLabel: "Email address",
  signInButton: "Sign in",
  signingInButton: "Verifying...",
  createAccountButton: "Create account & continue",
  creatingAccountButton: "Creating account...",
  noAccountPrompt: "New to Suffara?",
  createPlayerLink: "Create an optional player account",
  haveAccountPrompt: "Already have an account?",
  signInLink: "Sign in",
  browseGuestLink: "Continue browsing as a guest",
  venueOwnerPrompt: "Own a football or padel venue?",
  venueOwnerGuidance:
    "A player account does not open venue management. Submit the dedicated venue application for review — your 30-day free trial starts on activation.",
  venueOwnerApplyLink: "Apply to list your venue",
  errorSummaryTitle: "Please review your sign-in details",
  registerErrorSummaryTitle: "Please review your registration details",
  reviewBannerTitle: "Visual Review Mode · Isolated Synthetic Accounts",
  reviewBannerBody:
    "Local preview using sample accounts — not connected to a live server.",
  fieldErrors: {
    required: "This field is required.",
    max_length: "Value exceeds the maximum allowed length.",
    min_length: "Password must be at least 8 characters.",
    invalid_email: "Enter a valid email address.",
    invalid_phone: "Enter a valid phone number (at least 7 digits, no letters).",
    invalid_login: "Enter a valid phone number or email address.",
  },
  dupEmailError: "This email address is already registered — use a different email or sign in.",
  dupPhoneError: "This phone number is already registered — use a different number or sign in.",
  outcomes: {
    invalid_credentials: {
      title: "Invalid phone/email or password",
      body: "Double-check your credentials and try again.",
    },
    validation_error: {
      title: "Check highlighted fields",
      body: "Please correct the fields marked below.",
    },
    pending: {
      title: "Venue application pending review",
      body: "Your application is still awaiting review. Sign-in is enabled only after approval and activation — your 30-day free trial starts on activation.",
    },
    rejected: {
      title: "Venue application was rejected",
      body: "Your previous venue onboarding request was not approved.",
    },
    inactive: {
      title: "Account is currently inactive",
      body: "This account cannot sign in right now. If you are a staff member, please contact your venue owner.",
    },
    banned: {
      title: "Account suspended",
      body: "This account has been banned from signing in. Please contact platform support.",
    },
    no_tenant: {
      title: "No venue linked to this account",
      body: "We could not find an affiliated venue for this account. Contact your venue owner or support.",
    },
    awaiting_payment: {
      title: "Venue subscription awaiting payment",
      body: "Your venue was approved, but subscription activation is still pending before operations open.",
    },
    suspended: {
      title: "Venue subscription suspended",
      body: "Your venue subscription has expired or been paused. Please review your subscription status.",
    },
    rate_limited: {
      title: "Too many attempts",
      body: "Please wait a short moment before trying again.",
    },
    network_error: {
      title: "Could not confirm request outcome",
      body: "A connection issue or timeout interrupted the request. Submissions are never auto-replayed — check your connection and try manually.",
    },
    config_error: {
      title: "Authentication service not connected",
      body: "The API origin or session secret is not configured in this environment. No credentials were transmitted.",
    },
    unverified_identity: {
      title: "Could not verify session identity",
      body: "We could not reliably verify your account profile. Access was denied safely — please try signing in again.",
    },
    contradictory_identity: {
      title: "Inconsistent account profile",
      body: "The returned role or venue affiliation was incomplete or contradictory. No default permissions were granted.",
    },
    forbidden: {
      title: "Request denied",
      body: "This request could not be accepted. Refresh the page and try again from Suffara.",
    },
  },
  rejectionReasonLabel: "Recorded rejection reason:",
  signedInTitle: "Identity verified",
  signedInRoleLabel: "Verified role:",
  signedInVenueLabel: "Affiliated venue:",
  venueStatusLabel: "Subscription status:",
  roleNames: {
    player: "Player",
    tenant_owner: "Venue owner",
    tenant_staff: "Venue staff",
    super_admin: "Platform admin",
  },
  deferredPartnerTitle: "Your venue workspace is coming soon",
  deferredPartnerBody:
    "Your account is verified. Daily schedule, pitch management, and staff tools are launching in an upcoming update. You can browse pitches or sign out safely.",
  deferredAdminTitle: "Admin review queue is coming soon",
  deferredAdminBody:
    "Your platform admin account is verified. Venue application review tools are launching in an upcoming update.",
  ownerBillingAwaitingTitle: "Approved — subscription activation required",
  ownerBillingSuspendedTitle: "Venue subscription suspended",
  ownerBillingBody:
    "This restricted session is reserved for the venue owner. Full subscription details and renewal options are launching in an upcoming update — no payments are processed here.",
  ownerBillingPriceLabel: "Recorded fee:",
  ownerBillingExpiryLabel: "Recorded expiry:",
  ownerBillingNoExpiry: "Not set yet",
  restrictedNeutralTitle: "Restricted subscription access",
  restrictedNeutralBody:
    "This temporary session is limited to venue subscription status and does not grant full account or dashboard access. Owner billing details stay hidden until the token holder identity is authoritatively verified.",
  restrictedActivatedTitle: "Venue activated — please sign in again",
  restrictedActivatedBody:
    "Your temporary subscription session ended because the venue is now active. Sign out and sign in again to start a full account session.",
  restrictedUnavailableTitle: "Could not verify subscription access",
  restrictedUnavailableBody:
    "A temporary issue prevented checking your access status. Billing details remain hidden — retry or sign out safely.",
  staffContactOwnerTitle: "Contact your venue owner",
  staffContactOwnerBody:
    "Staff accounts do not have billing or subscription access. Please ask your venue owner to review the venue status.",
  staffContactOwnerNote: "Subscription access is strictly owner-only.",
  signOutButton: "Sign out",
  signingOutButton: "Signing out...",
  signedOutConfirmed: "You have been signed out and your local session was cleared.",
  signedOutUncertainTitle: "Local session cleared — server revocation unconfirmed",
  signedOutUncertainBody:
    "Your browser session cookie was removed, but we could not confirm upstream token revocation. If using a shared device, sign in and out again once connectivity returns.",
  logoutFailedTitle: "Sign-out could not be completed",
  logoutFailedBody:
    "Your sign-out request was refused or interrupted, so your session was not confirmed cleared. Refresh the page and try again from Suffara.",
  sessionExpiredTitle: "Session expired",
  sessionExpiredBody: "Your previous session is no longer valid (for example, after signing in elsewhere). Please sign in again.",
  goToExplore: "Find a pitch",
  goToForVenues: "For venue owners",
  navSignIn: "Sign in",
  navAccountLabel: "Account",
  navSignOut: "Sign out",
  reviewHintsTitle: "Synthetic review accounts (excluded from normal production)",
};

export function getAuthCopy(locale: Locale): AuthCopy {
  return locale === "en" ? EN : AR;
}