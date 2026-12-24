import type { AccessContext } from "@/features/identity/access";
import type { Locale } from "@/i18n/config";

export type ReviewScenarioId =
  | "guest"
  | "player"
  | "owner"
  | "staff_limited"
  | "staff_empty"
  | "owner_restricted"
  | "staff_restricted"
  | "admin"
  | "loading";

export interface ReviewScenario {
  readonly id: ReviewScenarioId;
  readonly label: Record<Locale, string>;
  readonly summary: Record<Locale, string>;
  readonly context: (locale: Locale) => AccessContext;
}

/**
 * Clearly labeled review-only fictional role fixtures for M03.
 * Excluded from normal production builds via webpack NormalModuleReplacementPlugin.
 * NEVER represents real authentication or backend authorization.
 */
export const M03_REVIEW_SCENARIOS: readonly ReviewScenario[] = [
  {
    id: "guest",
    label: { ar: "زائر", en: "Guest" },
    summary: {
      ar: "متصفح غير مسجّل — يرى الإجراءين الأساسيين وخيار تسجيل الدخول.",
      en: "Signed-out visitor — sees both primary actions and sign-in.",
    },
    context: () => ({
      status: "active",
      role: "guest",
    }),
  },
  {
    id: "player",
    label: { ar: "لاعب", en: "Player" },
    summary: {
      ar: "لاعب مسجّل — نفس التنقل العام مع قائمة الحساب.",
      en: "Signed-in player — same public navigation with account menu.",
    },
    context: (locale) => ({
      status: "active",
      role: "player",
      userName: locale === "ar" ? "عمر حسن" : "Omar Hassan",
    }),
  },
  {
    id: "owner",
    label: { ar: "مالك نشط", en: "Active owner" },
    summary: {
      ar: "مالك منشأة نشط — يصل للجدول والملاعب والحجوزات الأسبوعية والموظفين والاشتراك.",
      en: "Active venue owner — full operational, staff, and subscription navigation.",
    },
    context: (locale) => ({
      status: "active",
      role: "tenant_owner",
      userName: locale === "ar" ? "خالد عبد المنعم" : "Khaled Abdelmoneim",
      tenantName:
        locale === "ar"
          ? "ملعب النيل التجريبي (بيانات وهمية)"
          : "Nile Demo Pitch (fictional)",
    }),
  },
  {
    id: "staff_limited",
    label: { ar: "موظف بصلاحيات محدودة", en: "Limited staff" },
    summary: {
      ar: "موظف لديه slots.view و pitches.view وصلاحية غير معروفة (custom.unknown_perm) — بدون موظفين أو اشتراك أو حجوزات أسبوعية.",
      en: "Staff with slots.view, pitches.view, and unknown custom.unknown_perm — no staff, subscription, or weekly nav.",
    },
    context: (locale) => ({
      status: "active",
      role: "tenant_staff",
      permissions: ["slots.view", "pitches.view", "custom.unknown_perm"],
      userName: locale === "ar" ? "كريم علي (محدود)" : "Karim Ali (limited)",
      tenantName:
        locale === "ar"
          ? "ملعب النيل التجريبي (بيانات وهمية)"
          : "Nile Demo Pitch (fictional)",
    }),
  },
  {
    id: "staff_empty",
    label: { ar: "موظف بلا صلاحيات", en: "Zero-right staff" },
    summary: {
      ar: "موظف نشط بدون أي صلاحيات مفعّلة — شاشة حالة وصول واضحة مع خيارات الاستعادة المسموحة فقط (حسابي / خروج / تصفح عام).",
      en: "Active staff with zero capabilities — clear no-access experience with permitted recovery actions only (no empty rail or drawer).",
    },
    context: (locale) => ({
      status: "active",
      role: "tenant_staff",
      permissions: [],
      userName: locale === "ar" ? "أحمد مصطفى" : "Ahmed Mostafa",
      tenantName:
        locale === "ar"
          ? "ملعب النيل التجريبي (بيانات وهمية)"
          : "Nile Demo Pitch (fictional)",
    }),
  },
  {
    id: "owner_restricted",
    label: { ar: "مالك مقيّد (دفع)", en: "Restricted owner" },
    summary: {
      ar: "مالك بانتظار الدفع — يرى الاشتراك فقط بدون أي روابط تشغيل.",
      en: "Awaiting-payment owner — sees subscription only, zero operational links.",
    },
    context: (locale) => ({
      status: "awaiting_payment",
      role: "tenant_owner",
      userName: locale === "ar" ? "خالد عبد المنعم" : "Khaled Abdelmoneim",
      tenantName:
        locale === "ar"
          ? "ملعب النيل التجريبي (بيانات وهمية)"
          : "Nile Demo Pitch (fictional)",
    }),
  },
  {
    id: "staff_restricted",
    label: { ar: "موظف مقيّد (موقوف)", en: "Restricted staff" },
    summary: {
      ar: "موظف لحساب موقوف — بدون رابط اشتراك أو تشغيل، رسالة تواصل مع المالك فقط.",
      en: "Suspended venue staff — zero billing or operational links, contact-owner guidance only.",
    },
    context: (locale) => ({
      status: "suspended",
      role: "tenant_staff",
      permissions: ["slots.view", "pitches.view"],
      userName: locale === "ar" ? "كريم علي" : "Karim Ali",
      tenantName:
        locale === "ar"
          ? "ملعب النيل التجريبي (بيانات وهمية)"
          : "Nile Demo Pitch (fictional)",
    }),
  },
  {
    id: "admin",
    label: { ar: "مسؤول المنصة", en: "Platform admin" },
    summary: {
      ar: "super_admin — يرى طلبات الملاعب وحالاتها فقط، بدون وصول لمساحة الشريك أو impersonation.",
      en: "super_admin — venue applications & status filters only, zero partner access or impersonation.",
    },
    context: (locale) => ({
      status: "active",
      role: "super_admin",
      userName: locale === "ar" ? "مسؤول المنصة" : "Suffara Platform Admin",
    }),
  },
  {
    id: "loading",
    label: { ar: "جاري التحقق", en: "Identity loading" },
    summary: {
      ar: "أثناء تحميل الهوية — لا تظهر أي روابط خاصة غير مصرح بها.",
      en: "While resolving identity — zero unauthorized navigation flashes.",
    },
    context: () => ({
      status: "loading",
      role: "guest",
    }),
  },
];

export function getReviewScenario(id: string | null | undefined): ReviewScenario {
  return (
    M03_REVIEW_SCENARIOS.find((s) => s.id === id) ?? M03_REVIEW_SCENARIOS[2]
  );
}
