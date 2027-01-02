import { addDaysIso, localizePath } from "@/features/discovery/utils";
import { resolveActualCalendarDate } from "@/lib/format";
import type { Locale } from "@/i18n/config";
import type { PlayerBooking } from "./adapters/booking-adapter";

export interface BookingPitchSchedule {
  readonly openingTime: string | null | undefined;
  readonly closingTime: string | null | undefined;
}

function parseClockMinutes(clock: string | null): number | null {
  if (!clock) return null;
  const m = clock.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * Resolves actual calendar dates for booking periods using D29 when verified
 * pitch opening/closing hours are available.
 * - Never guesses that a standalone after-midnight slot starts on the operating date
 *   when operating hours are missing or ambiguous.
 * - Never shifts a regular 00:00-opening pitch by default.
 */
export function resolveBookingPeriodDates(
  booking: PlayerBooking,
  pitchSchedule?: BookingPitchSchedule | null
): {
  readonly items: readonly {
    readonly id: number;
    readonly operatingDate: string;
    readonly actualStartDate: string | null;
    readonly actualEndDate: string | null;
    readonly startTime: string;
    readonly endTime: string;
    readonly durationMinutes: number;
    readonly price: string;
  }[];
  readonly startActualDate: string | null;
  readonly endActualDate: string | null;
  readonly hasRollover: boolean;
  readonly hasUnverifiedActualDate: boolean;
} {
  const first = booking.slots[0];
  let initialDayOffset = 0;
  let initialResolved = true;
  let hasRollover = false;

  if (first) {
    const startMin = parseClockMinutes(first.startTime);
    const hasHours = Boolean(pitchSchedule?.openingTime && pitchSchedule?.closingTime);
    if (hasHours) {
      const d29 = resolveActualCalendarDate(
        first.operatingDate,
        first.startTime,
        pitchSchedule!.openingTime,
        pitchSchedule!.closingTime
      );
      if (d29.status === "resolved") {
        if (d29.isOvernightRollover) {
          initialDayOffset = 1;
          hasRollover = true;
        }
      } else {
        initialResolved = false;
      }
    } else if (startMin !== null && startMin < 6 * 60) {
      // Without verified operating hours, do not assume a post-midnight slot starts on operating date!
      initialResolved = false;
      hasRollover = true;
    }
  }

  let prevEndMin: number | null = null;
  let prevEndDayOffset = initialDayOffset;
  let dayOffset = initialDayOffset;

  const items = booking.slots.map((s, idx) => {
    if (!initialResolved) {
      return {
        id: s.id,
        operatingDate: s.operatingDate,
        actualStartDate: null,
        actualEndDate: null,
        startTime: s.startTime,
        endTime: s.endTime,
        durationMinutes: s.durationMinutes,
        price: s.price,
      };
    }

    const startMin = parseClockMinutes(s.startTime);
    const endMin = parseClockMinutes(s.endTime);

    if (idx > 0 && prevEndMin !== null && startMin !== null) {
      dayOffset = startMin < prevEndMin ? prevEndDayOffset + 1 : prevEndDayOffset;
      if (dayOffset > 0) {
        hasRollover = true;
      }
    }

    const actualStartDate =
      dayOffset > 0 ? addDaysIso(s.operatingDate, dayOffset) : s.operatingDate;
    let endOffset = dayOffset;
    if (startMin !== null && endMin !== null && endMin <= startMin) {
      endOffset = dayOffset + 1;
      hasRollover = true;
    }
    const actualEndDate =
      endOffset > 0 ? addDaysIso(s.operatingDate, endOffset) : s.operatingDate;

    prevEndMin = endMin;
    prevEndDayOffset = endOffset;

    return {
      id: s.id,
      operatingDate: s.operatingDate,
      actualStartDate,
      actualEndDate,
      startTime: s.startTime,
      endTime: s.endTime,
      durationMinutes: s.durationMinutes,
      price: s.price,
    };
  });

  return {
    items,
    startActualDate: initialResolved
      ? items[0]?.actualStartDate ?? booking.slot.operatingDate
      : null,
    endActualDate: initialResolved
      ? items[items.length - 1]?.actualEndDate ?? booking.slot.operatingDate
      : null,
    hasRollover,
    hasUnverifiedActualDate: !initialResolved,
  };
}

const POSITIVE_INT_RE = /^[1-9]\d*$/;
const MAX_SAFE_LIST_PAGE = 10000;

/** Strictly parses `?page=` / `?from_page=` without silently coercing invalid strings. */
export function parseBookingsPageParam(
  raw: string | string[] | undefined
): { readonly page: number; readonly valid: boolean } {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === undefined || value.trim() === "") {
    return { page: 1, valid: true };
  }
  const trimmed = value.trim();
  if (!POSITIVE_INT_RE.test(trimmed)) {
    return { page: 1, valid: false };
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_SAFE_LIST_PAGE) {
    return { page: 1, valid: false };
  }
  return { page: parsed, valid: true };
}

export function buildBookingsListHref(locale: Locale, page: number = 1): string {
  const base = localizePath(locale, "/bookings");
  return page > 1 ? `${base}?page=${page}` : base;
}

export function buildBookingDetailHref(
  locale: Locale,
  bookingId: number,
  fromPage: number = 1
): string {
  const base = localizePath(locale, `/bookings/${bookingId}`);
  return fromPage > 1 ? `${base}?from_page=${fromPage}` : base;
}

/**
 * Converts a local calendar date (`YYYY-MM-DD`) and time (`HH:mm`) in an explicit
 * IANA timezone (e.g. `Africa/Cairo`) to an authoritative UTC epoch timestamp.
 * Uses zero browser-local timezone assumptions; returns `null` if invalid.
 */
function zonedDateTimeToUtcMs(
  isoDate: string,
  clockHm: string,
  timeZone: string
): number | null {
  const dateMatch = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const timeMatch = clockHm.trim().match(/^([01]\d|2[0-3]):([0-5]\d)/);
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

  let fmt: Intl.DateTimeFormat;
  try {
    fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
  } catch {
    return null;
  }

  const readParts = (utcMs: number) => {
    const parts = fmt.formatToParts(new Date(utcMs));
    const map: Record<string, number> = {};
    for (const part of parts) {
      if (part.type !== "literal") {
        map[part.type] = Number(part.value);
      }
    }
    const h = map.hour === 24 ? 0 : map.hour;
    return Date.UTC(map.year, map.month - 1, map.day, h, map.minute, map.second ?? 0, 0);
  };

  // Two-pass offset resolution handles DST transitions reliably.
  const pass1 = targetAsUtc - (readParts(targetAsUtc) - targetAsUtc);
  const pass2 = targetAsUtc - (readParts(pass1) - pass1);
  return Number.isFinite(pass2) ? pass2 : null;
}

export type BookingStartTiming =
  | { readonly status: "upcoming"; readonly startMs: number }
  | { readonly status: "started"; readonly startMs: number }
  | { readonly status: "unknown" };

/**
 * Determines whether the booking's FIRST period has started yet using D29 actual
 * dates, the venue's IANA timezone, and an authoritative `nowMs` reference.
 * Returns `{ status: "unknown" }` whenever dates, hours, timezone, or clock are uncertain.
 */
export function getBookingFirstStartTiming(
  booking: PlayerBooking,
  pitchSchedule: BookingPitchSchedule | null | undefined,
  nowMs: number | null
): BookingStartTiming {
  if (nowMs === null || !Number.isFinite(nowMs)) {
    return { status: "unknown" };
  }
  const dates = resolveBookingPeriodDates(booking, pitchSchedule);
  if (!dates.startActualDate || !booking.slot.startTime || !booking.slot.timezone) {
    return { status: "unknown" };
  }
  const startMs = zonedDateTimeToUtcMs(
    dates.startActualDate,
    booking.slot.startTime,
    booking.slot.timezone
  );
  if (startMs === null) {
    return { status: "unknown" };
  }
  return startMs > nowMs
    ? { status: "upcoming", startMs }
    : { status: "started", startMs };
}
