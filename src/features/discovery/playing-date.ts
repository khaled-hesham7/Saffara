import { resolveActualCalendarDate, type OvernightDateUnresolvedReason } from "@/lib/format";
import type { PlayerAvailableSlot, PlayerAvailableSlotsResult } from "./adapters/types";
import { addDaysIso, isValidIsoCalendarDate } from "./utils";

export type OperatingWindowKind = "overnight" | "same_day" | "ambiguous" | "missing";

export type CoverageStatus = "complete" | "partial" | "unavailable";

export type PartialCoverageReason =
  | "prior_day_out_of_range"
  | "prior_day_failed"
  | "current_day_failed"
  | "selected_day_out_of_range"
  | "ambiguous_operating_hours"
  | "unverified_timezone"
  | "unresolved_slot_dates";

export type SlotEligibility =
  | "selectable"
  | "elapsed"
  | "unresolved_date"
  | "unverified_timezone"
  | "out_of_range"
  | "stale";

export interface ResolvedPlayingSlot extends PlayerAvailableSlot {
  /** Explicit end calendar date (advances +1 day when end_time <= start_time, e.g. 23:00–00:00). */
  readonly endActualDate: string | null;
  readonly endsOnNextCalendarDay: boolean;
  readonly eligibility: SlotEligibility;
}

export interface PlayingDateAvailabilityPayload {
  readonly playingDate: string;
  readonly pitch: {
    readonly id: number;
    readonly name: string;
  };
  readonly coverageStatus: CoverageStatus;
  readonly partialReasons: readonly PartialCoverageReason[];
  readonly requestedOperatingDates: readonly string[];
  readonly failedOperatingDates: readonly string[];
  readonly skippedOperatingDates: readonly string[];
  readonly slots: readonly ResolvedPlayingSlot[];
}

const CLOCK_SEC_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

function toSeconds(clock: string | null | undefined): number | null {
  if (!clock) return null;
  const m = clock.trim().match(CLOCK_SEC_RE);
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + (m[3] ? Number(m[3]) : 0);
}

/**
 * Classifies an operating window strictly without guessing on equal/missing hours.
 */
export function classifyOperatingWindow(
  openingTime: string | null | undefined,
  closingTime: string | null | undefined
): OperatingWindowKind {
  const openSec = toSeconds(openingTime);
  const closeSec = toSeconds(closingTime);
  if (openSec === null || closeSec === null) {
    return "missing";
  }
  if (openSec === closeSec) {
    return "ambiguous";
  }
  return closeSec < openSec ? "overnight" : "same_day";
}

/**
 * Determines which operating dates (inside A44's inclusive UTC [today, today+60] window)
 * must be fetched to assemble a player's selected actual local playing date.
 * NEVER requests yesterday outside A44's permitted range.
 */
export function computeRequiredOperatingDates(
  selectedPlayingDate: string,
  openingTime: string | null | undefined,
  closingTime: string | null | undefined,
  apiTodayUtcIso: string
): {
  readonly permittedDates: readonly string[];
  readonly skippedDates: readonly string[];
  readonly partialReasons: readonly PartialCoverageReason[];
  readonly windowKind: OperatingWindowKind;
} {
  const windowKind = classifyOperatingWindow(openingTime, closingTime);
  const permittedDates: string[] = [];
  const skippedDates: string[] = [];
  const partialReasons: PartialCoverageReason[] = [];

  if (
    !isValidIsoCalendarDate(selectedPlayingDate) ||
    !isValidIsoCalendarDate(apiTodayUtcIso)
  ) {
    partialReasons.push("selected_day_out_of_range");
    return { permittedDates, skippedDates: [selectedPlayingDate], partialReasons, windowKind };
  }

  const maxAllowed = addDaysIso(apiTodayUtcIso, 59);

  if (selectedPlayingDate < apiTodayUtcIso || selectedPlayingDate > maxAllowed) {
    partialReasons.push("selected_day_out_of_range");
    return { permittedDates, skippedDates: [selectedPlayingDate], partialReasons, windowKind };
  }

  if (windowKind === "overnight") {
    const priorDay = addDaysIso(selectedPlayingDate, -1);
    const minPriorAllowed = addDaysIso(apiTodayUtcIso, -1);
    if (priorDay >= minPriorAllowed && priorDay <= maxAllowed) {
      // Request yesterday for overnight carryover; Laravel establishes whether upcoming slots remain.
      permittedDates.push(priorDay);
    } else {
      skippedDates.push(priorDay);
      partialReasons.push("prior_day_out_of_range");
    }
  } else if (windowKind === "ambiguous" || windowKind === "missing") {
    partialReasons.push("ambiguous_operating_hours");
  }

  permittedDates.push(selectedPlayingDate);
  return { permittedDates, skippedDates, partialReasons, windowKind };
}

/**
 * Reads local calendar date and clock seconds in an explicit IANA timezone.
 * Never assumes a fixed Egyptian UTC offset (respects DST transitions).
 */
export function getLocalDateAndSeconds(
  nowDate: Date,
  timeZone: string
): { readonly localDate: string; readonly localSeconds: number } | null {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(nowDate);
    const get = (t: string) => parts.find((p) => p.type === t)?.value;
    const y = get("year");
    const m = get("month");
    const d = get("day");
    const hRaw = Number(get("hour"));
    const min = Number(get("minute"));
    const sec = Number(get("second"));
    if (!y || !m || !d || Number.isNaN(hRaw) || Number.isNaN(min) || Number.isNaN(sec)) {
      return null;
    }
    const h = hRaw === 24 ? 0 : hRaw;
    return {
      localDate: `${y}-${m}-${d}`,
      localSeconds: h * 3600 + min * 60 + sec,
    };
  } catch {
    return null;
  }
}

export interface OperatingDayFetchEntry {
  readonly operatingDate: string;
  readonly result: PlayerAvailableSlotsResult | null;
  readonly failed: boolean;
}

export interface AssemblePlayingDateOptions {
  readonly selectedPlayingDate: string;
  readonly pitch: { readonly id: number; readonly name: string };
  readonly openingTime: string | null | undefined;
  readonly closingTime: string | null | undefined;
  readonly venueTimeZone: string | null | undefined;
  readonly apiTodayUtcIso: string;
  readonly skippedDates?: readonly string[];
  readonly initialPartialReasons?: readonly PartialCoverageReason[];
  /** Injectable deterministic clock for tests (defaults to real current time). */
  readonly now?: () => Date;
}

/**
 * Evaluates a single slot's eligibility without modifying its raw operating date or ID.
 */
export function evaluateSlotEligibility(
  slot: {
    readonly actualDate: string | null;
    readonly unresolvedDateReason: OvernightDateUnresolvedReason | null;
    readonly startTime: string;
  },
  selectedPlayingDate: string,
  venueTimeZone: string | null | undefined,
  apiTodayUtcIso: string,
  nowDate: Date
): SlotEligibility {
  if (slot.actualDate === null || slot.unresolvedDateReason !== null) {
    return "unresolved_date";
  }
  const maxAllowed = addDaysIso(apiTodayUtcIso, 59);
  if (selectedPlayingDate < apiTodayUtcIso || selectedPlayingDate > maxAllowed) {
    return "out_of_range";
  }
  if (!venueTimeZone) {
    return "unverified_timezone";
  }
  const local = getLocalDateAndSeconds(nowDate, venueTimeZone);
  if (!local) {
    return "unverified_timezone";
  }
  if (slot.actualDate < local.localDate) {
    return "elapsed";
  }
  if (slot.actualDate === local.localDate) {
    const startSec = toSeconds(slot.startTime);
    if (startSec === null) {
      return "unresolved_date";
    }
    if (startSec <= local.localSeconds) {
      return "elapsed";
    }
  }
  return "selectable";
}

/**
 * Combines permitted operating-day results into a strictly filtered,
 * deduplicated, chronologically ordered view for the player's selected
 * actual local calendar date (D29).
 */
export function assemblePlayingDateAvailability(
  entries: readonly OperatingDayFetchEntry[],
  options: AssemblePlayingDateOptions
): PlayingDateAvailabilityPayload {
  const nowDate = (options.now ?? (() => new Date()))();
  const partialSet = new Set<PartialCoverageReason>(
    options.initialPartialReasons ?? []
  );
  const failedOperatingDates: string[] = [];
  const requestedOperatingDates = entries.map((e) => e.operatingDate);
  const skippedOperatingDates = [...(options.skippedDates ?? [])];

  if (!options.venueTimeZone) {
    partialSet.add("unverified_timezone");
  }

  let anySucceeded = false;
  let sawUnresolved = false;
  const dedupeMap = new Map<number, ResolvedPlayingSlot>();

  for (const entry of entries) {
    if (entry.failed || !entry.result) {
      failedOperatingDates.push(entry.operatingDate);
      if (entry.operatingDate < options.selectedPlayingDate) {
        partialSet.add("prior_day_failed");
      } else {
        partialSet.add("current_day_failed");
      }
      continue;
    }

    anySucceeded = true;

    for (const rawSlot of entry.result.slots) {
      // Preserve raw operating date untouched
      const opDate = rawSlot.operatingDate ?? entry.operatingDate;
      let actualDate = rawSlot.actualDate;
      let isOvernightRollover = rawSlot.isOvernightRollover;
      let unresolvedDateReason = rawSlot.unresolvedDateReason;

      if (actualDate === null && unresolvedDateReason === null) {
        const resolved = resolveActualCalendarDate(
          opDate,
          rawSlot.startTime,
          options.openingTime,
          options.closingTime
        );
        if (resolved.status === "resolved") {
          actualDate = resolved.actualDate;
          isOvernightRollover = resolved.isOvernightRollover;
        } else {
          unresolvedDateReason = resolved.reason;
        }
      }

      if (actualDate === null || unresolvedDateReason !== null) {
        sawUnresolved = true;
        continue;
      }

      // STRICT D29 rule: show ONLY confirmed starts on the selected local calendar date!
      if (actualDate !== options.selectedPlayingDate) {
        continue;
      }

      const startSec = toSeconds(rawSlot.startTime);
      const endSec = toSeconds(rawSlot.endTime);
      const endsOnNextCalendarDay =
        startSec !== null && endSec !== null && endSec <= startSec;
      const endActualDate = endsOnNextCalendarDay
        ? addDaysIso(actualDate, 1)
        : actualDate;

      const eligibility = evaluateSlotEligibility(
        { actualDate, unresolvedDateReason, startTime: rawSlot.startTime },
        options.selectedPlayingDate,
        options.venueTimeZone,
        options.apiTodayUtcIso,
        nowDate
      );

      if (!dedupeMap.has(rawSlot.id)) {
        dedupeMap.set(rawSlot.id, {
          ...rawSlot,
          operatingDate: opDate,
          actualDate,
          isOvernightRollover,
          unresolvedDateReason,
          endActualDate,
          endsOnNextCalendarDay,
          eligibility,
        });
      }
    }
  }

  if (sawUnresolved) {
    partialSet.add("unresolved_slot_dates");
  }

  const slots = Array.from(dedupeMap.values()).sort((a, b) => {
    const dCmp = (a.actualDate ?? "").localeCompare(b.actualDate ?? "");
    if (dCmp !== 0) return dCmp;
    const tCmp = a.startTime.localeCompare(b.startTime);
    if (tCmp !== 0) return tCmp;
    return a.id - b.id;
  });

  const partialReasons = Array.from(partialSet);
  const coverageStatus: CoverageStatus = !anySucceeded
    ? "unavailable"
    : partialReasons.length > 0
    ? "partial"
    : "complete";

  return {
    playingDate: options.selectedPlayingDate,
    pitch: options.pitch,
    coverageStatus,
    partialReasons,
    requestedOperatingDates,
    failedOperatingDates,
    skippedOperatingDates,
    slots,
  };
}

export function isSlotSelectable(slot: {
  readonly actualDate: string | null;
  readonly unresolvedDateReason: OvernightDateUnresolvedReason | null;
  readonly eligibility?: SlotEligibility;
}): boolean {
  if (slot.actualDate === null || slot.unresolvedDateReason !== null) {
    return false;
  }
  if (slot.eligibility !== undefined && slot.eligibility !== "selectable") {
    return false;
  }
  return true;
}
