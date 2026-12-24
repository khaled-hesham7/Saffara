/**
 * Centralized frontend navigation & visibility policy layer (M03).
 *
 * IMPORTANT:
 * - Grounded strictly in verified backend permissions from snapshot c4b9b20
 *   (see frontend-handoff/03-USER-ROLES-AND-PERMISSIONS.md & 05-SITEMAP-AND-SCREENS.md).
 * - Frontend visibility NEVER substitutes for authoritative backend authorization.
 * - Unknown permissions are ignored (fail-closed) and never grant access.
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

export type AppRole =
  | "guest"
  | "player"
  | "tenant_owner"
  | "tenant_staff"
  | "super_admin";

export type AccountAccessStatus =
  | "loading"
  | "active"
  | "pending"
  | "rejected"
  | "awaiting_payment"
  | "suspended"
  | "inactive"
  | "banned";

export type ShellKind =
  | "loading"
  | "public"
  | "player"
  | "partner"
  | "restricted_partner"
  | "admin";

export type AppRouteKey =
  | "home"
  | "explore"
  | "for_venues"
  | "login"
  | "register"
  | "account"
  | "partner_schedule"
  | "partner_pitches"
  | "partner_recurring"
  | "partner_staff"
  | "partner_subscription"
  | "admin_applications"
  | "admin_applications_pending"
  | "admin_applications_active"
  | "admin_applications_awaiting_payment"
  | "admin_applications_suspended"
  | "admin_applications_rejected";

export interface AccessContext {
  readonly status: AccountAccessStatus;
  readonly role: AppRole;
  /** Raw permission strings as received from identity (unknown strings safely ignored). */
  readonly permissions?: readonly string[];
  readonly userName?: string;
  readonly userEmail?: string;
  readonly tenantName?: string;
}

export interface NavItemDescriptor {
  readonly id: AppRouteKey;
  readonly href: string;
  readonly icon:
    | "explore"
    | "venue"
    | "schedule"
    | "pitches"
    | "recurring"
    | "staff"
    | "subscription"
    | "applications"
    | "account";
  readonly badgeCount?: number;
}

const RESTRICTED_STATUSES: ReadonlySet<AccountAccessStatus> = new Set([
  "pending",
  "rejected",
  "awaiting_payment",
  "suspended",
  "inactive",
  "banned",
]);

export function isKnownPermission(value: string): value is KnownPermission {
  return KNOWN_PERMISSION_SET.has(value);
}

/**
 * Resolves only verified, known permissions for an active account.
 * Owners hold all venue operational permissions by role.
 * Staff require explicit known grants.
 */
export function getEffectivePermissions(
  context: AccessContext
): ReadonlySet<KnownPermission> {
  if (context.status !== "active") {
    return new Set();
  }
  if (context.role === "tenant_owner") {
    return new Set(KNOWN_PERMISSIONS);
  }
  if (context.role !== "tenant_staff") {
    return new Set();
  }
  const granted = new Set<KnownPermission>();
  for (const raw of context.permissions ?? []) {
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
  if (context.status === "loading") {
    return "loading";
  }
  if (context.role === "guest") {
    return "public";
  }
  if (context.role === "player") {
    return context.status === "active" ? "player" : "public";
  }
  if (context.role === "tenant_owner" || context.role === "tenant_staff") {
    if (RESTRICTED_STATUSES.has(context.status)) {
      return "restricted_partner";
    }
    return "partner";
  }
  if (context.role === "super_admin") {
    return context.status === "active" ? "admin" : "public";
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
 * Partner workspace navigation items governed by role, status, and known capabilities.
 * - Staff management & subscription are strictly owner-only.
 * - Restricted owner sees subscription ONLY (no operational navigation).
 * - Restricted staff sees ZERO navigation links (contact-owner guidance only).
 * - Loading returns empty (never flashes unauthorized links).
 */
export function getPartnerNavItems(
  context: AccessContext
): readonly NavItemDescriptor[] {
  if (context.status === "loading") {
    return [];
  }
  if (context.role !== "tenant_owner" && context.role !== "tenant_staff") {
    return [];
  }

  if (RESTRICTED_STATUSES.has(context.status)) {
    if (
      context.role === "tenant_owner" &&
      (context.status === "awaiting_payment" || context.status === "suspended")
    ) {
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

  if (context.role === "tenant_owner") {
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

  // Active tenant_staff: only permitted tasks from known grants (no staff/billing)
  const items: NavItemDescriptor[] = [];
  if (
    hasPermission(context, "slots.view") &&
    hasPermission(context, "pitches.view")
  ) {
    items.push({
      id: "partner_schedule",
      href: "/partner/dashboard",
      icon: "schedule",
    });
  }
  if (hasPermission(context, "pitches.view")) {
    items.push({
      id: "partner_pitches",
      href: "/partner/pitches",
      icon: "pitches",
    });
  }
  if (hasPermission(context, "recurring.view")) {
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
 * status filters. Zero partner workspace access, impersonation, or unapproved features.
 */
export function getAdminNavItems(
  context: AccessContext
): readonly NavItemDescriptor[] {
  if (context.status !== "active" || context.role !== "super_admin") {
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
      icon: "applications",
    },
    {
      id: "admin_applications_active",
      href: "/admin/dashboard?status=active",
      icon: "applications",
    },
    {
      id: "admin_applications_awaiting_payment",
      href: "/admin/dashboard?status=awaiting_payment",
      icon: "applications",
    },
    {
      id: "admin_applications_suspended",
      href: "/admin/dashboard?status=suspended",
      icon: "applications",
    },
    {
      id: "admin_applications_rejected",
      href: "/admin/dashboard?status=rejected",
      icon: "applications",
    },
  ];
}

export type DirectEntryDecision =
  | { readonly allowed: true }
  | {
      readonly allowed: false;
      readonly reason:
        | "identity_loading"
        | "unauthenticated"
        | "restricted_owner_billing_only"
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

  if (context.status === "loading") {
    return { allowed: false, reason: "identity_loading" };
  }

  if (context.role === "guest") {
    return { allowed: false, reason: "unauthenticated" };
  }

  if (route === "account") {
    return context.status === "active" ||
      context.status === "awaiting_payment" ||
      context.status === "suspended"
      ? { allowed: true }
      : { allowed: false, reason: "role_not_permitted" };
  }

  // Admin routes: strictly active super_admin
  if (route.startsWith("admin_")) {
    if (context.role === "super_admin" && context.status === "active") {
      return { allowed: true };
    }
    return { allowed: false, reason: "admin_only" };
  }

  // Partner routes: never accessible to super_admin (no impersonation/global override)
  if (context.role === "super_admin") {
    return { allowed: false, reason: "admin_isolated_from_partner" };
  }

  if (context.role !== "tenant_owner" && context.role !== "tenant_staff") {
    return { allowed: false, reason: "role_not_permitted" };
  }

  // Restricted partner checks
  if (RESTRICTED_STATUSES.has(context.status)) {
    if (
      route === "partner_subscription" &&
      context.role === "tenant_owner" &&
      (context.status === "awaiting_payment" || context.status === "suspended")
    ) {
      return { allowed: true };
    }
    return {
      allowed: false,
      reason:
        context.role === "tenant_owner"
          ? "restricted_owner_billing_only"
          : "restricted_staff_contact_owner",
    };
  }

  // Owner-only partner routes
  if (route === "partner_staff" || route === "partner_subscription") {
    return context.role === "tenant_owner"
      ? { allowed: true }
      : { allowed: false, reason: "owner_only" };
  }

  // Active operational routes
  const permitted = getPartnerNavItems(context).some((item) => item.id === route);
  return permitted
    ? { allowed: true }
    : { allowed: false, reason: "missing_permission" };
}

/**
 * Returns the recommended safe workspace home destination for an authenticated context,
 * or null if no workspace exists (e.g., player, guest, loading, or zero-right staff).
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
 * Identifies the primary action labels/visibility without exposing unknown permissions.
 */
export function getOperatorActionVisibility(context: AccessContext) {
  return {
    canViewBookings: hasPermission(context, "bookings.view"),
    canManualBook: hasPermission(context, "bookings.manual_create"),
    canCancelBooking:
      hasPermission(context, "bookings.cancel") &&
      hasPermission(context, "bookings.view"),
    canToggleSlot: hasPermission(context, "slots.toggle_status"),
    canToggleDay: hasPermission(context, "slots.toggle_day"),
    canUpdatePrice: hasPermission(context, "slots.update_price"),
    canManagePitches: hasPermission(context, "pitches.manage"),
    canViewFinancials: hasPermission(context, "reports.financial_view"),
    canManageStaff:
      context.status === "active" && context.role === "tenant_owner",
    canViewSubscription:
      context.role === "tenant_owner" &&
      (context.status === "active" ||
        context.status === "awaiting_payment" ||
        context.status === "suspended"),
  };
}
