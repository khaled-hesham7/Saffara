"use server";

import {
  getCurrentIdentity,
  getRestrictedSubscriptionAccess,
  loginWithPassword,
} from "@/features/identity/adapters/auth-adapters";
import {
  isAuthFixtureBundleEnabled,
  simulateReviewLogin,
} from "@/features/identity/review/AuthFixtureProvider.enabled";
import { resolvePostAuthDestination } from "@/features/identity/routing";
import { toClientIdentitySummary, type AuthActionResult } from "@/features/identity/types";
import { validateLoginInput } from "@/features/identity/validators";
import { normalizeLocale } from "@/i18n/config";
import { isReviewSurfaceEnabled } from "@/lib/review-gate";
import { verifyServerActionOrigin } from "@/server/csrf";
import { resolveServerApiConfig } from "@/server/env";
import {
  clearServerSession,
  createCheckoutSessionPayload,
  createSessionPayload,
  isSessionConfigReady,
  writeServerSession,
} from "@/server/session";

/**
 * D33 Server Action for A01 (POST /api/v1/auth/login).
 *
 * Dual-path verification aligned with Laravel 2eaaed5:
 * - Full `account` grants -> verified via A04 (`GET /api/v1/auth/me`) and cross-checked.
 * - Restricted `subscription_checkout` grants (30m) -> NEVER call A04/profile APIs!
 *   Verified once via A06 (`GET /api/v1/partner/subscription`) for matching tenant.
 *   Because A06 omits current actor identity, S07 renders neutral guidance + sign-out
 *   ONLY (withholding owner billing details, amounts, payment history, and S17).
 *   Staff always receive contact-owner guidance.
 */
export async function loginAction(input: {
  readonly login: string;
  readonly password: string;
  readonly locale: string;
  readonly returnTo?: string | null;
}): Promise<AuthActionResult> {
  if (!(await verifyServerActionOrigin())) {
    return { ok: false, outcome: "forbidden", source: "unconfigured" };
  }

  const locale = normalizeLocale(input?.locale) ?? "ar";
  const login = typeof input?.login === "string" ? input.login : "";
  const password = typeof input?.password === "string" ? input.password : "";

  const fieldErrs = validateLoginInput({ login, password });
  if (Object.keys(fieldErrs).length > 0) {
    const mapped: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(fieldErrs)) {
      if (v) mapped[k] = [v];
    }
    return {
      ok: false,
      outcome: "validation_error",
      source: "unconfigured",
      fieldErrors: mapped,
    };
  }

  // Preflight session secret configuration BEFORE calling A01 so missing config
  // NEVER invalidates an existing user token upstream!
  if (!isSessionConfigReady()) {
    return { ok: false, outcome: "config_error", source: "unconfigured" };
  }

  const configRes = resolveServerApiConfig();
  if (configRes.ok) {
    const grantRes = await loginWithPassword(
      { login, password },
      { config: configRes.data }
    );
    if (!grantRes.ok) {
      return {
        ok: false,
        outcome: grantRes.error.outcome,
        source: "live",
        fieldErrors: grantRes.error.error.fieldErrors,
        rejectionReason: grantRes.error.rejectionReason,
        retryAfterMs: grantRes.error.error.retryAfterMs,
      };
    }

    const grant = grantRes.data;

    // Path 1: Restricted `subscription:checkout` grant (NEVER calls A04 or /profile!)
    if (grant.grantKind === "subscription_checkout") {
      if (
        !grant.tenant ||
        !grant.restrictedStatus ||
        !grant.tokenExpiresAtMs ||
        !grant.grantRoles ||
        grant.grantRoles.length !== 1
      ) {
        await clearServerSession();
        return { ok: false, outcome: "contradictory_identity", source: "live" };
      }

      const role = grant.grantRoles[0];
      if (role !== "tenant_owner" && role !== "tenant_staff") {
        await clearServerSession();
        return { ok: false, outcome: "contradictory_identity", source: "live" };
      }

      // Verify current subscription access via A06 (never A04!)
      const subRes = await getRestrictedSubscriptionAccess(grant._serverToken, {
        config: configRes.data,
        expectedTenantId: grant.tenant.id,
      });
      if (!subRes.ok) {
        await clearServerSession();
        return {
          ok: false,
          outcome: subRes.error.outcome,
          source: "live",
        };
      }

      if (
        subRes.data.status !== "awaiting_payment" &&
        subRes.data.status !== "suspended"
      ) {
        await clearServerSession();
        return {
          ok: false,
          outcome: "contradictory_identity",
          source: "live",
        };
      }

      const checkoutPayload = createCheckoutSessionPayload({
        token: grant._serverToken,
        mode: "live",
        userId: grant.userId,
        tenantId: grant.tenant.id,
        restrictedStatus: subRes.data.status,
        tokenExpiresAtMs: grant.tokenExpiresAtMs,
      });
      if (!checkoutPayload) {
        await clearServerSession();
        return { ok: false, outcome: "contradictory_identity", source: "live" };
      }

      const stored = await writeServerSession(checkoutPayload);
      if (!stored) {
        return { ok: false, outcome: "config_error", source: "live" };
      }

      // Keep staff completely outside billing with contact-owner guidance (no amounts/history!).
      if (role === "tenant_staff") {
        return {
          ok: true,
          outcome: subRes.data.status,
          source: "live",
          identity: {
            id: grant.userId,
            name: null,
            role: "tenant_staff",
            tenantName: subRes.data.tenantName,
            tenantStatus: subRes.data.status,
            isBillingRestricted: true,
          },
          destination: {
            kind: "staff_contact_owner",
            reason: subRes.data.status,
          },
        };
      }

      // Owner candidate: A06 omits actor identity (`actorIdentityVerified: false`),
      // so S07 shows neutral restricted access guidance + sign-out ONLY (no billing amounts/S17!).
      return {
        ok: true,
        outcome: subRes.data.status,
        source: "live",
        identity: {
          id: grant.userId,
          name: null,
          role: "tenant_owner",
          tenantName: subRes.data.tenantName,
          tenantStatus: subRes.data.status,
          isBillingRestricted: true,
        },
        destination: {
          kind: "restricted_subscription_checkout",
          billingStatus: subRes.data.status,
          identityVerified: false,
        },
      };
    }

    // Path 2: Full `account` grant -> mandatory A04 verification BEFORE committing session!
    const meRes = await getCurrentIdentity(grant._serverToken, {
      config: configRes.data,
      expectedUserId: grant.userId,
    });
    if (!meRes.ok) {
      await clearServerSession();
      return {
        ok: false,
        outcome: meRes.error.outcome,
        source: "live",
      };
    }

    // Cross-check A01 grant against authoritative A04 before issuing a session!
    if (
      grant.grantRoles !== null &&
      (grant.grantRoles.length !== 1 ||
        grant.grantRoles[0] !== meRes.data.role)
    ) {
      await clearServerSession();
      return { ok: false, outcome: "contradictory_identity", source: "live" };
    }
    if (
      grant.tenant &&
      (!meRes.data.tenant || meRes.data.tenant.id !== grant.tenant.id)
    ) {
      await clearServerSession();
      return { ok: false, outcome: "contradictory_identity", source: "live" };
    }

    const identity = meRes.data;
    const stored = await writeServerSession(
      createSessionPayload({
        token: grant._serverToken,
        mode: "live",
        userId: identity.id,
      })
    );
    if (!stored) {
      return { ok: false, outcome: "config_error", source: "live" };
    }

    return {
      ok: true,
      outcome: "active",
      source: "live",
      identity: toClientIdentitySummary(identity),
      destination: resolvePostAuthDestination(identity, locale, input.returnTo),
    };
  }

  // Isolated visual review simulation (NEVER reachable in normal production!)
  if (isAuthFixtureBundleEnabled() && isReviewSurfaceEnabled()) {
    const sim = simulateReviewLogin(login, password);
    if (!sim || !sim.ok || !sim.identity || !sim.token || !sim.userId) {
      return {
        ok: false,
        outcome: sim?.outcome ?? "invalid_credentials",
        source: "review_fixture",
        fieldErrors: sim?.fieldErrors ?? null,
        rejectionReason: sim?.rejectionReason ?? null,
      };
    }

    const isRestrictedSim =
      sim.identity.tenant &&
      (sim.identity.tenant.status === "awaiting_payment" ||
        sim.identity.tenant.status === "suspended");

    if (isRestrictedSim && sim.identity.tenant) {
      const status = sim.identity.tenant.status as "awaiting_payment" | "suspended";
      const checkoutPayload = createCheckoutSessionPayload({
        token: sim.token,
        mode: "review_fixture",
        userId: sim.userId,
        tenantId: sim.identity.tenant.id,
        restrictedStatus: status,
        tokenExpiresAtMs: Date.now() + 30 * 60 * 1000,
        simKey: sim.simKey,
      });
      if (!checkoutPayload) {
        return { ok: false, outcome: "contradictory_identity", source: "review_fixture" };
      }
      const stored = await writeServerSession(checkoutPayload);
      if (!stored) {
        return { ok: false, outcome: "config_error", source: "review_fixture" };
      }
      return {
        ok: true,
        outcome: status,
        source: "review_fixture",
        identity: toClientIdentitySummary(sim.identity),
        destination:
          sim.identity.role === "tenant_staff"
            ? { kind: "staff_contact_owner", reason: status }
            : { kind: "restricted_subscription_checkout", billingStatus: status, identityVerified: false },
      };
    }

    const stored = await writeServerSession(
      createSessionPayload({
        token: sim.token,
        mode: "review_fixture",
        userId: sim.userId,
        simKey: sim.simKey,
      })
    );
    if (!stored) {
      return { ok: false, outcome: "config_error", source: "review_fixture" };
    }

    return {
      ok: true,
      outcome: sim.outcome,
      source: "review_fixture",
      identity: toClientIdentitySummary(sim.identity),
      destination: resolvePostAuthDestination(sim.identity, locale, input.returnTo),
    };
  }

  return { ok: false, outcome: "config_error", source: "unconfigured" };
}
