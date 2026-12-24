import type { AppRouteKey } from "@/features/identity/access";
import type { Locale } from "@/i18n/config";

export interface ShellCopy {
  readonly brandName: string;
  readonly mainNavLabel: string;
  readonly workspaceNavLabel: string;
  readonly adminNavLabel: string;
  readonly breadcrumbLabel: string;
  readonly menuOpenLabel: string;
  readonly menuCloseLabel: string;
  readonly drawerTitle: string;
  readonly expandSidebarLabel: string;
  readonly collapseSidebarLabel: string;
  readonly switchLanguageLabel: string;
  readonly signInLabel: string;
  readonly registerLabel: string;
  readonly accountMenuLabel: string;
  readonly myAccountLabel: string;
  readonly workspaceShortcutLabel: string;
  readonly signOutLabel: string;
  readonly identityLoadingLabel: string;
  readonly partnerWorkspaceTitle: string;
  readonly adminWorkspaceTitle: string;
  readonly restrictedPartnerTitle: string;
  readonly restrictedOwnerBody: string;
  readonly restrictedOwnerNoBillingBody: string;
  readonly restrictedStaffBody: string;
  readonly emptyStaffTitle: string;
  readonly emptyStaffBody: string;
  readonly accessStatusTitle: string;
  readonly returnPublicLabel: string;
  readonly routeLabels: Record<AppRouteKey, string>;
  readonly adminStatusGroupLabel: string;
  readonly partnerPrimaryGroupLabel: string;
  readonly partnerOwnerGroupLabel: string;
}

const AR_SHELL_COPY: ShellCopy = {
  brandName: "Suffara",
  mainNavLabel: "التنقل الرئيسي",
  workspaceNavLabel: "قائمة إدارة الملعب",
  adminNavLabel: "قائمة إدارة المنصة",
  breadcrumbLabel: "مسار التنقل",
  menuOpenLabel: "فتح القائمة",
  menuCloseLabel: "إغلاق القائمة",
  drawerTitle: "القائمة",
  expandSidebarLabel: "توسيع الشريط الجانبي",
  collapseSidebarLabel: "طي الشريط الجانبي",
  switchLanguageLabel: "تغيير اللغة",
  signInLabel: "تسجيل الدخول",
  registerLabel: "إنشاء حساب لاعب",
  accountMenuLabel: "قائمة الحساب",
  myAccountLabel: "حسابي",
  workspaceShortcutLabel: "العودة إلى لوحة العمل",
  signOutLabel: "تسجيل الخروج",
  identityLoadingLabel: "جاري التحقق...",
  partnerWorkspaceTitle: "إدارة المنشأة",
  adminWorkspaceTitle: "إدارة منصة Suffara",
  restrictedPartnerTitle: "حساب المنشأة مقيّد حالياً",
  restrictedOwnerBody:
    "يمكنك الاطلاع على حالة الاشتراك فقط حتى يتم تفعيل المنشأة. لا تتوفر أدوات التشغيل الآن.",
  restrictedOwnerNoBillingBody:
    "حساب المنشأة غير مفعّل ولا يتاح له الدخول إلى التشغيل أو الاشتراك حالياً. يمكنك مراجعة حسابك أو تسجيل الخروج.",
  restrictedStaffBody:
    "الوصول إلى تشغيل المنشأة متوقف حالياً. يُرجى التواصل مع مالك المنشأة لمراجعة حالة الحساب.",
  emptyStaffTitle: "لا توجد صلاحيات تشغيل مفعّلة",
  emptyStaffBody:
    "تم تسجيل الدخول بنجاح لكن لم يتم منح هذا الحساب أي صلاحيات تشغيل حالياً. تواصل مع مالك المنشأة أو سجّل الخروج.",
  accessStatusTitle: "حالة الوصول",
  returnPublicLabel: "تصفح الملاعب العامة",
  routeLabels: {
    home: "الرئيسية",
    explore: "دوّر على ملعب",
    for_venues: "سجّل ملعبك",
    login: "تسجيل الدخول",
    register: "إنشاء حساب",
    account: "حسابي",
    access_status: "حالة الوصول",
    partner_schedule: "الجدول اليومي",
    partner_pitches: "الملاعب",
    partner_recurring: "الحجوزات الأسبوعية",
    partner_staff: "إدارة الموظفين",
    partner_subscription: "الاشتراك",
    admin_applications: "كل طلبات الملاعب",
    admin_applications_pending: "قيد المراجعة",
    admin_applications_active: "نشط",
    admin_applications_awaiting_payment: "بانتظار الدفع",
    admin_applications_suspended: "موقوف",
    admin_applications_rejected: "مرفوض",
  },
  adminStatusGroupLabel: "طلبات الملاعب حسب الحالة",
  partnerPrimaryGroupLabel: "التشغيل اليومي",
  partnerOwnerGroupLabel: "إدارة المالك",
};

const EN_SHELL_COPY: ShellCopy = {
  brandName: "Suffara",
  mainNavLabel: "Main navigation",
  workspaceNavLabel: "Venue workspace navigation",
  adminNavLabel: "Platform administration navigation",
  breadcrumbLabel: "Breadcrumb",
  menuOpenLabel: "Open menu",
  menuCloseLabel: "Close menu",
  drawerTitle: "Navigation",
  expandSidebarLabel: "Expand sidebar",
  collapseSidebarLabel: "Collapse sidebar",
  switchLanguageLabel: "Switch language",
  signInLabel: "Sign in",
  registerLabel: "Create player account",
  accountMenuLabel: "Account menu",
  myAccountLabel: "My account",
  workspaceShortcutLabel: "Go to workspace",
  signOutLabel: "Sign out",
  identityLoadingLabel: "Checking access...",
  partnerWorkspaceTitle: "Venue Workspace",
  adminWorkspaceTitle: "Suffara Administration",
  restrictedPartnerTitle: "Venue access is restricted",
  restrictedOwnerBody:
    "Only subscription status is available until the venue is active. Operational tools are paused.",
  restrictedOwnerNoBillingBody:
    "This venue account is not active and has no operational or billing access available. You can review your account or sign out.",
  restrictedStaffBody:
    "Operational access is currently paused. Contact the venue owner to review the account status.",
  emptyStaffTitle: "No operational permissions assigned",
  emptyStaffBody:
    "Your account has no active operational permissions yet. Contact the venue owner or sign out.",
  accessStatusTitle: "Access status",
  returnPublicLabel: "Browse public pitches",
  routeLabels: {
    home: "Home",
    explore: "Find a pitch",
    for_venues: "List your venue",
    login: "Sign in",
    register: "Create account",
    account: "My account",
    access_status: "Access status",
    partner_schedule: "Day schedule",
    partner_pitches: "Pitches",
    partner_recurring: "Weekly reservations",
    partner_staff: "Staff management",
    partner_subscription: "Subscription",
    admin_applications: "All venue applications",
    admin_applications_pending: "Pending review",
    admin_applications_active: "Active",
    admin_applications_awaiting_payment: "Awaiting payment",
    admin_applications_suspended: "Suspended",
    admin_applications_rejected: "Rejected",
  },
  adminStatusGroupLabel: "Applications by status",
  partnerPrimaryGroupLabel: "Daily operations",
  partnerOwnerGroupLabel: "Owner controls",
};

export function getShellCopy(locale: Locale): ShellCopy {
  return locale === "ar" ? AR_SHELL_COPY : EN_SHELL_COPY;
}
