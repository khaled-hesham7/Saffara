import {
  getPlayerPitchAvailableSlots,
  getServerTodayIsoDate,
  getVenueTodayIsoDate,
  validateAvailableSlotsQuery,
  type AvailableSlotsQueryInput,
  type PlayerAvailableSlotsResult,
} from "@/features/discovery/adapters";
import {
  isDiscoveryFixtureBundleEnabled,
  loadReviewAvailableSlotsFixture,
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
    operationId: "A44",
  });
}

/**
 * Single authoritative A44 single operating-day reader (D33).
 * ALWAYS uncached — PitchSlotService may generate missing slots on read.
 * Never prefetched, never auto-retried, never called from metadata.
 */
export async function getOperatingDaySlots(
  pitchId: number | string,
  query: AvailableSlotsQueryInput = {},
  options?: {
    readonly signal?: AbortSignal;
    readonly simulateRefreshChange?: boolean;
  }
): Promise<DiscoveryReadOutcome<PlayerAvailableSlotsResult>> {
  assertServerOnly("src/data/discovery/get-operating-day-slots.ts");

  const idRes = validatePositiveIntegerId(pitchId, "pitch");
  if (!idRes.ok) {
    return { ok: false, error: idRes.error, source: "unconfigured" };
  }

  const todayIso =
    getVenueTodayIsoDate(query.venueTimeZone) ?? getServerTodayIsoDate();
  const dateStr = query.date?.trim() || todayIso;
  const validation = validateAvailableSlotsQuery(
    {
      date: dateStr,
      allowPriorDayOvernight: query.allowPriorDayOvernight,
    },
    todayIso
  );
  if (!validation.ok) {
    return { ok: false, error: validation.error, source: "unconfigured" };
  }

  const configRes = resolveServerApiConfig();
  if (configRes.ok) {
    const res = await getPlayerPitchAvailableSlots(
      idRes.data,
      {
        date: dateStr,
        openingTime: query.openingTime,
        closingTime: query.closingTime,
        venueTimeZone: query.venueTimeZone,
        allowPriorDayOvernight: query.allowPriorDayOvernight,
      },
      {
        config: configRes.data,
        todayIsoDate: todayIso,
        signal: options?.signal,
      }
    );
    return res.ok
      ? { ok: true, data: res.data, source: "live" }
      : { ok: false, error: res.error, source: "live" };
  }

  if (canUseReviewFixtures()) {
    const fixture = loadReviewAvailableSlotsFixture(
      idRes.data,
      dateStr,
      options?.simulateRefreshChange
    );
    if (fixture) {
      return fixture.ok
        ? { ok: true, data: fixture.data, source: "review_fixture" }
        : { ok: false, error: fixture.error, source: "review_fixture" };
    }
  }

  return { ok: false, error: unconfiguredError(), source: "unconfigured" };
}

