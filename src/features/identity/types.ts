import type { AppRole } from "./access";

/**
 * Client-safe identity & auth outcome DTOs (M08).
 *
 * SECURITY:
 * - Zero bearer tokens, passwords, raw cookies, or raw upstream responses
 *   may ever appear in these types.
 */

export type AuthOutcomeKind =
  | "active"
  | "awaiting_payment"
  | "suspended"
  | "pending"
  | "rejected"
  | "inactive"
  | "banned"
  | "no_tenant"
  | "invalid_credentials"
  | "validation_error"
  | "rate_limited"
  | "network_error"
  | "config_error"
  | "unverified_identity"
  | "contradictory_identity"
  | "forbidden";

export interface SafeSubscriptionSummary {
  readonly price: string | number | null;
  readonly billingPeriod: string | null;
  readonly subscriptionPeriodDays?: number | null;
  readonly currency: string;
  readonly countryCode?: string | null;
  readonly timezone?: string | null;
  readonly expiresAt: string | null;
  readonly expiresAtLocal?: string | null;
  readonly canPay?: boolean | null;
}

/**
 * Result of server-only A06 GET /api/v1/partner/subscription (Laravel 2eaaed5).
 * Explicitly records `actorIdentityVerified: false` because A06 omits current
 * actor id/role/abilities — never infer ownership from `canPay`!
 */
export interface SafeRestrictedSubscriptionAccess {
  readonly tenantId: number;
  readonly tenantName: string | null;
  readonly status: string;
  readonly canPay: boolean;
  readonly currency: string;
  readonly countryCode: string | null;
  readonly timezone: string | null;
  readonly subscriptionPeriodDays: number | null;
  readonly actorIdentityVerified: false;
}

export interface SafeTenantSummary {
  readonly id: number;
  readonly name: string | null;
  readonly status: string;
  readonly rejectionReason: string | null;
  readonly subscription: SafeSubscriptionSummary | null;
}

/** Safe authenticated user identity serialized to UI components (zero tokens!). */
export interface SafeUserIdentity {
  readonly id: number;
  readonly name: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly status: string;
  readonly role: Exclude<AppRole, "guest">;
  readonly permissions: readonly string[];
  readonly tenant: SafeTenantSummary | null;
  readonly isBillingRestricted: boolean;
  readonly source: "live" | "review_fixture";
}

export type PostAuthDestination =
  | {
      readonly kind: "redirect";
      readonly href: string;
    }
  | {
      readonly kind: "deferred_milestone";
      readonly milestoneLabel: "M11" | "M16";
      readonly role: Exclude<AppRole, "guest">;
    }
  | {
      readonly kind: "owner_billing_restricted";
      readonly billingStatus: "awaiting_payment" | "suspended";
      readonly subscription: SafeSubscriptionSummary | null;
    }
  | {
      readonly kind: "restricted_subscription_checkout";
      readonly billingStatus: "awaiting_payment" | "suspended";
      /** Explicitly false until backend returns actor identity on each checkout-scoped read. */
      readonly identityVerified: false;
    }
  | {
      readonly kind: "staff_contact_owner";
      readonly reason: "awaiting_payment" | "suspended" | "inactive";
    };

/** Minimal client-facing projection — omits email, phone, permissions, and unauthorized billing details. */
export interface ClientIdentitySummary {
  readonly id: number;
  readonly name: string | null;
  readonly role: Exclude<AppRole, "guest">;
  readonly tenantName: string | null;
  readonly tenantStatus: string | null;
  readonly isBillingRestricted: boolean;
}

export function toClientIdentitySummary(identity: SafeUserIdentity): ClientIdentitySummary {
  return {
    id: identity.id,
    name: identity.name,
    role: identity.role,
    tenantName: identity.tenant?.name ?? (identity.tenant ? `#${identity.tenant.id}` : null),
    tenantStatus: identity.tenant?.status ?? null,
    isBillingRestricted: identity.isBillingRestricted,
  };
}

export interface AuthActionResult {
  readonly ok: boolean;
  readonly outcome: AuthOutcomeKind;
  readonly source: "live" | "review_fixture" | "unconfigured";
  readonly identity?: ClientIdentitySummary | null;
  readonly destination?: PostAuthDestination | null;
  readonly fieldErrors?: Readonly<Record<string, readonly string[]>> | null;
  readonly rejectionReason?: string | null;
  readonly retryAfterMs?: number | null;
}

export interface LogoutActionResult {
  readonly ok: boolean;
  readonly localCleared: boolean;
  readonly upstreamRevoked: boolean;
  readonly uncertain: boolean;
  readonly reason?: "forbidden";
}

export type CurrentUserState =
  | { readonly status: "anonymous"; readonly identity: null }
  | { readonly status: "expired"; readonly identity: null }
  | { readonly status: "restricted_checkout"; readonly identity: null }
  | { readonly status: "invalid"; readonly identity: null; readonly reason: AuthOutcomeKind }
  | { readonly status: "authenticated"; readonly identity: SafeUserIdentity };

export type RestrictedCheckoutState =
  | { readonly status: "none" }
  | { readonly status: "expired" }
  | { readonly status: "activation_required" }
  | { readonly status: "unavailable"; readonly reason: AuthOutcomeKind }
  | {
      readonly status: "restricted";
      readonly tenantName: string | null;
      readonly billingStatus: "awaiting_payment" | "suspended";
      /** Explicitly false — A06 does not identify the current token holder. */
      readonly actorIdentityVerified: false;
    };