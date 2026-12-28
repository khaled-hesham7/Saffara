import { cache } from "react";
import { getRestrictedSubscriptionAccess } from "@/features/identity/adapters/auth-adapters";
import {
  isAuthFixtureBundleEnabled,
  simulateReviewMe,
} from "@/features/identity/review/AuthFixtureProvider.enabled";
import type { RestrictedCheckoutState } from "@/features/identity/types";
import { isReviewSurfaceEnabled } from "@/lib/review-gate";
import { assertServerOnly } from "@/server/assert-server";
import { resolveServerApiConfig } from "@/server/env";
import { readServerSession } from "@/server/session";

/**
 * Dedicated server-only, private, uncached A06 reader for `subscription_checkout` sessions.
 *
 * - Strictly isolated from `getCurrentUser` (A04).
 * - Never caches across requests (`React.cache` only, never `unstable_cache`).
 * - Never infers actor ownership from `can_pay`. Always returns `actorIdentityVerified: false`
 *   until the backend authoritatively returns current actor identity on each A06 read.
 * - Never promotes a checkout session to a full account when the venue activates!
 */
export const getRestrictedCheckoutState = cache(
  async (): Promise<RestrictedCheckoutState> => {
    assertServerOnly("src/data/identity/get-restricted-checkout.ts");

    const session = await readServerSession();
    if (!session || session.k !== "subscription_checkout") {
      return { status: "none" };
    }

    if (!session.tid || !session.rs) {
      return { status: "expired" };
    }

    if (session.m === "review_fixture") {
      if (!isAuthFixtureBundleEnabled() || !isReviewSurfaceEnabled()) {
        return { status: "unavailable", reason: "forbidden" };
      }
      const sim = simulateReviewMe(session.simKey, session.u);
      if (!sim || !sim.tenant || sim.tenant.id !== session.tid) {
        return { status: "expired" };
      }
      if (sim.tenant.status === "active") {
        return { status: "activation_required" };
      }
      if (sim.tenant.status !== "awaiting_payment" && sim.tenant.status !== "suspended") {
        return { status: "unavailable", reason: "contradictory_identity" };
      }
      return {
        status: "restricted",
        tenantName: sim.tenant.name,
        billingStatus: sim.tenant.status,
        actorIdentityVerified: false,
      };
    }

    const configRes = resolveServerApiConfig();
    if (!configRes.ok) {
      return { status: "unavailable", reason: "config_error" };
    }

    const subRes = await getRestrictedSubscriptionAccess(session.t, {
      config: configRes.data,
      expectedTenantId: session.tid,
    });

    if (!subRes.ok) {
      if (subRes.error.outcome === "invalid_credentials") {
        return { status: "expired" };
      }
      return { status: "unavailable", reason: subRes.error.outcome };
    }

    // Venue became active after checkout login -> require a fresh normal login!
    if (subRes.data.status === "active") {
      return { status: "activation_required" };
    }

    if (subRes.data.status !== "awaiting_payment" && subRes.data.status !== "suspended") {
      return { status: "unavailable", reason: "contradictory_identity" };
    }

    return {
      status: "restricted",
      tenantName: subRes.data.tenantName,
      billingStatus: subRes.data.status,
      actorIdentityVerified: false,
    };
  }
);
