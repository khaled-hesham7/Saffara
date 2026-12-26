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
import {
  assemblePlayingDateAvailability,
  computeRequiredOperatingDates,
  type OperatingDayFetchEntry,
  type PlayingDateAvailabilityPayload,
} from "@/features/discovery/playing-date";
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

/**
 * Assembles confirmed starts strictly matching the player's selected actual
 * local playing date (D29), combining ONLY permitted operating days inside
 * A44's inclusive UTC [today, today+60] window. Zero speculative prefetch.
 */
export async function readPitchPlayingDateAvailability(
  pitch: PlayerPitchDetail,
  playingDate: string,
  options?: {
    readonly signal?: AbortSignal;
    readonly simulateRefreshChange?: boolean;
    readonly simulatePriorDayFail?: boolean;
    readonly simulateCurrentDayFail?: boolean;
    readonly now?: () => Date;
    readonly apiTodayUtcIso?: string;
    readonly sourceHint?: DiscoveryDataSource;
  }
): Promise<{
  readonly payload: PlayingDateAvailabilityPayload;
  readonly source: DiscoveryDataSource;
  readonly error: ApiError | null;
}> {
  assertServerOnly("src/features/discovery/server/discovery-service.ts");

  const apiTodayUtcIso =
    options?.apiTodayUtcIso ?? getServerTodayIsoDate(options?.now);
  const trimmedPlayingDate = playingDate.trim();
  const validation = validateAvailableSlotsQuery(
    { date: trimmedPlayingDate },
    apiTodayUtcIso
  );
  if (!trimmedPlayingDate || !validation.ok) {
    const error = !validation.ok
      ? validation.error
      : createApiError({
          code: "invalid_request",
          status: 400,
          message: "playing_date must be a valid YYYY-MM-DD calendar date within today..today+60.",
          fieldErrors: { playing_date: ["Provide a valid YYYY-MM-DD date within 60 days from today."] },
          operationId: "A44",
        });
    return {
      payload: {
        playingDate: trimmedPlayingDate,
        pitch: { id: pitch.id, name: pitch.name },
        coverageStatus: "unavailable",
        partialReasons: ["selected_day_out_of_range"],
        requestedOperatingDates: [],
        failedOperatingDates: [],
        skippedOperatingDates: trimmedPlayingDate ? [trimmedPlayingDate] : [],
        slots: [],
      },
      source: options?.sourceHint ?? "unconfigured",
      error,
    };
  }

  const plan = computeRequiredOperatingDates(
    trimmedPlayingDate,
    pitch.openingTime,
    pitch.closingTime,
    apiTodayUtcIso
  );

  const entries: OperatingDayFetchEntry[] = [];
  let effectiveSource: DiscoveryDataSource = options?.sourceHint ?? "unconfigured";
  let lastError: ApiError | null = null;

  for (const opDate of plan.permittedDates) {
    if (
      options?.simulatePriorDayFail &&
      opDate < trimmedPlayingDate &&
      canUseReviewFixtures()
    ) {
      entries.push({ operatingDate: opDate, result: null, failed: true });
      effectiveSource = "review_fixture";
      lastError = createApiError({
        code: "upstream_error",
        status: 502,
        message: "Simulated prior-day read failure.",
        operationId: "A44",
      });
      continue;
    }

    if (
      options?.simulateCurrentDayFail &&
      opDate === trimmedPlayingDate &&
      canUseReviewFixtures()
    ) {
      entries.push({ operatingDate: opDate, result: null, failed: true });
      effectiveSource = "review_fixture";
      lastError = createApiError({
        code: "upstream_error",
        status: 502,
        message: "Simulated selected-day read failure.",
        operationId: "A44",
      });
      continue;
    }

    const res = await readPitchAvailableSlots(
      pitch.id,
      {
        date: opDate,
        openingTime: pitch.openingTime,
        closingTime: pitch.closingTime,
      },
      {
        signal: options?.signal,
        simulateRefreshChange: options?.simulateRefreshChange,
      }
    );
    effectiveSource = res.source;
    if (res.ok) {
      entries.push({ operatingDate: opDate, result: res.data, failed: false });
    } else {
      entries.push({ operatingDate: opDate, result: null, failed: true });
      lastError = res.error;
    }
  }

  const payload = assemblePlayingDateAvailability(entries, {
    selectedPlayingDate: trimmedPlayingDate,
    pitch: { id: pitch.id, name: pitch.name },
    openingTime: pitch.openingTime,
    closingTime: pitch.closingTime,
    venueTimeZone: pitch.venueTimeZone ?? null,
    apiTodayUtcIso,
    skippedDates: plan.skippedDates,
    initialPartialReasons: plan.partialReasons,
    now: options?.now,
  });

  return { payload, source: effectiveSource, error: lastError };
}
