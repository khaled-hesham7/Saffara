/**
 * Centralized frontend navigation & visibility policy layer (M03).
 *
 * IMPORTANT:
 * - Grounded strictly in verified backend permissions from snapshot c4b9b20
 *   (see frontend-handoff/03-USER-ROLES-AND-PERMISSIONS.md & 05-SITEMAP-AND-SCREENS.md).
 * - Frontend visibility NEVER substitutes for authoritative backend authorization.
 * - Runtime values are validated strictly (never trusting TypeScript types alone).
 * - Unknown roles, missing/unrecognized statuses, and unknown permissions fail closed.
 */

export const KNOWN_PERMISSIONS = [
  "slots.view",
  "slots.toggle_status",
  "slots.toggle_day",
  "slots.update_price",
  "bookings.view",
  "bookings.manual_create",
  "bookings.cancel",
  "recurring.view",
  "recurring.create",
  "recurring.update",
  "recurring.pause",
  "recurring.release_single",
  "recurring.cancel",
  "pitches.view",
  "pitches.manage",
  "reports.financial_view",
  "staff.manage",
] as const;

export type KnownPermission = (typeof KNOWN_PERMISSIONS)[number];

const KNOWN_PERMISSION_SET: ReadonlySet<string> = new Set(KNOWN_PERMISSIONS);

export const VALID_ROLES = [
  "guest",
  "player",
  "tenant_owner",
  "tenant_staff",
  "super_admin",
] as const;

export type AppRole = (typeof VALID_ROLES)[number];

const VALID_ROLE_SET: ReadonlySet<string> = new Set(VALID_ROLES);

export const VALID_ACCOUNT_STATUSES = [
  "loading",
  "active",
  "pending",
  "rejected",
  "awaiting_payment",
  "suspended",
  "inactive",
  "banned",
] as const;

export type AccountAccessStatus = (typeof VALID_ACCOUNT_STATUSES)[number];

const VALID_STATUS_SET: ReadonlySet<string> = new Set(VALID_ACCOUNT_STATUSES);

const RESTRICTED_STATUSES: ReadonlySet<AccountAccessStatus> = new Set([
  "pending",
  "rejected",
  "awaiting_payment",
  "suspended",
  "inactive",
  "banned",
]);

/** Explicitly documented restricted-owner billing recovery statuses (S17). */
const RESTRICTED_OWNER_BILLING_STATUSES: ReadonlySet<AccountAccessStatus> =
  new Set(["awaiting_payment", "suspended"]);

export type ShellKind =
  | "loading"
  | "public"
  | "player"
  | "partner"
  | "restricted_partner"
  | "admin";

export const APP_ROUTE_KEYS = [
  "home",
  "explore",
  "for_venues",
  "login",
  "register",
  "account",
  "access_status",
  "partner_schedule",
  "partner_pitches",
  "partner_recurring",
  "partner_staff",
  "partner_subscription",
  "admin_applications",
  "admin_applications_pending",
  "admin_applications_active",
  "admin_applications_awaiting_payment",
  "admin_applications_suspended",
  "admin_applications_rejected",
] as const;

export type AppRouteKey = (typeof APP_ROUTE_KEYS)[number];

const APP_ROUTE_KEY_SET: ReadonlySet<string> = new Set(APP_ROUTE_KEYS);

export interface AccessContext {
  readonly status: AccountAccessStatus;
  readonly role: AppRole;
  /** Raw permission strings as received from identity (unknown strings safely ignored). */
  readonly permissions?: readonly string[];
  readonly userName?: string;
  readonly userEmail?: string;
  readonly tenantName?: string;
}

export interface NormalizedAccessContext {
  readonly isValid: boolean;
  readonly status: AccountAccessStatus | "invalid";
  readonly role: AppRole | "invalid";
  readonly rawPermissions: readonly string[];
  readonly userName?: string;
  readonly userEmail?: string;
  readonly tenantName?: string;
}

export type NavIconKind =
  | "explore"
  | "venue"
  | "schedule"
  | "pitches"
  | "recurring"
  | "staff"
  | "subscription"
  | "applications"
  | "status_pending"
  | "status_active"
  | "status_awaiting_payment"
  | "status_suspended"
  | "status_rejected"
  | "account";

export interface NavItemDescriptor {
  readonly id: AppRouteKey;
  readonly href: string;
  readonly icon: NavIconKind;
  readonly badgeCount?: number;
}

export function isKnownPermission(value: unknown): value is KnownPermission {
  return typeof value === "string" && KNOWN_PERMISSION_SET.has(value);
}

export function isValidAppRouteKey(value: unknown): value is AppRouteKey {
  return typeof value === "string" && APP_ROUTE_KEY_SET.has(value);
}

/**
 * Strictly normalizes and validates untrusted runtime identity values.
 * Never assumes TypeScript types hold at runtime.
 */
export function normalizeAccessContext(raw: unknown): NormalizedAccessContext {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      isValid: false,
      status: "invalid",
      role: "invalid",
      rawPermissions: [],
    };
  }

  const record = raw as Record<string, unknown>;
  const roleValid = typeof record.role === "string" && VALID_ROLE_SET.has(record.role);
  const statusValid =
    typeof record.status === "string" && VALID_STATUS_SET.has(record.status);

  const rawPermissions = Array.isArray(record.permissions)
    ? record.permissions.filter((item): item is string => typeof item === "string")
    : [];

  return {
    isValid: roleValid && statusValid,
    status: statusValid ? (record.status as AccountAccessStatus) : "invalid",
    role: roleValid ? (record.role as AppRole) : "invalid",
    rawPermissions,
    userName: typeof record.userName === "string" ? record.userName : undefined,
    userEmail: typeof record.userEmail === "string" ? record.userEmail : undefined,
    tenantName: typeof record.tenantName === "string" ? record.tenantName : undefined,
  };
}

function isVerifiedActive(normalized: NormalizedAccessContext): boolean {
  return normalized.isValid && normalized.status === "active";
}

function isRestrictedPartnerBillingAllowed(
  normalized: NormalizedAccessContext
): boolean {
  return (
    normalized.isValid &&
    normalized.role === "tenant_owner" &&
    normalized.status !== "invalid" &&
    RESTRICTED_OWNER_BILLING_STATUSES.has(normalized.status)
  );
}

/**
 * Resolves only verified, known raw permission grants for an explicitly active account.
 * Note: raw permission grants are distinct from actionable screen/action visibility
 * (see getOperatorActionVisibility).
 */
export function getEffectivePermissions(
  context: AccessContext
): ReadonlySet<KnownPermission> {
  const normalized = normalizeAccessContext(context);
  if (!isVerifiedActive(normalized)) {
    return new Set();
  }
  if (normalized.role === "tenant_owner") {
    return new Set(KNOWN_PERMISSIONS);
  }
  if (normalized.role !== "tenant_staff") {
    return new Set();
  }
  const granted = new Set<KnownPermission>();
  for (const raw of normalized.rawPermissions) {
    if (isKnownPermission(raw) && raw !== "staff.manage") {
      granted.add(raw);
    }
  }
  return granted;
}

export function hasPermission(
  context: AccessContext,
  permission: KnownPermission
): boolean {
  return getEffectivePermissions(context).has(permission);
}

export function getPermittedShell(context: AccessContext): ShellKind {
  const normalized = normalizeAccessContext(context);
  if (!normalized.isValid) {
    return "public";
  }
  if (normalized.status === "loading") {
    return "loading";
  }
  if (normalized.role === "guest") {
    return "public";
  }
  if (normalized.role === "player") {
    return normalized.status === "active" ? "player" : "public";
  }
  if (
    normalized.role === "tenant_owner" ||
    normalized.role === "tenant_staff"
  ) {
    if (
      normalized.status !== "invalid" &&
      RESTRICTED_STATUSES.has(normalized.status)
    ) {
      return "restricted_partner";
    }
    return normalized.status === "active" ? "partner" : "public";
  }
  if (normalized.role === "super_admin") {
    return normalized.status === "active" ? "admin" : "public";
  }
  return "public";
}

/**
 * Public & player navigation items.
 * Both primary paths (Find a pitch & List your venue) stay visible even during
 * identity loading so guests are never blocked from discovery or onboarding.
 */
export function getPublicPrimaryNav(): readonly NavItemDescriptor[] {
  return [
    { id: "explore", href: "/explore", icon: "explore" },
    { id: "for_venues", href: "/for-venues", icon: "venue" },
  ];
}

/**
 * Partner workspace navigation items governed by role, verified status, and known capabilities.
 * - Staff management & subscription are strictly owner-only.
 * - Restricted owner gets subscription ONLY for awaiting_payment or suspended.
 * - Restricted staff gets ZERO navigation links (contact-owner guidance only).
 * - Unrecognized status, missing status, or loading returns empty (fail-closed).
 */
export function getPartnerNavItems(
  context: AccessContext
): readonly NavItemDescriptor[] {
  const normalized = normalizeAccessContext(context);
  if (!normalized.isValid || normalized.status === "loading") {
    return [];
  }
  if (
    normalized.role !== "tenant_owner" &&
    normalized.role !== "tenant_staff"
  ) {
    return [];
  }

  if (
    normalized.status !== "invalid" &&
    RESTRICTED_STATUSES.has(normalized.status)
  ) {
    if (isRestrictedPartnerBillingAllowed(normalized)) {
      return [
        {
          id: "partner_subscription",
          href: "/partner/subscription/checkout",
          icon: "subscription",
        },
      ];
    }
    return [];
  }

  if (normalized.status !== "active") {
    return [];
  }

  if (normalized.role === "tenant_owner") {
    return [
      { id: "partner_schedule", href: "/partner/dashboard", icon: "schedule" },
      { id: "partner_pitches", href: "/partner/pitches", icon: "pitches" },
      {
        id: "partner_recurring",
        href: "/partner/recurring-schedules",
        icon: "recurring",
      },
      { id: "partner_staff", href: "/partner/staff", icon: "staff" },
      {
        id: "partner_subscription",
        href: "/partner/subscription/checkout",
        icon: "subscription",
      },
    ];
  }

  // Active tenant_staff: only permitted tasks from verified prerequisite grants
  const perms = getEffectivePermissions(context);
  const items: NavItemDescriptor[] = [];
  if (perms.has("slots.view") && perms.has("pitches.view")) {
    items.push({
      id: "partner_schedule",
      href: "/partner/dashboard",
      icon: "schedule",
    });
  }
  if (perms.has("pitches.view")) {
    items.push({
      id: "partner_pitches",
      href: "/partner/pitches",
      icon: "pitches",
    });
  }
  if (perms.has("recurring.view")) {
    items.push({
      id: "partner_recurring",
      href: "/partner/recurring-schedules",
      icon: "recurring",
    });
  }
  return items;
}

/**
 * Platform administrator navigation focused strictly on venue applications and
 * status filters with distinct icons for compact rail clarity.
 * Zero partner workspace access, impersonation, or unapproved features.
 */
export function getAdminNavItems(
  context: AccessContext
): readonly NavItemDescriptor[] {
  const normalized = normalizeAccessContext(context);
  if (!isVerifiedActive(normalized) || normalized.role !== "super_admin") {
    return [];
  }
  return [
    {
      id: "admin_applications",
      href: "/admin/dashboard",
      icon: "applications",
    },
    {
      id: "admin_applications_pending",
      href: "/admin/dashboard?status=pending",
      icon: "status_pending",
    },
    {
      id: "admin_applications_active",
      href: "/admin/dashboard?status=active",
      icon: "status_active",
    },
    {
      id: "admin_applications_awaiting_payment",
      href: "/admin/dashboard?status=awaiting_payment",
      icon: "status_awaiting_payment",
    },
    {
      id: "admin_applications_suspended",
      href: "/admin/dashboard?status=suspended",
      icon: "status_suspended",
    },
    {
      id: "admin_applications_rejected",
      href: "/admin/dashboard?status=rejected",
      icon: "status_rejected",
    },
  ];
}

export type DirectEntryDecision =
  | { readonly allowed: true }
  | {
      readonly allowed: false;
      readonly reason:
        | "invalid_identity"
        | "identity_loading"
        | "unauthenticated"
        | "restricted_owner_billing_only"
        | "restricted_owner_no_billing"
        | "restricted_staff_contact_owner"
        | "owner_only"
        | "missing_permission"
        | "admin_only"
        | "admin_isolated_from_partner"
        | "role_not_permitted";
    };

/**
 * Direct-entry route visibility check matching the sidebar navigation policy.
 */
export function canAccessRoute(
  context: AccessContext,
  route: AppRouteKey
): DirectEntryDecision {
  if (
    route === "home" ||
    route === "explore" ||
    route === "for_venues" ||
    route === "login" ||
    route === "register"
  ) {
    return { allowed: true };
  }

  const normalized = normalizeAccessContext(context);
  if (!normalized.isValid) {
    return { allowed: false, reason: "invalid_identity" };
  }

  if (normalized.status === "loading") {
    return { allowed: false, reason: "identity_loading" };
  }

  if (normalized.role === "guest") {
    return { allowed: false, reason: "unauthenticated" };
  }

  // Dedicated access-status view is available to any signed-in partner/user with restricted or limited state
  if (route === "access_status") {
    return { allowed: true };
  }

  if (route === "account") {
    return normalized.status === "active" ||
      normalized.status === "awaiting_payment" ||
      normalized.status === "suspended"
      ? { allowed: true }
      : { allowed: false, reason: "role_not_permitted" };
  }

  // Admin routes: strictly active super_admin
  if (route.startsWith("admin_")) {
    if (normalized.role === "super_admin" && normalized.status === "active") {
      return { allowed: true };
    }
    return { allowed: false, reason: "admin_only" };
  }

  // Partner routes: never accessible to super_admin (no impersonation/global override)
  if (normalized.role === "super_admin") {
    return { allowed: false, reason: "admin_isolated_from_partner" };
  }

  if (
    normalized.role !== "tenant_owner" &&
    normalized.role !== "tenant_staff"
  ) {
    return { allowed: false, reason: "role_not_permitted" };
  }

  // Restricted partner checks
  if (
    normalized.status !== "invalid" &&
    RESTRICTED_STATUSES.has(normalized.status)
  ) {
    if (
      route === "partner_subscription" &&
      isRestrictedPartnerBillingAllowed(normalized)
    ) {
      return { allowed: true };
    }
    if (normalized.role === "tenant_owner") {
      return {
        allowed: false,
        reason: isRestrictedPartnerBillingAllowed(normalized)
          ? "restricted_owner_billing_only"
          : "restricted_owner_no_billing",
      };
    }
    return {
      allowed: false,
      reason: "restricted_staff_contact_owner",
    };
  }

  if (normalized.status !== "active") {
    return { allowed: false, reason: "invalid_identity" };
  }

  // Owner-only partner routes
  if (route === "partner_staff" || route === "partner_subscription") {
    return normalized.role === "tenant_owner"
      ? { allowed: true }
      : { allowed: false, reason: "owner_only" };
  }

  // Active operational routes
  const permitted = getPartnerNavItems(context).some(
    (item) => item.id === route
  );
  return permitted
    ? { allowed: true }
    : { allowed: false, reason: "missing_permission" };
}

/**
 * Returns the recommended safe workspace home destination for an authenticated context,
 * or null if no operational/billing workspace exists (guest, player, loading, invalid,
 * zero-right staff, restricted staff, or restricted owner without billing exception).
 */
export function getWorkspaceHomeRoute(
  context: AccessContext
): NavItemDescriptor | null {
  const shell = getPermittedShell(context);
  if (shell === "admin") {
    return getAdminNavItems(context)[0] ?? null;
  }
  if (shell === "partner" || shell === "restricted_partner") {
    return getPartnerNavItems(context)[0] ?? null;
  }
  return null;
}

/**
 * Returns the safe default landing route key for a role/context (including access_status
 * for restricted staff, zero-right staff, and non-billing restricted owners).
 */
export function getDefaultLandingRoute(context: AccessContext): AppRouteKey {
  const normalized = normalizeAccessContext(context);
  if (!normalized.isValid || normalized.status === "loading") {
    return "home";
  }
  if (normalized.role === "guest" || normalized.role === "player") {
    return "home";
  }
  const home = getWorkspaceHomeRoute(context);
  if (home) {
    return home.id;
  }
  if (
    normalized.role === "tenant_owner" ||
    normalized.role === "tenant_staff"
  ) {
    return "access_status";
  }
  return "home";
}

export interface OperatorActionVisibility {
  /** Destination/prerequisite access gates (S10, S11, S14). */
  readonly hasScheduleAccess: boolean;
  readonly hasPitchesAccess: boolean;
  readonly hasRecurringAccess: boolean;
  /** Raw verified grants (separate from actionable UI visibility). */
  readonly rawGrantedPermissions: ReadonlySet<KnownPermission>;
  /** Actionable UI visibility (requires prerequisite screen/view access per S10-S17). */
  readonly canViewBookings: boolean;
  readonly canManualBook: boolean;
  readonly canCancelBooking: boolean;
  readonly canToggleSlot: boolean;
  readonly canToggleDay: boolean;
  readonly canUpdatePrice: boolean;
  readonly canViewFinancials: boolean;
  readonly canManagePitches: boolean;
  readonly canCreateRecurring: boolean;
  readonly canUpdateRecurring: boolean;
  readonly canPauseRecurring: boolean;
  readonly canReleaseRecurringDate: boolean;
  readonly canCancelRecurring: boolean;
  readonly canManageStaff: boolean;
  readonly canViewSubscription: boolean;
}

/**
 * Separates raw verified permission grants from actionable UI capabilities by
 * enforcing documented screen prerequisites (frontend-handoff/05-SITEMAP-AND-SCREENS.md).
 */
export function getOperatorActionVisibility(
  context: AccessContext
): OperatorActionVisibility {
  const normalized = normalizeAccessContext(context);
  const perms = getEffectivePermissions(context);

  const isActivePartner =
    isVerifiedActive(normalized) &&
    (normalized.role === "tenant_owner" || normalized.role === "tenant_staff");

  // Screen prerequisites from 05-SITEMAP-AND-SCREENS.md
  const hasScheduleAccess =
    isActivePartner && perms.has("slots.view") && perms.has("pitches.view");
  const hasPitchesAccess = isActivePartner && perms.has("pitches.view");
  const hasRecurringAccess = isActivePartner && perms.has("recurring.view");

  return {
    hasScheduleAccess,
    hasPitchesAccess,
    hasRecurringAccess,
    rawGrantedPermissions: perms,
    // S10 schedule actions require S10 schedule access (slots.view + pitches.view)
    canViewBookings: hasScheduleAccess && perms.has("bookings.view"),
    canManualBook: hasScheduleAccess && perms.has("bookings.manual_create"),
    canCancelBooking:
      hasScheduleAccess &&
      perms.has("bookings.cancel") &&
      perms.has("bookings.view"),
    canToggleSlot: hasScheduleAccess && perms.has("slots.toggle_status"),
    canToggleDay: hasScheduleAccess && perms.has("slots.toggle_day"),
    canUpdatePrice: hasScheduleAccess && perms.has("slots.update_price"),
    canViewFinancials:
      hasScheduleAccess && perms.has("reports.financial_view"),
    // S11-S13 pitch management requires pitches.view + pitches.manage
    canManagePitches: hasPitchesAccess && perms.has("pitches.manage"),
    // S14-S15 recurring actions require recurring.view; creation also requires pitches.view
    canCreateRecurring:
      hasRecurringAccess &&
      perms.has("recurring.create") &&
      perms.has("pitches.view"),
    canUpdateRecurring: hasRecurringAccess && perms.has("recurring.update"),
    canPauseRecurring: hasRecurringAccess && perms.has("recurring.pause"),
    canReleaseRecurringDate:
      hasRecurringAccess && perms.has("recurring.release_single"),
    canCancelRecurring: hasRecurringAccess && perms.has("recurring.cancel"),
    // Owner-only capabilities
    canManageStaff: isVerifiedActive(normalized) && normalized.role === "tenant_owner",
    canViewSubscription:
      (isVerifiedActive(normalized) && normalized.role === "tenant_owner") ||
      isRestrictedPartnerBillingAllowed(normalized),
  };
}
