import type {
  ExplorePitchesQueryInput,
  ExplorePitchesResult,
  PlayerAvailableSlotsResult,
  PlayerPitchDetail,
} from "@/features/discovery/adapters/types";
import type { Result } from "@/lib/results";

/**
 * Production build replacement stub.
 * Guarantees zero fictional M06 discovery fixtures enter normal production artifacts.
 */
export function isDiscoveryFixtureBundleEnabled(): boolean {
  return false;
}

export function loadReviewExploreFixtures(
  _input: ExplorePitchesQueryInput
): Result<ExplorePitchesResult> | null {
  void _input;
  return null;
}

export function loadReviewPitchDetailFixture(
  _pitchId: number
): Result<PlayerPitchDetail> | null {
  void _pitchId;
  return null;
}

export function loadReviewAvailableSlotsFixture(
  _pitchId: number,
  _dateIso: string,
  _simulateRefreshChange?: boolean
): Result<PlayerAvailableSlotsResult> | null {
  void _pitchId;
  void _dateIso;
  void _simulateRefreshChange;
  return null;
}
