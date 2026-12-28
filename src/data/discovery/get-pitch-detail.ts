import { cache } from "react";
import {
  getPlayerPitchDetail,
  type PlayerPitchDetail,
} from "@/features/discovery/adapters";
import {
  isDiscoveryFixtureBundleEnabled,
  loadReviewPitchDetailFixture,
} from "@/features/discovery/review/DiscoveryFixtureProvider.enabled";
import type { DiscoveryReadOutcome } from "@/features/discovery/server/discovery-service";
import { createApiError, type ApiError } from "@/lib/results";
import { isReviewSurfaceEnabled } from "@/lib/review-gate";
import { assertServerOnly } from "@/server/assert-server";
import { resolveServerApiConfig } from "@/server/env";
import { validatePositiveIntegerId } from "@/server/operations";

function canUseReviewFixtures(): boolean {
  return isDiscoveryFixtureBundleEnabled() && isReviewSurfaceEnabled();
}

function unconfiguredError(): ApiError {
  return createApiError({
    code: "config_error",
    message: "Live discovery API is not configured in this environment.",
    operationId: "A43",
  });
}

/**
 * Request-scoped deduplicated A43 reader (D33).
 * ALWAYS fresh across requests (keeps contact, status, timezone, hours & prices fresh);
 * deduplicated within a single render across generateMetadata + PitchDetailPage
 * using a normalized positive integer ID.
 */
const readPitchDetailById = cache(
  async (pitchId: number): Promise<DiscoveryReadOutcome<PlayerPitchDetail>> => {
    assertServerOnly("src/data/discovery/get-pitch-detail.ts");

    const configRes = resolveServerApiConfig();
    if (configRes.ok) {
      const res = await getPlayerPitchDetail(
        pitchId,
        {},
        { config: configRes.data }
      );
      return res.ok
        ? { ok: true, data: res.data, source: "live" }
        : { ok: false, error: res.error, source: "live" };
    }

    if (canUseReviewFixtures()) {
      const fixture = loadReviewPitchDetailFixture(pitchId);
      if (fixture) {
        return fixture.ok
          ? { ok: true, data: fixture.data, source: "review_fixture" }
          : { ok: false, error: fixture.error, source: "review_fixture" };
      }
    }

    return { ok: false, error: unconfiguredError(), source: "unconfigured" };
  }
);

export async function getPitchDetail(
  pitchId: number | string
): Promise<DiscoveryReadOutcome<PlayerPitchDetail>> {
  assertServerOnly("src/data/discovery/get-pitch-detail.ts");

  const idRes = validatePositiveIntegerId(pitchId, "pitch");
  if (!idRes.ok) {
    return { ok: false, error: idRes.error, source: "unconfigured" };
  }
  return readPitchDetailById(idRes.data);
}

