import type { AuthOutcomeKind, SafeSubscriptionSummary, SafeUserIdentity } from "../types";

/**
 * Build-time isolated synthetic auth fixtures (M08 visual review ONLY).
 * Swapped out completely for `AuthFixtureProvider.disabled.ts` in normal production
 * via NormalModuleReplacementPlugin in next.config.ts!
 */

export interface SimulatedAuthResult {
  readonly ok: boolean;
  readonly outcome: AuthOutcomeKind;
  readonly token?: string;
  readonly userId?: number;
  readonly simKey?: string;
  readonly identity?: SafeUserIdentity;
  readonly fieldErrors?: Readonly<Record<string, readonly string[]>>;
  readonly rejectionReason?: string | null;
}

const REVIEW_ACCOUNTS: Readonly<
  Record<string, { readonly identity: SafeUserIdentity; readonly outcome: AuthOutcomeKind; readonly rejectionReason?: string }>
> = {
  "player@example.test": {
    outcome: "active",
    identity: {
      id: 8001,
      name: "Karim Review Player",
      email: "player@example.test",
      phone: "01000000001",
      status: "active",
      role: "player",
      permissions: [],
      tenant: null,
      isBillingRestricted: false,
      source: "review_fixture",
    },
  },
  "01000000001": {
    outcome: "active",
    identity: {
      id: 8001,
      name: "Karim Review Player",
      email: "player@example.test",
      phone: "01000000001",
      status: "active",
      role: "player",
      permissions: [],
      tenant: null,
      isBillingRestricted: false,
      source: "review_fixture",
    },
  },
  "owner@example.test": {
    outcome: "active",
    identity: {
      id: 8002,
      name: "Hassan Review Owner",
      email: "owner@example.test",
      phone: "01000000002",
      status: "active",
      role: "tenant_owner",
      permissions: ["pitches.view", "pitches.manage", "slots.view", "bookings.view", "staff.manage"],
      tenant: { id: 901, name: "Floodlights Review Arena", status: "active", rejectionReason: null, subscription: null },
      isBillingRestricted: false,
      source: "review_fixture",
    },
  },
  "owner-billing@example.test": {
    outcome: "awaiting_payment",
    identity: {
      id: 8003,
      name: "Omar Billing Owner",
      email: "owner-billing@example.test",
      phone: "01000000003",
      status: "active",
      role: "tenant_owner",
      permissions: [],
      tenant: {
        id: 902,
        name: "Maadi Review Courts",
        status: "awaiting_payment",
        rejectionReason: null,
        subscription: { price: 0, billingPeriod: "monthly", currency: "EGP", expiresAt: null } satisfies SafeSubscriptionSummary,
      },
      isBillingRestricted: true,
      source: "review_fixture",
    },
  },
  "owner-suspended@example.test": {
    outcome: "suspended",
    identity: {
      id: 8004,
      name: "Tariq Suspended Owner",
      email: "owner-suspended@example.test",
      phone: "01000000004",
      status: "active",
      role: "tenant_owner",
      permissions: [],
      tenant: {
        id: 903,
        name: "Zamalek Review Club",
        status: "suspended",
        rejectionReason: null,
        subscription: { price: 1500, billingPeriod: "monthly", currency: "EGP", expiresAt: "2026-11-30 23:59:59" },
      },
      isBillingRestricted: true,
      source: "review_fixture",
    },
  },
  "staff@example.test": {
    outcome: "active",
    identity: {
      id: 8005,
      name: "Youssef Review Staff",
      email: "staff@example.test",
      phone: "01000000005",
      status: "active",
      role: "tenant_staff",
      permissions: ["pitches.view", "slots.view"],
      tenant: { id: 901, name: "Floodlights Review Arena", status: "active", rejectionReason: null, subscription: null },
      isBillingRestricted: false,
      source: "review_fixture",
    },
  },
  "staff-billing@example.test": {
    outcome: "awaiting_payment",
    identity: {
      id: 8006,
      name: "Mona Restricted Staff",
      email: "staff-billing@example.test",
      phone: "01000000006",
      status: "active",
      role: "tenant_staff",
      permissions: ["pitches.view", "slots.view"],
      tenant: { id: 902, name: "Maadi Review Courts", status: "awaiting_payment", rejectionReason: null, subscription: null },
      isBillingRestricted: true,
      source: "review_fixture",
    },
  },
  "admin@example.test": {
    outcome: "active",
    identity: {
      id: 8007,
      name: "Platform Review Admin",
      email: "admin@example.test",
      phone: "01000000007",
      status: "active",
      role: "super_admin",
      permissions: [],
      tenant: null,
      isBillingRestricted: false,
      source: "review_fixture",
    },
  },
};

export function isAuthFixtureBundleEnabled(): boolean {
  return true;
}

export function simulateReviewLogin(login: string, password: string): SimulatedAuthResult {
  const key = login.trim().toLowerCase();
  if (key === "timeout@example.test") {
    return { ok: false, outcome: "network_error" };
  }
  if (key === "owner-pending@example.test") {
    return { ok: false, outcome: "pending" };
  }
  if (key === "owner-rejected@example.test") {
    return {
      ok: false,
      outcome: "rejected",
      rejectionReason: "Submitted venue address could not be verified during review.",
    };
  }
  if (key === "staff-inactive@example.test") {
    return { ok: false, outcome: "inactive" };
  }
  if (key === "banned@example.test") {
    return { ok: false, outcome: "banned" };
  }
  if (key === "contradictory@example.test") {
    return { ok: false, outcome: "contradictory_identity" };
  }

  const matched = REVIEW_ACCOUNTS[key];
  if (!matched || password.length < 4) {
    return { ok: false, outcome: "invalid_credentials" };
  }

  return {
    ok: true,
    outcome: matched.outcome,
    token: `review-token-${matched.identity.id}`,
    userId: matched.identity.id,
    simKey: key,
    identity: matched.identity,
  };
}

export function simulateReviewPlayerRegister(input: {
  readonly name: string;
  readonly phone: string;
  readonly email: string;
}): SimulatedAuthResult {
  const emailLower = input.email.trim().toLowerCase();
  const phoneTrim = input.phone.trim();

  if (emailLower === "timeout@example.test") {
    return { ok: false, outcome: "network_error" };
  }
  if (emailLower === "dup@example.test") {
    return {
      ok: false,
      outcome: "validation_error",
      fieldErrors: { email: ["The email address has already been taken."] },
    };
  }
  if (phoneTrim === "01000000099") {
    return {
      ok: false,
      outcome: "validation_error",
      fieldErrors: { phone: ["The phone number has already been taken."] },
    };
  }

  const identity: SafeUserIdentity = {
    id: 8901,
    name: input.name.trim(),
    email: input.email.trim(),
    phone: phoneTrim,
    status: "active",
    role: "player",
    permissions: [],
    tenant: null,
    isBillingRestricted: false,
    source: "review_fixture",
  };

  return {
    ok: true,
    outcome: "active",
    token: "review-token-8901",
    userId: 8901,
    simKey: `registered:${identity.id}`,
    identity,
  };
}

export function simulateReviewMe(simKey: string | undefined, userId: number): SafeUserIdentity | null {
  if (!simKey) return null;
  if (simKey.startsWith("registered:") && userId === 8901) {
    return {
      id: 8901,
      name: "New Review Player",
      email: "new-player@example.test",
      phone: "01000000091",
      status: "active",
      role: "player",
      permissions: [],
      tenant: null,
      isBillingRestricted: false,
      source: "review_fixture",
    };
  }
  return REVIEW_ACCOUNTS[simKey]?.identity ?? null;
}

export function simulateReviewLogout(simKey: string | undefined): {
  readonly upstreamRevoked: boolean;
  readonly uncertain: boolean;
} {
  if (simKey === "owner-suspended@example.test") {
    // Demonstrates honest uncertain upstream revocation in visual review
    return { upstreamRevoked: false, uncertain: true };
  }
  return { upstreamRevoked: true, uncertain: false };
}