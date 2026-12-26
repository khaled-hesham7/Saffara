import type {
  ExplorePitchesQueryInput,
  ExplorePitchesResult,
  PlayerAvailableSlotsResult,
  PlayerPitchDetail,
} from "@/features/discovery/adapters/types";
import type { Result } from "@/lib/results";
import {
  getReviewAvailableSlots,
  getReviewExploreResult,
  getReviewPitchDetail,
} from "./review-fixtures";

export function isDiscoveryFixtureBundleEnabled(): boolean {
  return true;
}

export function loadReviewExploreFixtures(
  input: ExplorePitchesQueryInput
): Result<ExplorePitchesResult> | null {
  return getReviewExploreResult(input);
}

export function loadReviewPitchDetailFixture(
  pitchId: number
): Result<PlayerPitchDetail> | null {
  return getReviewPitchDetail(pitchId);
}

export function loadReviewAvailableSlotsFixture(
  pitchId: number,
  dateIso: string,
  simulateRefreshChange?: boolean
): Result<PlayerAvailableSlotsResult> | null {
  return getReviewAvailableSlots(pitchId, dateIso, simulateRefreshChange);
}
