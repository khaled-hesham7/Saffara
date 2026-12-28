import {
  getServerTodayIsoDate,
  getVenueTodayIsoDate,
  validateAvailableSlotsQuery,
  type PlayerPitchDetail,
} from "@/features/discovery/adapters";
import {
  assemblePlayingDateAvailability,
  computeRequiredOperatingDates,
  type OperatingDayFetchEntry,
  type PlayingDateAvailabilityPayload,
} from "@/features/discovery/playing-date";
import { isDiscoveryFixtureBundleEnabled } from "@/features/discovery/review/DiscoveryFixtureProvider.enabled";
import type { DiscoveryDataSource } from "@/features/discovery/server/discovery-service";
import { createApiError, type ApiError } from "@/lib/results";
import { isReviewSurfaceEnabled } from "@/lib/review-gate";
import { assertServerOnly } from "@/server/assert-server";
import { getOperatingDaySlots } from "./get-operating-day-slots";

function canUseReviewFixtures(): boolean {
  return isDiscoveryFixtureBundleEnabled() && isReviewSurfaceEnabled();
}

/**
 * Single authoritative D29 actual playing-date reader (D33).
 * ALWAYS uncached — combines only permitted operating days inside A44's
 * inclusive UTC [today, today+60] window. Zero speculative prefetch or retry.
 */
export async function getPlayingDateAvailability(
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
  assertServerOnly("src/data/discovery/get-playing-date-availability.ts");

  const apiTodayUtcIso =
    options?.apiTodayUtcIso ??
    getVenueTodayIsoDate(pitch.venueTimeZone, options?.now) ??
    getServerTodayIsoDate(options?.now);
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
          message:
            "playing_date must be a valid YYYY-MM-DD calendar date within today..today+59.",
          fieldErrors: {
            playing_date: [
              "Provide a valid YYYY-MM-DD date within 60 days including today.",
            ],
          },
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
  let effectiveSource: DiscoveryDataSource =
    options?.sourceHint ?? "unconfigured";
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

    const isOptionalPriorDay = opDate < trimmedPlayingDate;
    const res = await getOperatingDaySlots(
      pitch.id,
      {
        date: opDate,
        openingTime: pitch.openingTime,
        closingTime: pitch.closingTime,
        venueTimeZone: pitch.venueTimeZone,
        allowPriorDayOvernight: isOptionalPriorDay,
      },
      {
        signal: options?.signal,
        simulateRefreshChange: options?.simulateRefreshChange,
      }
    );
    effectiveSource = res.source;
    if (res.ok) {
      entries.push({ operatingDate: opDate, result: res.data, failed: false });
    } else if (isOptionalPriorDay && (res.error.status === 422 || res.error.code === "validation_error")) {
      // Optional prior-day overnight carryover rejected by Laravel (no upcoming slots left) —
      // NEVER erase valid selected-day results!
      entries.push({ operatingDate: opDate, result: null, failed: true });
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

