import { cache } from "react";
import { getCurrentIdentity } from "@/features/identity/adapters/auth-adapters";
import {
  isAuthFixtureBundleEnabled,
  simulateReviewMe,
} from "@/features/identity/review/AuthFixtureProvider.enabled";
import type { CurrentUserState } from "@/features/identity/types";
import { isReviewSurfaceEnabled } from "@/lib/review-gate";
import { assertServerOnly } from "@/server/assert-server";
import { resolveServerApiConfig } from "@/server/env";
import { readServerSession } from "@/server/session";

/**
 * Single authoritative server-only A04 reader (M08 / D33).
 *
 * - Deduplicated strictly within ONE server render request via `React.cache`.
 * - NEVER uses `unstable_cache` or any shared/public cache tag.
 * - Fails closed on missing, expired, malformed, or contradictory identities —
 *   NEVER assigns a default role.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUserState> => {
  assertServerOnly("src/data/identity/get-current-user.ts");

  const session = await readServerSession();
  if (!session) {
    return { status: "anonymous", identity: null };
  }

  // Review simulation branch (strictly gated by BOTH build bundle AND runtime flag)
  if (session.m === "review_fixture") {
    if (!isAuthFixtureBundleEnabled() || !isReviewSurfaceEnabled()) {
      return { status: "invalid", identity: null, reason: "forbidden" };
    }
    const simIdentity = simulateReviewMe(session.simKey, session.u);
    if (!simIdentity) {
      return { status: "expired", identity: null };
    }
    return { status: "authenticated", identity: simIdentity };
  }

  // Live A04 verification against configured Laravel API origin
  const configRes = resolveServerApiConfig();
  if (!configRes.ok) {
    return { status: "invalid", identity: null, reason: "config_error" };
  }

  const meRes = await getCurrentIdentity(session.t, {
    config: configRes.data,
    expectedUserId: session.u,
  });

  if (!meRes.ok) {
    if (meRes.error.outcome === "invalid_credentials") {
      return { status: "expired", identity: null };
    }
    return { status: "invalid", identity: null, reason: meRes.error.outcome };
  }

  return { status: "authenticated", identity: meRes.data };
});