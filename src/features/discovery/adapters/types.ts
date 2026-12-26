import type { OvernightDateUnresolvedReason } from "@/lib/format";

/**
 * Raw wire types aligned with Laravel snapshot c4b9b20.
 * Kept strictly separated from presentation/domain models below.
 */

export type ExploreSortOption =
  | "distance"
  | "-distance"
  | "name"
  | "-name"
  | "city"
  | "-city"
  | "created_at"
  | "-created_at";

export interface ExplorePitchesQueryInput {
  readonly latitude?: number | string | null;
  readonly longitude?: number | string | null;
  readonly maxDistance?: number | string | null;
  readonly date?: string | null;
  readonly time?: string | null;
  readonly timeFrom?: string | null;
  readonly timeTo?: string | null;
  readonly sportType?: string | null;
  readonly courtSize?: string | null;
  readonly surfaceType?: string | null;
  readonly isIndoor?: boolean | null;
  readonly city?: string | null;
  readonly maxPrice?: number | string | null;
  readonly search?: string | null;
  readonly sort?: ExploreSortOption | string | null;
  readonly perPage?: number | string | null;
  readonly page?: number | string | null;
}

export interface PitchDetailQueryInput {
  readonly latitude?: number | string | null;
  readonly longitude?: number | string | null;
}

export interface AvailableSlotsQueryInput {
  /** Business operating date (YYYY-MM-DD). Omit to let backend default to server today. */
  readonly date?: string | null;
  /** Optional verified venue hours from A43 to compute derived D29 display date without mutating raw date. */
  readonly openingTime?: string | null;
  readonly closingTime?: string | null;
}

/* ---------------- Clean Domain / Screen Models ---------------- */

export interface ExplorePagination {
  readonly currentPage: number;
  readonly perPage: number;
  readonly total: number;
  readonly lastPage: number;
}

export interface ExploreAppliedFilters {
  readonly hasCoordinates: boolean;
  readonly sportType: string | readonly string[] | null;
  readonly city: string | null;
  readonly date: string | null;
  readonly time: string | null;
  readonly timeFrom: string | null;
  readonly timeTo: string | null;
  readonly sort: string | null;
}

export interface ExplorePitchCard {
  readonly id: number;
  readonly name: string;
  readonly sportType: string | null;
  readonly courtSize: string | null;
  readonly surfaceType: string | null;
  readonly isIndoor: boolean;
  /** Online day rate; preserves 0 vs null vs missing (undefined). */
  readonly onlineDayPrice: number | null | undefined;
  /** Online night rate; preserves 0 vs null vs missing (undefined). */
  readonly onlineNightPrice: number | null | undefined;
  /** Indicative lowest base rate (not guaranteed slot/manual rate). */
  readonly startingPrice: number | null | undefined;
  readonly primaryImageUrl: string | null;
}

export interface ExploreVenueGroup {
  readonly id: number;
  readonly name: string;
  readonly slug: string | null;
  readonly city: string | null;
  readonly address: string | null;
  /** Preserved verbatim (including leading zeros) or null/undefined if absent. */
  readonly phone: string | null | undefined;
  readonly logoUrl: string | null;
  readonly distanceKm: number | null | undefined;
  readonly sportsAvailable: readonly string[];
  readonly startingPrice: number | null | undefined;
  readonly pitchesCount: number;
  readonly pitches: readonly ExplorePitchCard[];
}

export interface ExplorePitchesResult {
  readonly venues: readonly ExploreVenueGroup[];
  readonly pagination: ExplorePagination;
  readonly appliedFilters: ExploreAppliedFilters;
}

export interface PitchMediaImage {
  readonly id: number;
  readonly url: string;
}

export interface PitchMediaVideo {
  readonly id: number;
  readonly url: string;
  readonly mimeType: string | null;
}

export interface PlayerVenueInfo {
  readonly id: number | null;
  readonly name: string | null;
  readonly city: string | null;
  readonly address: string | null;
  readonly phone: string | null | undefined;
  readonly description: string | null;
  readonly logoUrl: string | null;
  readonly latitude: number | null | undefined;
  readonly longitude: number | null | undefined;
}

export interface PlayerPitchDetail {
  readonly id: number;
  readonly name: string;
  readonly description: string | null;
  readonly sportType: string | null;
  readonly courtSize: string | null;
  readonly surfaceType: string | null;
  readonly isIndoor: boolean;
  readonly onlineDayPrice: number | null | undefined;
  readonly onlineNightPrice: number | null | undefined;
  readonly nightStartAt: string | null;
  readonly openingTime: string | null;
  readonly closingTime: string | null;
  readonly slotDurationMinutes: number | null;
  /** Verified IANA timezone when supplied (never assumed; omitted by Laravel c4b9b20). */
  readonly venueTimeZone?: string | null;
  readonly amenities: readonly string[];
  readonly images: readonly PitchMediaImage[];
  readonly videos: readonly PitchMediaVideo[];
  readonly distanceKm: number | null | undefined;
  readonly venue: PlayerVenueInfo;
}

export interface PlayerAvailableSlot {
  readonly id: number;
  /** Raw backend operating date (YYYY-MM-DD) — preserved untouched per D29. */
  readonly operatingDate: string | null;
  /** Derived calendar start date only when verified venue opening/closing hours were supplied. */
  readonly actualDate: string | null;
  readonly isOvernightRollover: boolean;
  readonly unresolvedDateReason: OvernightDateUnresolvedReason | null;
  readonly startTime: string;
  readonly endTime: string;
  readonly timeLabel: string | null;
  /** Online rate; preserves 0 vs null vs missing (undefined). Note: manual phone price may differ (D05). */
  readonly onlinePrice: number | null | undefined;
}

export interface PlayerAvailableSlotsResult {
  readonly pitch: {
    readonly id: number;
    readonly name: string;
  };
  /** Requested or server-defaulted operating date (YYYY-MM-DD). */
  readonly date: string;
  readonly availableCount: number;
  readonly slots: readonly PlayerAvailableSlot[];
  /** Flags that A44 omits slot status/channel markers (includes available & blocked_manual). */
  readonly channelStatusProvided: false;
}
