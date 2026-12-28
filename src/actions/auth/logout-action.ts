"use server";

import { logoutSession } from "@/features/identity/adapters/auth-adapters";
import {
  isAuthFixtureBundleEnabled,
  simulateReviewLogout,
} from "@/features/identity/review/AuthFixtureProvider.enabled";
import type { LogoutActionResult } from "@/features/identity/types";
import { isReviewSurfaceEnabled } from "@/lib/review-gate";
import { verifyServerActionOrigin } from "@/server/csrf";
import { resolveServerApiConfig } from "@/server/env";
import { clearServerSession, readServerSession } from "@/server/session";

/**
 * D33 Server Action for A05 (POST /api/v1/auth/logout).
 *
 * - Calls upstream revocation at most ONCE.
 * - ALWAYS clears local sealed session cookie even if upstream revocation fails.
 * - Communicates uncertainty honestly when upstream revocation could not be confirmed.
 * - Never touches public catalog caches or tags.
 */
export async function logoutAction(): Promise<LogoutActionResult> {
  if (!(await verifyServerActionOrigin())) {
    // Truthful refusal: nothing was revoked or cleared on cross-origin CSRF rejection.
    return {
      ok: false,
      localCleared: false,
      upstreamRevoked: false,
      uncertain: true,
      reason: "forbidden",
    };
  }

  const session = await readServerSession();
  let upstreamRevoked = false;
  let uncertain = false;

  try {
    if (session?.m === "live") {
      const configRes = resolveServerApiConfig();
      if (configRes.ok) {
        const res = await logoutSession(session.t, { config: configRes.data });
        upstreamRevoked = res.upstreamRevoked;
        uncertain = res.uncertain;
      } else {
        uncertain = true;
      }
    } else if (
      session?.m === "review_fixture" &&
      isAuthFixtureBundleEnabled() &&
      isReviewSurfaceEnabled()
    ) {
      const sim = simulateReviewLogout(session.simKey);
      upstreamRevoked = sim?.upstreamRevoked ?? true;
      uncertain = sim?.uncertain ?? false;
    } else {
      // No active session — nothing to revoke upstream
      upstreamRevoked = true;
      uncertain = false;
    }
  } finally {
    // Always clear local session cookie unconditionally!
    await clearServerSession();
  }

  return {
    ok: true,
    localCleared: true,
    upstreamRevoked,
    uncertain,
  };
}