import { getCurrencyFractionDigits } from "@/lib/format";
import { formatMinorUnitsExact, parseExactDecimalInput } from "@/lib/money";
import { isSlotSelectable, type PlayingDateAvailabilityPayload, type ResolvedPlayingSlot } from "./playing-date";
import { addDaysIso, isValidIsoCalendarDate } from "./utils";

const CLOCK_SEC_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;
const SECONDS_PER_DAY = 86_400;

export type RangeToggleRejectReason =
  | "unavailable"
  | "pitch_mismatch"
  | "gap"
  | "overlap"
  | "middle_split";

export type RangeToggleOutcome =
  | {
      readonly action:
        | "selected"
        | "extended_end"
        | "extended_start"
        | "trimmed_start"
        | "trimmed_end"
        | "cleared";
      readonly range: readonly ResolvedPlayingSlot[];
      readonly reason?: undefined;
    }
  | {
      readonly action: "rejected";
      readonly range: readonly ResolvedPlayingSlot[];
      readonly reason: RangeToggleRejectReason;
    };

export type RangeTotalPriceState =
  | "exact"
  | "missing_price"
  | "mixed_currency"
  | "invalid_price";

export interface SlotRangeSummary {
  readonly count: number;
  readonly startActualDate: string;
  readonly startTime: string;
  readonly endActualDate: string;
  readonly endTime: string;
  readonly crossesCalendarDates: boolean;
  readonly distinctActualDates: readonly string[];
  readonly distinctOperatingDates: readonly string[];
  readonly totalDurationMinutes: number;
  readonly totalPriceState: RangeTotalPriceState;
  readonly totalMinorUnits: number | null;
  readonly totalOnlinePrice: number | null;
  readonly totalExactString: string | null;
  readonly currency: string | null;
  /** Non-null when the selected range ends precisely at 00:00 on the next calendar date. */
  readonly midnightContinuationDate: string | null;
}

export interface SlotRangeSnapshotItem {
  readonly id: number;
  readonly operatingDate: string;
  readonly actualDate: string;
  readonly endActualDate: string;
  readonly endsOnNextCalendarDay: boolean;
  readonly isOvernightRollover: boolean;
  readonly startTime: string;
  readonly endTime: string;
  readonly onlinePrice: number | null | undefined;
  readonly currency: string | null;
  /** Last price explicitly selected or confirmed by the player (preserved across refreshes/edits until accepted). */
  readonly lastAcceptedPrice: number | null | undefined;
  /** Last currency explicitly selected or confirmed by the player. */
  readonly lastAcceptedCurrency: string | null;
  readonly slot: ResolvedPlayingSlot;
}

export interface RevalidatedSlotIssue {
  readonly kind: "unverified" | "gone" | "details_changed" | "price_changed";
  readonly snapshot: SlotRangeSnapshotItem;
  readonly freshSlot: ResolvedPlayingSlot | null;
  readonly oldPrice: number | null | undefined;
  readonly newPrice: number | null | undefined;
  readonly oldCurrency: string | null;
  readonly newCurrency: string | null;
}

export interface RangeRevalidationResult {
  readonly status: "verified" | "unverified" | "needs_review";
  readonly nextSnapshot: readonly SlotRangeSnapshotItem[];
  readonly issues: readonly RevalidatedSlotIssue[];
}

function parseClockSeconds(clock: string | null | undefined): number | null {
  if (!clock) return null;
  const match = clock.trim().match(CLOCK_SEC_RE);
  if (!match) return null;
  return (
    Number(match[1]) * 3600 +
    Number(match[2]) * 60 +
    (match[3] ? Number(match[3]) : 0)
  );
}

function isoDateToDayNumber(isoDate: string | null | undefined): number | null {
  if (!isoDate || !isValidIsoCalendarDate(isoDate)) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

export interface SlotInstantBounds {
  readonly startActualDate: string;
  readonly startClockSeconds: number;
  readonly startEpochSeconds: number;
  readonly endActualDate: string;
  readonly endClockSeconds: number;
  readonly endEpochSeconds: number;
  readonly durationMinutes: number;
}

/**
 * Computes exact venue-local calendar start/end bounds for a slot without
 * relying on JS Date timezone conversion or assuming 60-minute durations.
 */
export function getSlotInstantBounds(
  slot: Pick<
    ResolvedPlayingSlot,
    "actualDate" | "endActualDate" | "startTime" | "endTime"
  >
): SlotInstantBounds | null {
  if (!slot.actualDate) return null;
  const startDay = isoDateToDayNumber(slot.actualDate);
  const startSec = parseClockSeconds(slot.startTime);
  const endSec = parseClockSeconds(slot.endTime);
  if (startDay === null || startSec === null || endSec === null) {
    return null;
  }

  let endActualDate = slot.endActualDate;
  if (!endActualDate || !isValidIsoCalendarDate(endActualDate)) {
    endActualDate =
      endSec <= startSec ? addDaysIso(slot.actualDate, 1) : slot.actualDate;
  }

  const endDay = isoDateToDayNumber(endActualDate);
  if (endDay === null) return null;

  const startEpochSeconds = startDay * SECONDS_PER_DAY + startSec;
  const endEpochSeconds = endDay * SECONDS_PER_DAY + endSec;
  if (endEpochSeconds <= startEpochSeconds) {
    return null;
  }

  return {
    startActualDate: slot.actualDate,
    startClockSeconds: startSec,
    startEpochSeconds,
    endActualDate,
    endClockSeconds: endSec,
    endEpochSeconds,
    durationMinutes: (endEpochSeconds - startEpochSeconds) / 60,
  };
}

export function sortSlotsChronologically(
  slots: readonly ResolvedPlayingSlot[]
): ResolvedPlayingSlot[] {
  return [...slots].sort((a, b) => {
    const ba = getSlotInstantBounds(a);
    const bb = getSlotInstantBounds(b);
    if (ba && bb) {
      if (ba.startEpochSeconds !== bb.startEpochSeconds) {
        return ba.startEpochSeconds - bb.startEpochSeconds;
      }
      if (ba.endEpochSeconds !== bb.endEpochSeconds) {
        return ba.endEpochSeconds - bb.endEpochSeconds;
      }
    }
    return a.id - b.id;
  });
}

/**
 * Evaluates toggling a candidate slot inside a chronologically ordered consecutive range.
 * - Extends at either end strictly by matching actual start/end venue instants.
 * - Rejects gaps, overlaps, duplicates, unavailable slots, and middle splits without clearing.
 */
export function evaluateRangeToggle(
  currentRange: readonly ResolvedPlayingSlot[],
  candidate: ResolvedPlayingSlot,
  options?: {
    readonly expectedPitchId?: number;
    readonly candidatePitchId?: number;
  }
): RangeToggleOutcome {
  if (
    !isSlotSelectable(candidate) ||
    candidate.actualDate === null ||
    getSlotInstantBounds(candidate) === null
  ) {
    return { action: "rejected", range: currentRange, reason: "unavailable" };
  }

  if (
    options?.expectedPitchId !== undefined &&
    options?.candidatePitchId !== undefined &&
    options.expectedPitchId !== options.candidatePitchId
  ) {
    return { action: "rejected", range: currentRange, reason: "pitch_mismatch" };
  }

  const ordered = sortSlotsChronologically(currentRange);
  if (ordered.length === 0) {
    return { action: "selected", range: [candidate] };
  }

  const existingIdx = ordered.findIndex((s) => s.id === candidate.id);
  if (existingIdx !== -1) {
    if (ordered.length === 1) {
      return { action: "cleared", range: [] };
    }
    if (existingIdx === 0) {
      return { action: "trimmed_start", range: ordered.slice(1) };
    }
    if (existingIdx === ordered.length - 1) {
      return { action: "trimmed_end", range: ordered.slice(0, -1) };
    }
    // Middle slot in a range of 3+: refuse splitting into a gap
    return { action: "rejected", range: ordered, reason: "middle_split" };
  }

  const candidateBounds = getSlotInstantBounds(candidate)!;

  for (const existing of ordered) {
    const existingBounds = getSlotInstantBounds(existing);
    if (!existingBounds) continue;
    const overlaps =
      candidateBounds.startEpochSeconds < existingBounds.endEpochSeconds &&
      existingBounds.startEpochSeconds < candidateBounds.endEpochSeconds;
    if (overlaps) {
      return { action: "rejected", range: ordered, reason: "overlap" };
    }
  }

  const firstBounds = getSlotInstantBounds(ordered[0]);
  const lastBounds = getSlotInstantBounds(ordered[ordered.length - 1]);
  if (!firstBounds || !lastBounds) {
    return { action: "rejected", range: ordered, reason: "unavailable" };
  }

  if (lastBounds.endEpochSeconds === candidateBounds.startEpochSeconds) {
    return { action: "extended_end", range: [...ordered, candidate] };
  }

  if (candidateBounds.endEpochSeconds === firstBounds.startEpochSeconds) {
    return { action: "extended_start", range: [candidate, ...ordered] };
  }

  return { action: "rejected", range: ordered, reason: "gap" };
}

function normalizeCurrencyCode(
  value: string | null | undefined,
  fallbackCurrency: string
): string {
  const trimmed = (value ?? fallbackCurrency).trim().toUpperCase();
  return trimmed || "EGP";
}

function parsePriceToMinorUnits(amount: number, currency: string): number | null {
  if (!Number.isFinite(amount) || amount < 0) return null;
  const precision = getCurrencyFractionDigits(currency);
  // Convert safely without floating-point drift; guard against scientific notation strings.
  const raw = String(amount).includes("e") || String(amount).includes("E")
    ? amount.toFixed(precision)
    : String(amount);
  const parsed = parseExactDecimalInput(raw, { maxDecimals: precision, allowNegative: false });
  if (parsed.status !== "valid") {
    return null;
  }
  return parsed.minorUnits;
}

/**
 * Computes exact duration, dates, and minor-unit monetary total for a selected range.
 * Withholds total on any missing price or inconsistent currency across slots.
 */
export function summarizeSlotRange(
  range: readonly ResolvedPlayingSlot[],
  fallbackCurrency = "EGP"
): SlotRangeSummary | null {
  if (range.length === 0) {
    return null;
  }

  const ordered = sortSlotsChronologically(range);
  const firstBounds = getSlotInstantBounds(ordered[0]);
  const lastBounds = getSlotInstantBounds(ordered[ordered.length - 1]);
  if (!firstBounds || !lastBounds) {
    return null;
  }

  let totalDurationMinutes = 0;
  let totalMinorUnits = 0;
  let totalPriceState: RangeTotalPriceState = "exact";
  const currencies = new Set<string>();
  const actualDateSet = new Set<string>();
  const operatingDateSet = new Set<string>();

  for (const slot of ordered) {
    const b = getSlotInstantBounds(slot);
    if (!b) return null;
    totalDurationMinutes += b.durationMinutes;
    actualDateSet.add(b.startActualDate);
    if (b.endActualDate !== b.startActualDate) {
      actualDateSet.add(b.endActualDate);
    }
    if (slot.operatingDate) {
      operatingDateSet.add(slot.operatingDate);
    }

    const curr = normalizeCurrencyCode(slot.currency, fallbackCurrency);
    currencies.add(curr);

    if (totalPriceState === "exact") {
      if (slot.onlinePrice === null || slot.onlinePrice === undefined) {
        totalPriceState = "missing_price";
      } else {
        const minor = parsePriceToMinorUnits(slot.onlinePrice, curr);
        if (minor === null) {
          totalPriceState = "invalid_price";
        } else {
          totalMinorUnits += minor;
        }
      }
    }
  }

  if (currencies.size > 1) {
    totalPriceState = "mixed_currency";
  }

  const exactCurrency = currencies.size === 1 ? Array.from(currencies)[0] : null;
  const exactPrecision = exactCurrency ? getCurrencyFractionDigits(exactCurrency) : 2;
  const exactString =
    totalPriceState === "exact"
      ? formatMinorUnitsExact(totalMinorUnits, exactPrecision)
      : null;

  const lastSlot = ordered[ordered.length - 1];
  const midnightContinuationDate =
    lastBounds.endClockSeconds === 0 &&
    lastBounds.endActualDate > lastBounds.startActualDate &&
    isValidIsoCalendarDate(lastBounds.endActualDate)
      ? lastBounds.endActualDate
      : lastBounds.endClockSeconds === 0 && lastSlot.endsOnNextCalendarDay
      ? lastBounds.endActualDate
      : null;

  return {
    count: ordered.length,
    startActualDate: firstBounds.startActualDate,
    startTime: ordered[0].startTime,
    endActualDate: lastBounds.endActualDate,
    endTime: lastSlot.endTime,
    crossesCalendarDates: firstBounds.startActualDate !== lastBounds.endActualDate,
    distinctActualDates: Array.from(actualDateSet),
    distinctOperatingDates: Array.from(operatingDateSet),
    totalDurationMinutes,
    totalPriceState,
    totalMinorUnits: totalPriceState === "exact" ? totalMinorUnits : null,
    totalOnlinePrice: exactString !== null ? Number(exactString) : null,
    totalExactString: exactString,
    currency: exactCurrency,
    midnightContinuationDate,
  };
}

/**
 * Filters already-loaded next-day continuation candidates to ONLY slots whose
 * actual start instant matches the selected range's exact end instant
 * (supports 00:00, 01:00, 02:00, ... without stopping after the first post-midnight slot).
 */
export function filterExactContinuationSlots(
  range: readonly ResolvedPlayingSlot[],
  nextDaySlots: readonly ResolvedPlayingSlot[]
): ResolvedPlayingSlot[] {
  if (range.length === 0) {
    return [];
  }
  const last = sortSlotsChronologically(range).at(-1);
  if (!last) return [];
  const lastBounds = getSlotInstantBounds(last);
  if (!lastBounds) return [];

  return sortSlotsChronologically(
    nextDaySlots.filter((candidate) => {
      if (range.some((existing) => existing.id === candidate.id)) {
        return false;
      }
      const b = getSlotInstantBounds(candidate);
      if (!b) return false;
      return b.startEpochSeconds === lastBounds.endEpochSeconds;
    })
  );
}

export function createSnapshotFromRange(
  range: readonly ResolvedPlayingSlot[],
  fallbackDate: string,
  fallbackCurrency = "EGP",
  priorSnapshot?: readonly SlotRangeSnapshotItem[]
): SlotRangeSnapshotItem[] {
  const priorById = new Map<number, SlotRangeSnapshotItem>();
  if (priorSnapshot) {
    for (const item of priorSnapshot) {
      priorById.set(item.id, item);
    }
  }
  return sortSlotsChronologically(range).map((slot) => {
    const b = getSlotInstantBounds(slot);
    const actualDate = slot.actualDate ?? fallbackDate;
    const endActualDate = b?.endActualDate ?? slot.endActualDate ?? actualDate;
    const normalizedCurrency = normalizeCurrencyCode(slot.currency, fallbackCurrency);
    const prior = priorById.get(slot.id);
    return {
      id: slot.id,
      operatingDate: slot.operatingDate ?? actualDate,
      actualDate,
      endActualDate,
      endsOnNextCalendarDay: endActualDate !== actualDate,
      isOvernightRollover: slot.isOvernightRollover,
      startTime: slot.startTime,
      endTime: slot.endTime,
      onlinePrice: slot.onlinePrice,
      currency: normalizedCurrency,
      lastAcceptedPrice: prior ? prior.lastAcceptedPrice : slot.onlinePrice,
      lastAcceptedCurrency: prior ? prior.lastAcceptedCurrency : normalizedCurrency,
      slot,
    };
  });
}

/**
 * Derives pending price-change review issues from any retained snapshot item
 * whose latest server price/currency differs from what the player last accepted.
 */
export function getPendingPriceIssues(
  snapshot: readonly SlotRangeSnapshotItem[],
  fallbackCurrency = "EGP"
): RevalidatedSlotIssue[] {
  const issues: RevalidatedSlotIssue[] = [];
  for (const item of snapshot) {
    const currentCurrency = normalizeCurrencyCode(item.currency, fallbackCurrency);
    const acceptedCurrency = normalizeCurrencyCode(
      item.lastAcceptedCurrency,
      fallbackCurrency
    );
    if (
      item.onlinePrice !== item.lastAcceptedPrice ||
      currentCurrency !== acceptedCurrency
    ) {
      issues.push({
        kind: "price_changed",
        snapshot: item,
        freshSlot: item.slot,
        oldPrice: item.lastAcceptedPrice,
        newPrice: item.onlinePrice,
        oldCurrency: acceptedCurrency,
        newCurrency: currentCurrency,
      });
    }
  }
  return issues;
}

/**
 * Commits each retained item's latest verified server price as accepted by the player.
 */
export function acceptSnapshotPrices(
  snapshot: readonly SlotRangeSnapshotItem[],
  fallbackCurrency = "EGP"
): SlotRangeSnapshotItem[] {
  return snapshot.map((item) => ({
    ...item,
    lastAcceptedPrice: item.onlinePrice,
    lastAcceptedCurrency: normalizeCurrencyCode(item.currency, fallbackCurrency),
  }));
}

/**
 * Revalidates every slot in a selected range against fresh playing-date payloads.
 * - Preserves unverified status when a source operating day failed/was skipped (never declares gone!).
 * - Never silently shortens the range when one slot disappears or changes.
 */
export function revalidateSlotRange(
  snapshot: readonly SlotRangeSnapshotItem[],
  payloadsByActualDate: ReadonlyMap<string, PlayingDateAvailabilityPayload | null>,
  fallbackCurrency = "EGP"
): RangeRevalidationResult {
  const issues: RevalidatedSlotIssue[] = [];
  const nextSnapshot: SlotRangeSnapshotItem[] = [];
  let hasUnverified = false;
  let hasReviewIssue = false;

  for (const item of snapshot) {
    const payload = payloadsByActualDate.get(item.actualDate) ?? null;
    if (!payload) {
      hasUnverified = true;
      issues.push({
        kind: "unverified",
        snapshot: item,
        freshSlot: null,
        oldPrice: item.onlinePrice,
        newPrice: undefined,
        oldCurrency: item.currency,
        newCurrency: null,
      });
      nextSnapshot.push(item);
      continue;
    }

    const sourceDayUnavailable =
      payload.failedOperatingDates.includes(item.operatingDate) ||
      payload.skippedOperatingDates.includes(item.operatingDate);

    const fresh = payload.slots.find((s) => s.id === item.id) ?? null;

    if (!fresh || !isSlotSelectable(fresh)) {
      if (sourceDayUnavailable) {
        hasUnverified = true;
        issues.push({
          kind: "unverified",
          snapshot: item,
          freshSlot: fresh,
          oldPrice: item.onlinePrice,
          newPrice: fresh?.onlinePrice,
          oldCurrency: item.currency,
          newCurrency: fresh?.currency ?? null,
        });
        nextSnapshot.push(item);
      } else {
        hasReviewIssue = true;
        issues.push({
          kind: "gone",
          snapshot: item,
          freshSlot: fresh,
          oldPrice: item.onlinePrice,
          newPrice: undefined,
          oldCurrency: item.currency,
          newCurrency: null,
        });
        nextSnapshot.push(item);
      }
      continue;
    }

    const freshCurrency = normalizeCurrencyCode(fresh.currency, fallbackCurrency);
    const freshOpDate = fresh.operatingDate ?? item.operatingDate;
    const freshActualDate = fresh.actualDate ?? item.actualDate;

    if (
      freshOpDate !== item.operatingDate ||
      freshActualDate !== item.actualDate ||
      fresh.startTime !== item.startTime ||
      fresh.endTime !== item.endTime
    ) {
      hasReviewIssue = true;
      issues.push({
        kind: "details_changed",
        snapshot: item,
        freshSlot: fresh,
        oldPrice: item.onlinePrice,
        newPrice: fresh.onlinePrice,
        oldCurrency: item.currency,
        newCurrency: freshCurrency,
      });
      nextSnapshot.push(item);
      continue;
    }

    const acceptedCurrency = normalizeCurrencyCode(
      item.lastAcceptedCurrency,
      fallbackCurrency
    );

    if (
      fresh.onlinePrice !== item.lastAcceptedPrice ||
      freshCurrency !== acceptedCurrency
    ) {
      hasReviewIssue = true;
      const b = getSlotInstantBounds(fresh);
      issues.push({
        kind: "price_changed",
        snapshot: item,
        freshSlot: fresh,
        oldPrice: item.lastAcceptedPrice,
        newPrice: fresh.onlinePrice,
        oldCurrency: acceptedCurrency,
        newCurrency: freshCurrency,
      });
      // Advance displayed snapshot to the fresh server price while keeping lastAcceptedPrice
      // unchanged so subsequent refreshes/edits preserve the pending review requirement.
      nextSnapshot.push({
        ...item,
        endActualDate: b?.endActualDate ?? fresh.endActualDate ?? item.endActualDate,
        endsOnNextCalendarDay: fresh.endsOnNextCalendarDay,
        onlinePrice: fresh.onlinePrice,
        currency: freshCurrency,
        slot: fresh,
      });
      continue;
    }

    const b = getSlotInstantBounds(fresh);
    nextSnapshot.push({
      ...item,
      endActualDate: b?.endActualDate ?? fresh.endActualDate ?? item.endActualDate,
      endsOnNextCalendarDay: fresh.endsOnNextCalendarDay,
      isOvernightRollover: fresh.isOvernightRollover,
      onlinePrice: fresh.onlinePrice,
      currency: freshCurrency,
      lastAcceptedPrice: fresh.onlinePrice,
      lastAcceptedCurrency: freshCurrency,
      slot: fresh,
    });
  }

  const status: RangeRevalidationResult["status"] = hasReviewIssue
    ? "needs_review"
    : hasUnverified
    ? "unverified"
    : "verified";

  return { status, nextSnapshot, issues };
}
