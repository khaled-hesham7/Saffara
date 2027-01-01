import type { Locale } from "@/i18n/config";
import { localizePath } from "@/features/discovery/utils";
import type { PostAuthDestination, SafeUserIdentity } from "./types";

/**
 * Validates and normalizes `return_to` destinations strictly to safe internal
 * Suffara public paths (M08 / P10 / P11).
 *
 * Blocks:
 * - External URLs, protocol-relative (`//evil.com`), backslashes (`/\evil.com`)
 * - Schemes (`javascript:`, `data:`, `http:`, `https:`)
 * - Control chars / CRLF
 * - API, auth loops (`/login`, `/register`), `/review`, `/template`, `/_next`
 * - Unfinished partner/admin routes (preventing dead 404s until M11/M16)
 */
const ALLOWED_PUBLIC_PREFIXES = [
  "/",
  "/explore",
  "/about",
  "/contact",
  "/for-venues",
  "/for-venues/apply",
  "/pitches/",
  "/bookings",
  "/bookings/",
  "/sports/",
];

const BLOCKED_PREFIXES = [
  "/api",
  "/_next",
  "/login",
  "/register",
  "/review",
  "/template",
  "/partner",
  "/admin",
  "/account",
  "/signin",
  "/signup",
];

function stripLeadingLocale(pathname: string): string {
  if (pathname === "/en" || pathname === "/ar") return "/";
  if (pathname.startsWith("/en/")) return pathname.slice(3);
  if (pathname.startsWith("/ar/")) return pathname.slice(3);
  return pathname;
}

export function sanitizeReturnTo(raw: unknown, locale: Locale): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) {
    return null;
  }
  // Reject control chars, backslashes, protocol-relative, or schemes
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(trimmed) ||
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
  ) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed, "https://suffara.local");
  } catch {
    return null;
  }
  if (parsed.origin !== "https://suffara.local") {
    return null;
  }

  const normalizedPath = stripLeadingLocale(parsed.pathname);
  for (const blocked of BLOCKED_PREFIXES) {
    if (normalizedPath === blocked || normalizedPath.startsWith(`${blocked}/`)) {
      return null;
    }
  }

  const isAllowed = ALLOWED_PUBLIC_PREFIXES.some((prefix) => {
    if (prefix === "/") return normalizedPath === "/";
    if (prefix.endsWith("/")) return normalizedPath.startsWith(prefix);
    return normalizedPath === prefix;
  });

  if (!isAllowed) {
    return null;
  }

  const localized = localizePath(locale, normalizedPath);
  return `${localized}${parsed.search}${parsed.hash}`;
}

/**
 * Builds a localized player login or registration URL with a single-encoded,
 * validated internal `return_to` path. Never double-encodes or emits unsafe targets.
 */
export function buildAuthHref(
  locale: Locale,
  mode: "login" | "register",
  returnTo?: string | null
): string {
  const base = localizePath(locale, `/${mode}`);
  const safe = sanitizeReturnTo(returnTo, locale);
  if (!safe || safe === localizePath(locale, "/")) {
    return base;
  }
  const params = new URLSearchParams();
  params.set("return_to", safe);
  return `${base}?${params.toString()}`;
}

/**
 * Resolves the authorized post-authentication destination server-side from the
 * verified A04 identity (never trusting Laravel redirect_url strings blindly).
 */
export function resolvePostAuthDestination(
  identity: SafeUserIdentity,
  locale: Locale,
  returnTo?: string | null
): PostAuthDestination {
  const safeReturn = sanitizeReturnTo(returnTo, locale);

  // Billing-restricted venues (awaiting_payment / suspended)
  if (
    identity.role === "tenant_owner" &&
    identity.isBillingRestricted &&
    (identity.tenant?.status === "awaiting_payment" ||
      identity.tenant?.status === "suspended")
  ) {
    return {
      kind: "owner_billing_restricted",
      billingStatus: identity.tenant.status,
      subscription: identity.tenant.subscription,
    };
  }

  if (
    identity.role === "tenant_staff" &&
    (identity.isBillingRestricted ||
      identity.status === "inactive" ||
      identity.tenant?.status === "awaiting_payment" ||
      identity.tenant?.status === "suspended")
  ) {
    const reason =
      identity.tenant?.status === "suspended"
        ? "suspended"
        : identity.tenant?.status === "awaiting_payment"
        ? "awaiting_payment"
        : "inactive";
    return {
      kind: "staff_contact_owner",
      reason,
    };
  }

  // Active players default to Explore (or validated safe public return_to)
  if (identity.role === "player" && identity.status === "active") {
    return {
      kind: "redirect",
      href: safeReturn ?? localizePath(locale, "/explore"),
    };
  }

  // Active owners & staff: M11+ partner dashboard screens are not built yet
  if (
    (identity.role === "tenant_owner" || identity.role === "tenant_staff") &&
    identity.status === "active"
  ) {
    if (safeReturn) {
      return { kind: "redirect", href: safeReturn };
    }
    return {
      kind: "deferred_milestone",
      milestoneLabel: "M11",
      role: identity.role,
    };
  }

  // Active super admin: M16+ admin queue screens are not built yet
  if (identity.role === "super_admin" && identity.status === "active") {
    if (safeReturn) {
      return { kind: "redirect", href: safeReturn };
    }
    return {
      kind: "deferred_milestone",
      milestoneLabel: "M16",
      role: identity.role,
    };
  }

  return {
    kind: "redirect",
    href: localizePath(locale, "/explore"),
  };
}