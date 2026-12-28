"use server";

import {
  getCurrentIdentity,
  registerPlayer,
} from "@/features/identity/adapters/auth-adapters";
import {
  isAuthFixtureBundleEnabled,
  simulateReviewPlayerRegister,
} from "@/features/identity/review/AuthFixtureProvider.enabled";
import { resolvePostAuthDestination } from "@/features/identity/routing";
import { toClientIdentitySummary, type AuthActionResult } from "@/features/identity/types";
import { validatePlayerRegisterInput } from "@/features/identity/validators";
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
 * D33 Server Action for A02 (POST /api/v1/auth/register) — optional player signup.
 *
 * - Never auto-retries registration writes.
 * - Immediately verifies the issued credential via A04 so no second login is needed.
 * - Never exposes tokens, passwords, or raw responses to client code.
 * - Never affects A03 (venue onboarding remains pending-only).
 * - Never touches shared public catalog caches or tags.
 */
export async function registerPlayerAction(input: {
  readonly name: string;
  readonly phone: string;
  readonly email: string;
  readonly password: string;
  readonly locale: string;
  readonly returnTo?: string | null;
}): Promise<AuthActionResult> {
  if (!(await verifyServerActionOrigin())) {
    return { ok: false, outcome: "forbidden", source: "unconfigured" };
  }

  const locale = normalizeLocale(input?.locale) ?? "ar";
  const name = typeof input?.name === "string" ? input.name : "";
  const phone = typeof input?.phone === "string" ? input.phone : "";
  const email = typeof input?.email === "string" ? input.email : "";
  const password = typeof input?.password === "string" ? input.password : "";

  const fieldErrs = validatePlayerRegisterInput({ name, phone, email, password });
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

  // Preflight session secret configuration BEFORE calling A02 so missing config
  // NEVER creates an orphan player account upstream!
  if (!isSessionConfigReady()) {
    return { ok: false, outcome: "config_error", source: "unconfigured" };
  }

  const configRes = resolveServerApiConfig();
  if (configRes.ok) {
    const grantRes = await registerPlayer(
      { name, phone, email, password },
      { config: configRes.data }
    );
    if (!grantRes.ok) {
      return {
        ok: false,
        outcome: grantRes.error.outcome,
        source: "live",
        fieldErrors: grantRes.error.error.fieldErrors,
        retryAfterMs: grantRes.error.error.retryAfterMs,
      };
    }

    // Verify new player session with A04 immediately (no second login needed!)
    const meRes = await getCurrentIdentity(grantRes.data._serverToken, {
      config: configRes.data,
      expectedUserId: grantRes.data.userId,
    });
    if (!meRes.ok) {
      await clearServerSession();
      return {
        ok: false,
        outcome: meRes.error.outcome,
        source: "live",
      };
    }
    // A02 MUST resolve to an active player account before issuing a session!
    if (meRes.data.role !== "player" || meRes.data.status !== "active") {
      await clearServerSession();
      return {
        ok: false,
        outcome: "contradictory_identity",
        source: "live",
      };
    }

    const stored = await writeServerSession(
      createSessionPayload({
        token: grantRes.data._serverToken,
        mode: "live",
        userId: meRes.data.id,
      })
    );
    if (!stored) {
      return { ok: false, outcome: "config_error", source: "live" };
    }

    return {
      ok: true,
      outcome: "active",
      source: "live",
      identity: toClientIdentitySummary(meRes.data),
      destination: resolvePostAuthDestination(meRes.data, locale, input.returnTo),
    };
  }

  if (isAuthFixtureBundleEnabled() && isReviewSurfaceEnabled()) {
    const sim = simulateReviewPlayerRegister({ name, phone, email });
    if (!sim || !sim.ok || !sim.identity || !sim.token || !sim.userId) {
      return {
        ok: false,
        outcome: sim?.outcome ?? "network_error",
        source: "review_fixture",
        fieldErrors: sim?.fieldErrors ?? null,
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
      outcome: "active",
      source: "review_fixture",
      identity: toClientIdentitySummary(sim.identity),
      destination: resolvePostAuthDestination(sim.identity, locale, input.returnTo),
    };
  }

  return { ok: false, outcome: "config_error", source: "unconfigured" };
}