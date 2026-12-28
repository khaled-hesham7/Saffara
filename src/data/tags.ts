import { assertServerOnly } from "@/server/assert-server";
import { S03_CITIES, S03_SPORTS } from "@/features/discovery/s03-catalog";

/**
 * Centralized cache tag registry & factories (D33).
 * Server-only: NEVER import this module into client components or public action exports.
 */

export const PUBLIC_CATALOG_SCHEMA_VERSION = "v2";
export const PUBLIC_CATALOG_REVALIDATE_SECONDS = 30;
export const PUBLIC_CATALOG_DEFAULT_PER_PAGE = 15;

export const CATALOG_PUBLIC_TAG = `catalog:public:${PUBLIC_CATALOG_SCHEMA_VERSION}`;
export const CATALOG_DEFAULT_TAG = `catalog:default:${PUBLIC_CATALOG_SCHEMA_VERSION}`;

const VALID_SPORT_SLUGS = new Set(S03_SPORTS.map((s) => s.slug));
const VALID_CITY_SLUGS = new Set(S03_CITIES.map((c) => c.slug));

function assertPositiveInt(id: number, label: string): number {
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error(`Invalid ${label} ID for cache tag.`);
  }
  return id;
}

/**
 * Scoped sport + city browse tag using verified ASCII catalog slugs only.
 * Example: catalog:football:cairo:v1
 */
export function catalogSportCityTag(
  sportSlug: string,
  citySlug: string
): string | null {
  assertServerOnly("src/data/tags.ts");
  const s = sportSlug.trim().toLowerCase();
  const c = citySlug.trim().toLowerCase();
  if (!VALID_SPORT_SLUGS.has(s) || !VALID_CITY_SLUGS.has(c)) {
    return null;
  }
  return `catalog:${s}:${c}:${PUBLIC_CATALOG_SCHEMA_VERSION}`;
}

/** Entity tag for a specific venue (positive integer ID only). */
export function venueTag(venueId: number): string {
  assertServerOnly("src/data/tags.ts");
  return `venue:${assertPositiveInt(venueId, "venue")}`;
}

/** Entity tag for a specific pitch (positive integer ID only). */
export function pitchTag(pitchId: number): string {
  assertServerOnly("src/data/tags.ts");
  return `pitch:${assertPositiveInt(pitchId, "pitch")}`;
}

/**
 * Builds the complete symmetric tag set attached to an eligible public browse entry.
 * Scoped invalidations always match both Arabic and English locales because
 * public card projections are locale-independent raw domain values.
 */
export function buildPublicBrowseTags(input: {
  readonly sportSlug?: string | null;
  readonly citySlug?: string | null;
  readonly venueIds: readonly number[];
  readonly pitchIds: readonly number[];
}): string[] {
  assertServerOnly("src/data/tags.ts");
  const tags = new Set<string>([CATALOG_PUBLIC_TAG]);

  if (input.sportSlug && input.citySlug) {
    const scoped = catalogSportCityTag(input.sportSlug, input.citySlug);
    if (scoped) {
      tags.add(scoped);
    }
  } else {
    tags.add(CATALOG_DEFAULT_TAG);
  }

  for (const vid of input.venueIds) {
    if (Number.isSafeInteger(vid) && vid > 0) {
      tags.add(venueTag(vid));
    }
  }
  for (const pid of input.pitchIds) {
    if (Number.isSafeInteger(pid) && pid > 0) {
      tags.add(pitchTag(pid));
    }
  }

  return Array.from(tags).sort();
}

