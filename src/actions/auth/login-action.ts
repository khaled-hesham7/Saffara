"use server";

import {
  getCurrentIdentity,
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
  createSessionPayload,
  isSessionConfigReady,
  writeServerSession,
} from "@/server/session";

/**
 * D33 Server Action for A01 (POST /api/v1/auth/login) + mandatory A04 verification.
 *
 * Security invariants:
 * - Verifies exact same-origin / Sec-Fetch-Site.
 * - Never auto-retries login mutations.
 * - Parses normal vs billing-restricted 200 responses separately.
 * - Always resolves A04 before granting access; clears cookie if A04 fails or contradicts.
 * - Never returns tokens, passwords, or raw upstream responses to the client.
 * - Never touches shared public catalog caches or tags.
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

    // Mandatory A04 verification BEFORE committing session or routing!
    const meRes = await getCurrentIdentity(grantRes.data._serverToken, {
      config: configRes.data,
      expectedUserId: grantRes.data.userId,
      fallbackSubscription: grantRes.data.subscription,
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
      grantRes.data.grantRoles !== null &&
      (grantRes.data.grantRoles.length !== 1 ||
        grantRes.data.grantRoles[0] !== meRes.data.role)
    ) {
      await clearServerSession();
      return { ok: false, outcome: "contradictory_identity", source: "live" };
    }
    if (
      grantRes.data.tenant &&
      (!meRes.data.tenant || meRes.data.tenant.id !== grantRes.data.tenant.id)
    ) {
      await clearServerSession();
      return { ok: false, outcome: "contradictory_identity", source: "live" };
    }
    if (
      grantRes.data.isBillingRestricted &&
      meRes.data.tenant?.status !== grantRes.data.restrictedStatus
    ) {
      await clearServerSession();
      return { ok: false, outcome: "contradictory_identity", source: "live" };
    }

    // Never expose owner billing details to staff!
    const identity =
      meRes.data.role === "tenant_owner" && grantRes.data.isBillingRestricted
        ? {
            ...meRes.data,
            isBillingRestricted: true,
            tenant: meRes.data.tenant
              ? {
                  ...meRes.data.tenant,
                  status: grantRes.data.restrictedStatus ?? meRes.data.tenant.status,
                  subscription:
                    meRes.data.tenant.subscription ?? grantRes.data.subscription,
                }
              : grantRes.data.tenant,
          }
        : meRes.data;

    const stored = await writeServerSession(
      createSessionPayload({
        token: grantRes.data._serverToken,
        mode: "live",
        userId: identity.id,
      })
    );
    if (!stored) {
      return { ok: false, outcome: "config_error", source: "live" };
    }

    return {
      ok: true,
      outcome: grantRes.data.restrictedStatus ?? "active",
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