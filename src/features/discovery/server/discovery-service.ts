import type { ApiError } from "@/lib/results";
import {
  getExploreVenues,
  type GetExploreVenuesOptions,
} from "@/data/discovery/get-explore-venues";
import { getPitchDetail } from "@/data/discovery/get-pitch-detail";
import { getOperatingDaySlots } from "@/data/discovery/get-operating-day-slots";
import { getPlayingDateAvailability } from "@/data/discovery/get-playing-date-availability";

/**
 * Shared discovery read outcome types (D33).
 * Runtime orchestration lives in `src/data/discovery/*` — these thin aliases
 * preserve backwards compatibility for existing callers/tests without duplicating logic.
 */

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

export {
  getExploreVenues as readExploreVenues,
  getPitchDetail as readPitchDetail,
  getOperatingDaySlots as readPitchAvailableSlots,
  getPlayingDateAvailability as readPitchPlayingDateAvailability,
  type GetExploreVenuesOptions,
};
