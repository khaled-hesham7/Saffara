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
  readonly currency: string;
  readonly expiresAt: string | null;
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
  | { readonly status: "invalid"; readonly identity: null; readonly reason: AuthOutcomeKind }
  | { readonly status: "authenticated"; readonly identity: SafeUserIdentity };