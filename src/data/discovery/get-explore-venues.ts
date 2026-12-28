import { createHash } from "node:crypto";
import { cache } from "react";
import { unstable_cache } from "next/cache";
import {
  explorePitches,
  getServerTodayIsoDate,
  validateExploreQuery,
  type ExplorePitchesQueryInput,
  type ExplorePitchesResult,
  type ExploreVenueGroup,
} from "@/features/discovery/adapters";
import {
  isDiscoveryFixtureBundleEnabled,
  loadReviewExploreFixtures,
} from "@/features/discovery/review/DiscoveryFixtureProvider.enabled";
import { resolveS03Combination } from "@/features/discovery/s03-catalog";
import type { DiscoveryReadOutcome } from "@/features/discovery/server/discovery-service";
import { createApiError, type ApiError } from "@/lib/results";
import { isReviewSurfaceEnabled } from "@/lib/review-gate";
import { assertServerOnly } from "@/server/assert-server";
import { resolveServerApiConfig, type ServerApiConfig } from "@/server/env";
import {
  PUBLIC_CATALOG_DEFAULT_PER_PAGE,
  PUBLIC_CATALOG_REVALIDATE_SECONDS,
  PUBLIC_CATALOG_SCHEMA_VERSION,
  buildPublicBrowseTags,
} from "@/data/tags";

export interface GetExploreVenuesOptions {
  readonly signal?: AbortSignal;
  /** Bypass cross-request cache (used by explicit Retry/refresh, S03 SEO eligibility, etc.). */
  readonly bypassCache?: boolean;
}

/**
 * Cached envelope stored inside Next.js incremental cache for eligible A42 scopes.
 * Returning `{ kind: "empty_cleared" }` on a valid HTTP 200 empty response avoids
 * throwing inside background revalidation (which Next.js catches and retains the
 * stale removed venue indefinitely). When subsequent callers see `empty_cleared`,
 * they immediately perform a fresh uncached read so empty business data is never
 * served from cache and new inventory is discovered on the very next request.
 */
type CachedBrowseEnvelope =
  | { readonly kind: "nonempty"; readonly data: ExplorePitchesResult }
  | { readonly kind: "empty_cleared" };

/** Internal controlled error thrown ONLY for upstream failures so errors never cache. */
class UncacheableExploreError extends Error {
  readonly apiError: ApiError | null;

  constructor(message: string, opts: { apiError?: ApiError | null }) {
    super(message);
    this.name = "UncacheableExploreError";
    this.apiError = opts.apiError ?? null;
  }
}

function canUseReviewFixtures(): boolean {
  return isDiscoveryFixtureBundleEnabled() && isReviewSurfaceEnabled();
}

function unconfiguredError(): ApiError {
  return createApiError({
    code: "config_error",
    message: "Live discovery API is not configured in this environment.",
    operationId: "A42",
  });
}

function nonSecretOriginNamespace(apiOrigin: string): string {
  return createHash("sha256").update(apiOrigin).digest("hex").slice(0, 12);
}

function hasValue(val: unknown): boolean {
  if (val === undefined || val === null) return false;
  if (typeof val === "string") return val.trim().length > 0;
  return true;
}

/**
 * Determines whether an A42 request qualifies for the single cross-request
 * public browse cache (D33):
 * - Default anonymous first page (no filters, no search, no coords, no sort, page=1, perPage=15)
 * - OR validated curated S03 sport+city first page (no other filters/search/coords/sort, page=1, perPage=15)
 */
export function classifyPublicBrowseCacheScope(
  input: ExplorePitchesQueryInput
):
  | { readonly eligible: false }
  | {
      readonly eligible: true;
      readonly scopeKey: string;
      readonly sportSlug: string | null;
      readonly citySlug: string | null;
      readonly normalizedInput: ExplorePitchesQueryInput;
    } {
  if (
    hasValue(input.search) ||
    hasValue(input.countryCode) ||
    hasValue(input.currency) ||
    hasValue(input.courtSize) ||
    hasValue(input.surfaceType) ||
    typeof input.isIndoor === "boolean" ||
    hasValue(input.maxPrice) ||
    hasValue(input.date) ||
    hasValue(input.time) ||
    hasValue(input.timeFrom) ||
    hasValue(input.timeTo) ||
    hasValue(input.sort) ||
    hasValue(input.latitude) ||
    hasValue(input.longitude) ||
    hasValue(input.maxDistance)
  ) {
    return { eligible: false };
  }

  const pageNum =
    input.page === undefined || input.page === null || String(input.page).trim() === ""
      ? 1
      : Number(input.page);
  const perPageNum =
    input.perPage === undefined || input.perPage === null || String(input.perPage).trim() === ""
      ? PUBLIC_CATALOG_DEFAULT_PER_PAGE
      : Number(input.perPage);

  if (pageNum !== 1 || perPageNum !== PUBLIC_CATALOG_DEFAULT_PER_PAGE) {
    return { eligible: false };
  }

  const rawSport = typeof input.sportType === "string" ? input.sportType.trim() : "";
  const rawCity = typeof input.city === "string" ? input.city.trim() : "";

  if (!rawSport && !rawCity) {
    return {
      eligible: true,
      scopeKey: "default",
      sportSlug: null,
      citySlug: null,
      normalizedInput: { page: 1, perPage: PUBLIC_CATALOG_DEFAULT_PER_PAGE },
    };
  }

  if (rawSport && rawCity) {
    const combo = resolveS03Combination(rawSport, rawCity);
    if (!combo) {
      return { eligible: false };
    }
    return {
      eligible: true,
      scopeKey: `${combo.sport.slug}:${combo.city.slug}`,
      sportSlug: combo.sport.slug,
      citySlug: combo.city.slug,
      normalizedInput: {
        sportType: combo.sport.apiValue,
        city: combo.city.apiValue,
        page: 1,
        perPage: PUBLIC_CATALOG_DEFAULT_PER_PAGE,
      },
    };
  }

  return { eligible: false };
}

/**
 * Allowlist projection for cached public browse cards.
 * Excludes contact phone numbers, raw queries, coordinates, distance, and sensitive metadata.
 * Preserves exact 0 vs null vs undefined prices.
 */
export function projectPublicBrowseResult(
  result: ExplorePitchesResult
): ExplorePitchesResult {
  const venues: ExploreVenueGroup[] = result.venues.map((v) => ({
    id: v.id,
    name: v.name,
    slug: v.slug,
    city: v.city,
    countryCode: v.countryCode ?? null,
    currency: v.currency ?? null,
    timezone: v.timezone ?? null,
    address: v.address,
    phone: null, // Explicitly excluded from shared public browse cache!
    logoUrl: v.logoUrl,
    distanceKm: null, // Location-specific data excluded from shared cache!
    sportsAvailable: [...v.sportsAvailable],
    startingPrice: v.startingPrice,
    pitchesCount: v.pitchesCount,
    pitches: v.pitches.map((p) => ({
      id: p.id,
      name: p.name,
      sportType: p.sportType,
      courtSize: p.courtSize,
      surfaceType: p.surfaceType,
      isIndoor: p.isIndoor,
      slotDurationMinutes: p.slotDurationMinutes ?? null,
      currency: p.currency ?? null,
      onlineDayPrice: p.onlineDayPrice,
      onlineNightPrice: p.onlineNightPrice,
      startingPrice: p.startingPrice,
      primaryImageUrl: p.primaryImageUrl,
    })),
  }));

  return {
    venues,
    pagination: { ...result.pagination },
    appliedFilters: {
      hasCoordinates: false,
      sportType: result.appliedFilters.sportType,
      city: result.appliedFilters.city,
      date: null,
      time: null,
      timeFrom: null,
      timeTo: null,
      sort: null,
    },
  };
}

async function fetchLiveExploreCached(
  config: ServerApiConfig,
  scope: {
    readonly scopeKey: string;
    readonly sportSlug: string | null;
    readonly citySlug: string | null;
    readonly normalizedInput: ExplorePitchesQueryInput;
  },
  signal?: AbortSignal
): Promise<DiscoveryReadOutcome<ExplorePitchesResult>> {
  const namespace = nonSecretOriginNamespace(config.apiOrigin);

  // Derive deterministic tags for this exact scope (static scope tags supported by unstable_cache).
  const baseTags = buildPublicBrowseTags({
    sportSlug: scope.sportSlug,
    citySlug: scope.citySlug,
    venueIds: [],
    pitchIds: [],
  });

  // Strictly per-invocation local tracker (never module-global or shared across requests).
  // Allows a cold empty miss to return its fetched empty payload without a second upstream call.
  let liveEmptyInThisInvocation: ExplorePitchesResult | null = null;

  const cachedLoader = unstable_cache(
    async (): Promise<CachedBrowseEnvelope> => {
      // Never pass caller AbortSignal, cookies, or headers into shared cache!
      const res = await explorePitches(scope.normalizedInput, { config });
      if (!res.ok) {
        // Throw ONLY for real upstream failures so errors never cache and never look like empty lists.
        throw new UncacheableExploreError("Upstream explore error", {
          apiError: res.error,
        });
      }
      if (res.data.venues.length === 0) {
        // Return a cleared tombstone instead of throwing so background revalidation
        // overwrites removed venues cleanly without logging framework errors.
        liveEmptyInThisInvocation = res.data;
        return { kind: "empty_cleared" };
      }
      return {
        kind: "nonempty",
        data: projectPublicBrowseResult(res.data),
      };
    },
    [
      "a42-public-browse-v3",
      PUBLIC_CATALOG_SCHEMA_VERSION,
      namespace,
      scope.scopeKey,
      "page:1",
      `per_page:${PUBLIC_CATALOG_DEFAULT_PER_PAGE}`,
    ],
    {
      revalidate: PUBLIC_CATALOG_REVALIDATE_SECONDS,
      tags: baseTags,
    }
  );

  try {
    const envelope = await cachedLoader();
    if (envelope.kind === "empty_cleared") {
      if (liveEmptyInThisInvocation !== null) {
        return { ok: true, data: liveEmptyInThisInvocation, source: "live" };
      }
      // Tombstone hit from a prior empty refresh — bypass immediately to live upstream
      // so empty business results are never served from cache and new inventory shows up at once.
      const fresh = await explorePitches(scope.normalizedInput, {
        config,
        signal,
      });
      return fresh.ok
        ? { ok: true, data: fresh.data, source: "live" }
        : { ok: false, error: fresh.error, source: "live" };
    }
    return { ok: true, data: envelope.data, source: "live" };
  } catch (err) {
    if (err instanceof UncacheableExploreError) {
      return {
        ok: false,
        source: "live",
        error:
          err.apiError ??
          createApiError({
            code: "upstream_error",
            message: "Could not load public catalog.",
            operationId: "A42",
          }),
      };
    }
    return {
      ok: false,
      source: "live",
      error: createApiError({
        code: "upstream_error",
        message: "Could not load public catalog.",
        operationId: "A42",
      }),
    };
  }
}

/**
 * Single authoritative A42 reader (D33).
 * Uses uncached pipeline by default; wraps ONLY eligible anonymous live
 * default/curated first-page browse projections with localized unstable_cache (30s).
 */
export async function getExploreVenues(
  input: ExplorePitchesQueryInput = {},
  options?: GetExploreVenuesOptions
): Promise<DiscoveryReadOutcome<ExplorePitchesResult>> {
  assertServerOnly("src/data/discovery/get-explore-venues.ts");

  const configRes = resolveServerApiConfig();
  if (configRes.ok) {
    const todayIso = getServerTodayIsoDate();
    const validation = validateExploreQuery(input, todayIso);
    if (!validation.ok) {
      return { ok: false, error: validation.error, source: "live" };
    }

    const scope = classifyPublicBrowseCacheScope(input);
    const allowSharedCache = scope.eligible && !options?.bypassCache;

    if (allowSharedCache) {
      if (options?.signal?.aborted) {
        return {
          ok: false,
          source: "live",
          error: createApiError({
            code: "cancelled",
            message: "Request was cancelled.",
            operationId: "A42",
          }),
        };
      }
      // Keep caller AbortSignal strictly outside unstable_cache so one caller
      // cannot cancel another caller's shared cache fill (signal is only used if
      // hitting a cleared tombstone and issuing a direct live upstream read).
      return fetchLiveExploreCached(configRes.data, scope, options?.signal);
    }

    const res = await explorePitches(input, {
      config: configRes.data,
      signal: options?.signal,
    });
    return res.ok
      ? { ok: true, data: res.data, source: "live" }
      : { ok: false, error: res.error, source: "live" };
  }

  // Review fixtures ALWAYS bypass shared caching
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

  return { ok: false, error: unconfiguredError(), source: "unconfigured" };
}

/**
 * Request-scoped deduplicated S03 reader (shared across generateMetadata + page).
 * Uses normalized primitive arguments and bypasses cross-request cache so SEO
 * indexability decisions always verify fresh inventory on request.
 */
export const getCuratedScopeExploreVenues = cache(
  async (
    sportApiValue: string,
    cityApiValue: string,
    page: number,
    perPage: number = PUBLIC_CATALOG_DEFAULT_PER_PAGE
  ): Promise<DiscoveryReadOutcome<ExplorePitchesResult>> => {
    return getExploreVenues(
      {
        sportType: sportApiValue,
        city: cityApiValue,
        page,
        perPage,
      },
      { bypassCache: true }
    );
  }
);
