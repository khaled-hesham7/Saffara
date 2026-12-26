import {
  explorePitches,
  getPlayerPitchAvailableSlots,
  getPlayerPitchDetail,
  getServerTodayIsoDate,
  validateAvailableSlotsQuery,
  validateExploreQuery,
  type AvailableSlotsQueryInput,
  type ExplorePitchesQueryInput,
  type ExplorePitchesResult,
  type PitchDetailQueryInput,
  type PlayerAvailableSlotsResult,
  type PlayerPitchDetail,
} from "@/features/discovery/adapters";
import {
  isDiscoveryFixtureBundleEnabled,
  loadReviewAvailableSlotsFixture,
  loadReviewExploreFixtures,
  loadReviewPitchDetailFixture,
} from "@/features/discovery/review/DiscoveryFixtureProvider.enabled";
import { createApiError, type ApiError } from "@/lib/results";
import { isReviewSurfaceEnabled } from "@/lib/review-gate";
import { assertServerOnly } from "@/server/assert-server";
import { resolveServerApiConfig } from "@/server/env";
import { validatePositiveIntegerId } from "@/server/operations";

export type DiscoveryDataSource = "live" | "review_fixture" | "unconfigured";

export type DiscoveryReadOutcome<T> =
  | {
      readonly ok: true;
      readonly data: T;
      readonly source: "live" | "review_fixture";
    }
  | {
      readonly ok: false;
      readonly error: ApiError;
      readonly source: "live" | "review_fixture" | "unconfigured";
    };

function canUseReviewFixtures(): boolean {
  return isDiscoveryFixtureBundleEnabled() && isReviewSurfaceEnabled();
}

function unconfiguredError(operationId: string): ApiError {
  return createApiError({
    code: "config_error",
    message: "Live discovery API is not configured in this environment.",
    operationId,
  });
}

export async function readExploreVenues(
  input: ExplorePitchesQueryInput = {},
  options?: { readonly signal?: AbortSignal }
): Promise<DiscoveryReadOutcome<ExplorePitchesResult>> {
  assertServerOnly("src/features/discovery/server/discovery-service.ts");

  const configRes = resolveServerApiConfig();
  if (configRes.ok) {
    const res = await explorePitches(input, {
      config: configRes.data,
      signal: options?.signal,
    });
    return res.ok
      ? { ok: true, data: res.data, source: "live" }
      : { ok: false, error: res.error, source: "live" };
  }

  if (canUseReviewFixtures()) {
    const todayIso = getServerTodayIsoDate();
    const validation = validateExploreQuery(input, todayIso);
    if (!validation.ok) {
      return { ok: false, error: validation.error, source: "review_fixture" };
    }
    const fixture = loadReviewExploreFixtures(input);
    if (fixture) {
      return fixture.ok
        ? { ok: true, data: fixture.data, source: "review_fixture" }
        : { ok: false, error: fixture.error, source: "review_fixture" };
    }
  }

  return { ok: false, error: unconfiguredError("A42"), source: "unconfigured" };
}

export async function readPitchDetail(
  pitchId: number | string,
  query: PitchDetailQueryInput = {}
): Promise<DiscoveryReadOutcome<PlayerPitchDetail>> {
  assertServerOnly("src/features/discovery/server/discovery-service.ts");

  const idRes = validatePositiveIntegerId(pitchId, "pitch");
  if (!idRes.ok) {
    return { ok: false, error: idRes.error, source: "unconfigured" };
  }

  const configRes = resolveServerApiConfig();
  if (configRes.ok) {
    const res = await getPlayerPitchDetail(idRes.data, query, {
      config: configRes.data,
    });
    return res.ok
      ? { ok: true, data: res.data, source: "live" }
      : { ok: false, error: res.error, source: "live" };
  }

  if (canUseReviewFixtures()) {
    const fixture = loadReviewPitchDetailFixture(idRes.data);
    if (fixture) {
      return fixture.ok
        ? { ok: true, data: fixture.data, source: "review_fixture" }
        : { ok: false, error: fixture.error, source: "review_fixture" };
    }
  }

  return { ok: false, error: unconfiguredError("A43"), source: "unconfigured" };
}

export async function readPitchAvailableSlots(
  pitchId: number | string,
  query: AvailableSlotsQueryInput = {},
  options?: {
    readonly signal?: AbortSignal;
    readonly simulateRefreshChange?: boolean;
  }
): Promise<DiscoveryReadOutcome<PlayerAvailableSlotsResult>> {
  assertServerOnly("src/features/discovery/server/discovery-service.ts");

  const idRes = validatePositiveIntegerId(pitchId, "pitch");
  if (!idRes.ok) {
    return { ok: false, error: idRes.error, source: "unconfigured" };
  }

  const todayIso = getServerTodayIsoDate();
  const dateStr = query.date?.trim() || todayIso;
  const validation = validateAvailableSlotsQuery({ date: dateStr }, todayIso);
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

  return { ok: false, error: unconfiguredError("A44"), source: "unconfigured" };
}
