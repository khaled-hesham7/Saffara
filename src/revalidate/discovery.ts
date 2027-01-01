import { revalidatePath, revalidateTag, updateTag } from "next/cache";
import { assertServerOnly } from "@/server/assert-server";
import {
  CATALOG_DEFAULT_TAG,
  CATALOG_PUBLIC_TAG,
  catalogSportCityTag,
  pitchTag,
  venueTag,
} from "@/data/tags";

/**
 * Server-only domain invalidation helpers (D33).
 *
 * - Use `mode: "action"` (calls `updateTag`) inside future Server Actions when
 *   the next read must immediately reflect the confirmed write.
 * - Use `mode: "background"` (calls `revalidateTag(tag, "max")`) for public
 *   data that can serve stale content while revalidating.
 *
 * IMPORTANT: Never expose these helpers as client actions, public endpoints,
 * or accept raw tag names / URLs from clients.
 * Pending A03 venue applications MUST NEVER call any function here.
 */

export type RevalidationMode = "action" | "background";

export interface CatalogScopeRef {
  readonly sportSlug: string;
  readonly citySlug: string;
}

export interface VenueChangeInvalidationInput {
  readonly venueId?: number | null;
  readonly pitchIds?: readonly number[];
  readonly oldScopes?: readonly CatalogScopeRef[];
  readonly newScopes?: readonly CatalogScopeRef[];
  readonly mode?: RevalidationMode;
  /** Set true only when old/new membership cannot be determined accurately. */
  readonly membershipUnknown?: boolean;
}

function applyTagInvalidation(tag: string, mode: RevalidationMode): void {
  if (mode === "action") {
    updateTag(tag);
  } else {
    revalidateTag(tag, "max");
  }
}

/**
 * Invalidates the entire public browse catalog (used only when exact
 * sport/city membership cannot be determined).
 */
export function revalidatePublicCatalogAll(
  mode: RevalidationMode = "background"
): string[] {
  assertServerOnly("src/revalidate/discovery.ts");
  applyTagInvalidation(CATALOG_PUBLIC_TAG, mode);
  return [CATALOG_PUBLIC_TAG];
}

/** Invalidates the default first-page Explore browse scope in both locales. */
export function revalidateCatalogDefault(
  mode: RevalidationMode = "background"
): string[] {
  assertServerOnly("src/revalidate/discovery.ts");
  applyTagInvalidation(CATALOG_DEFAULT_TAG, mode);
  return [CATALOG_DEFAULT_TAG];
}

/** Invalidates a single curated sport+city scope in both locales. */
export function revalidateCatalogSportCity(
  sportSlug: string,
  citySlug: string,
  mode: RevalidationMode = "background"
): string[] {
  assertServerOnly("src/revalidate/discovery.ts");
  const tag = catalogSportCityTag(sportSlug, citySlug);
  if (!tag) {
    return [];
  }
  applyTagInvalidation(tag, mode);
  return [tag];
}

/**
 * Symmetric domain invalidation after a confirmed venue activation,
 * deactivation, or pitch edit (for future M10/M16 actions).
 * Covers the default browse list, all old & new sport/city scopes, and entity tags.
 */
export function revalidateVenueChange(
  input: VenueChangeInvalidationInput
): string[] {
  assertServerOnly("src/revalidate/discovery.ts");
  const mode: RevalidationMode = input.mode ?? "background";
  const tagsToInvalidate = new Set<string>([CATALOG_DEFAULT_TAG]);

  if (input.membershipUnknown) {
    tagsToInvalidate.add(CATALOG_PUBLIC_TAG);
  }

  for (const scope of [...(input.oldScopes ?? []), ...(input.newScopes ?? [])]) {
    const scoped = catalogSportCityTag(scope.sportSlug, scope.citySlug);
    if (scoped) {
      tagsToInvalidate.add(scoped);
    }
  }

  if (
    typeof input.venueId === "number" &&
    Number.isSafeInteger(input.venueId) &&
    input.venueId > 0
  ) {
    tagsToInvalidate.add(venueTag(input.venueId));
  }

  for (const pid of input.pitchIds ?? []) {
    if (Number.isSafeInteger(pid) && pid > 0) {
      tagsToInvalidate.add(pitchTag(pid));
    }
  }

  const ordered = Array.from(tagsToInvalidate).sort();
  for (const tag of ordered) {
    applyTagInvalidation(tag, mode);
  }
  return ordered;
}

/**
 * Immediately invalidates a pitch's entity tag after a confirmed checkout hold
 * so subsequent reads reflect updated availability (D33).
 */
export function revalidatePitchAfterCheckout(pitchId: number): string[] {
  assertServerOnly("src/revalidate/discovery.ts");
  if (!Number.isSafeInteger(pitchId) || pitchId <= 0) {
    return [];
  }
  const tag = pitchTag(pitchId);
  applyTagInvalidation(tag, "action");
  return [tag];
}

/**
 * Reserved for invalidating a specific rendered localized path only
 * (never flushes the root layout).
 */
export function revalidateSpecificPublicPath(specificPath: string): void {
  assertServerOnly("src/revalidate/discovery.ts");
  if (!specificPath.startsWith("/") || specificPath === "/") {
    throw new Error("revalidateSpecificPublicPath requires a specific non-root path.");
  }
  revalidatePath(specificPath);
}

