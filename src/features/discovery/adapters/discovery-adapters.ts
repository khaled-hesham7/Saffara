import type { Result } from "@/lib/results";
import { assertServerOnly } from "@/server/assert-server";
import { validatePositiveIntegerId } from "@/server/operations";
import {
  executeApiOperation,
  type TransportOptions,
} from "@/server/transport";
import type {
  AvailableSlotsQueryInput,
  ExplorePitchesQueryInput,
  ExplorePitchesResult,
  PitchDetailQueryInput,
  PlayerAvailableSlotsResult,
  PlayerPitchDetail,
} from "./types";
import {
  getServerTodayIsoDate,
  getVenueTodayIsoDate,
  parseAvailableSlotsResponse,
  parseExploreResponse,
  parsePitchDetailResponse,
  validateAvailableSlotsQuery,
  validateExploreQuery,
  validatePitchDetailQuery,
} from "./validators";

export interface DiscoveryAdapterOptions extends TransportOptions {
  /** Explicit YYYY-MM-DD reference date for deterministic validation in tests and SSR. */
  readonly todayIsoDate?: string;
  /** Deterministic clock hook used when todayIsoDate is omitted (evaluated in Laravel UTC timezone). */
  readonly now?: () => Date;
}

/**
 * A42 · GET /api/v1/player/explore
 * Pure read; safe for a single controlled transient retry.
 */
export async function explorePitches(
  input: ExplorePitchesQueryInput = {},
  options: DiscoveryAdapterOptions = {}
): Promise<Result<ExplorePitchesResult>> {
  assertServerOnly("src/features/discovery/adapters/discovery-adapters.ts");

  const referenceDate =
    options.todayIsoDate ?? getServerTodayIsoDate(options.now);
  const queryRes = validateExploreQuery(input, referenceDate);
  if (!queryRes.ok) {
    return queryRes;
  }

  const transportRes = await executeApiOperation(
    {
      operationId: "A42",
      pathParams: undefined,
      query: queryRes.data,
    },
    options
  );
  if (!transportRes.ok) {
    return transportRes;
  }

  return parseExploreResponse(transportRes.data.body);
}

/**
 * A43 · GET /api/v1/player/pitches/{pitch}
 * Pure read; safe for a single controlled transient retry.
 */
export async function getPlayerPitchDetail(
  pitchId: number | string,
  query: PitchDetailQueryInput = {},
  options: DiscoveryAdapterOptions = {}
): Promise<Result<PlayerPitchDetail>> {
  assertServerOnly("src/features/discovery/adapters/discovery-adapters.ts");

  const idRes = validatePositiveIntegerId(pitchId, "pitch");
  if (!idRes.ok) {
    return idRes;
  }

  const queryRes = validatePitchDetailQuery(query);
  if (!queryRes.ok) {
    return queryRes;
  }

  const transportRes = await executeApiOperation(
    {
      operationId: "A43",
      pathParams: { pitch: idRes.data },
      query: queryRes.data,
    },
    options
  );
  if (!transportRes.ok) {
    return transportRes;
  }

  return parsePitchDetailResponse(transportRes.data.body, idRes.data);
}

/**
 * A44 · GET /api/v1/player/pitches/{pitch}/available-slots
 * IMPORTANT: Upstream Laravel PitchSlotService may generate missing slots when
 * an eligible date has zero rows — transport marks A44 as non-retryable.
 * Preserves raw operating date (D29) and never invents missing channel status.
 */
export async function getPlayerPitchAvailableSlots(
  pitchId: number | string,
  query: AvailableSlotsQueryInput = {},
  options: DiscoveryAdapterOptions = {}
): Promise<Result<PlayerAvailableSlotsResult>> {
  assertServerOnly("src/features/discovery/adapters/discovery-adapters.ts");

  const idRes = validatePositiveIntegerId(pitchId, "pitch");
  if (!idRes.ok) {
    return idRes;
  }

  const referenceDate =
    options.todayIsoDate ??
    getVenueTodayIsoDate(query.venueTimeZone, options.now) ??
    getServerTodayIsoDate(options.now);
  const queryRes = validateAvailableSlotsQuery(query, referenceDate);
  if (!queryRes.ok) {
    return queryRes;
  }

  const transportRes = await executeApiOperation(
    {
      operationId: "A44",
      pathParams: { pitch: idRes.data },
      query: queryRes.data,
    },
    options
  );
  if (!transportRes.ok) {
    return transportRes;
  }

  return parseAvailableSlotsResponse(
    transportRes.data.body,
    {
      openingTime: query.openingTime,
      closingTime: query.closingTime,
    },
    {
      pitchId: idRes.data,
      date: typeof queryRes.data.date === "string" ? queryRes.data.date : undefined,
    }
  );
}
