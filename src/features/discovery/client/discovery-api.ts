import type {
  ExplorePitchesQueryInput,
  ExplorePitchesResult,
} from "../adapters/types";
import type { PlayingDateAvailabilityPayload } from "../playing-date";

/**
 * Isolated browser fetch helpers for cancellable interactive discovery reads (D33).
 * Components never construct upstream paths, cache policy, or cache tags directly.
 */

export interface ClientExploreResponse {
  readonly ok: boolean;
  readonly source?: "live" | "review_fixture" | "unconfigured";
  readonly data?: ExplorePitchesResult;
  readonly error?: { readonly message?: string };
}

export interface ClientAvailabilityResponse {
  readonly ok: boolean;
  readonly source?: "live" | "review_fixture" | "unconfigured";
  readonly data?: PlayingDateAvailabilityPayload;
  readonly error?: { readonly message?: string };
}

function toExploreQueryString(
  filters: ExplorePitchesQueryInput,
  coords: { readonly lat: number; readonly lng: number } | null,
  bypassCache?: boolean
): string {
  const params = new URLSearchParams();
  const put = (key: string, val: string | number | boolean | null | undefined) => {
    if (val === undefined || val === null || val === "") {
      return;
    }
    params.set(key, typeof val === "boolean" ? (val ? "1" : "0") : String(val));
  };

  put("search", filters.search);
  put("city", filters.city);
  put("sport_type", filters.sportType);
  put("court_size", filters.courtSize);
  put("surface_type", filters.surfaceType);
  put("is_indoor", filters.isIndoor);
  put("max_price", filters.maxPrice);
  put("date", filters.date);
  put("time", filters.time);
  put("time_from", filters.timeFrom);
  put("time_to", filters.timeTo);
  put("sort", filters.sort);
  put("page", filters.page ?? 1);
  put("per_page", filters.perPage ?? 15);

  if (coords) {
    params.set("latitude", String(coords.lat));
    params.set("longitude", String(coords.lng));
  }
  if (bypassCache) {
    params.set("refresh", "1");
  }
  return params.toString();
}

export async function fetchExploreVenuesClient(input: {
  readonly filters: ExplorePitchesQueryInput;
  readonly coords: { readonly lat: number; readonly lng: number } | null;
  readonly bypassCache?: boolean;
  readonly signal?: AbortSignal;
}): Promise<{ readonly status: number; readonly ok: boolean; readonly payload: ClientExploreResponse }> {
  const qs = toExploreQueryString(input.filters, input.coords, input.bypassCache);
  const res = await fetch(`/api/discovery/explore?${qs}`, {
    cache: "no-store",
    signal: input.signal,
  });
  const payload = (await res.json()) as ClientExploreResponse;
  return { status: res.status, ok: res.ok, payload };
}

export async function fetchPlayingDateAvailabilityClient(input: {
  readonly pitchId: number;
  readonly playingDate: string;
  readonly signal?: AbortSignal;
  readonly simulateRefreshChange?: boolean;
  readonly simulatePriorDayFail?: boolean;
  readonly simulateCurrentDayFail?: boolean;
  readonly isReviewFixture?: boolean;
}): Promise<{ readonly status: number; readonly ok: boolean; readonly payload: ClientAvailabilityResponse }> {
  const params = new URLSearchParams({ playing_date: input.playingDate });
  if (input.isReviewFixture && input.simulateRefreshChange) {
    params.set("review_refresh_change", "1");
  }
  if (input.isReviewFixture && input.simulatePriorDayFail) {
    params.set("review_fail_prior_day", "1");
  }
  if (input.isReviewFixture && input.simulateCurrentDayFail) {
    params.set("review_fail_current_day", "1");
  }
  const res = await fetch(
    `/api/discovery/pitches/${input.pitchId}/available-slots?${params.toString()}`,
    { cache: "no-store", signal: input.signal }
  );
  const payload = (await res.json()) as ClientAvailabilityResponse;
  return { status: res.status, ok: res.ok, payload };
}

