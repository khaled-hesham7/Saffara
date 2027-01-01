import { getBcp47Locale, type Locale } from "../i18n/config.ts";

const ARABIC_INDIC_DIGIT_RE = /[\u0660-\u0669]/g;
const EASTERN_ARABIC_DIGIT_RE = /[\u06F0-\u06F9]/g;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CLOCK_TIME_RE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;

const UNAVAILABLE_LABEL: Record<Locale, string> = {
  ar: "غير متاح",
  en: "Unavailable",
};

interface ParsedClockTime {
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
  readonly totalSeconds: number;
}

export type OvernightDateUnresolvedReason =
  | "invalid_operating_date"
  | "invalid_slot_time"
  | "missing_operating_hours"
  | "invalid_operating_hours"
  | "ambiguous_operating_hours"
  | "slot_outside_window";

export type OvernightDateResult =
  | {
      readonly status: "resolved";
      readonly operatingDate: string;
      readonly actualDate: string;
      readonly isOvernightRollover: boolean;
    }
  | {
      readonly status: "unresolved";
      readonly operatingDate: string;
      readonly actualDate: null;
      readonly reason: OvernightDateUnresolvedReason;
    };

/**
 * Converts Arabic-Indic (٠–٩) and Eastern Arabic (۰–۹) digits to ASCII 0–9.
 */
export function normalizeDigits(input: string): string {
  return input
    .replace(ARABIC_INDIC_DIGIT_RE, (digit) =>
      String(digit.charCodeAt(0) - 0x0660)
    )
    .replace(EASTERN_ARABIC_DIGIT_RE, (digit) =>
      String(digit.charCodeAt(0) - 0x06f0)
    );
}

function parseIsoDateAsUtc(isoDate: string): Date | null {
  const match = normalizeDigits(isoDate.trim()).match(ISO_DATE_RE);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

function formatUtcIsoDate(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, "0");
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseClockTime(clockTime: string): ParsedClockTime | null {
  const match = normalizeDigits(clockTime.trim()).match(CLOCK_TIME_RE);
  if (!match) {
    return null;
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] !== undefined ? Number(match[3]) : 0;

  if (
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return null;
  }

  return {
    hour,
    minute,
    second,
    totalSeconds: hour * 3600 + minute * 60 + second,
  };
}

/**
 * Formats a calendar date (YYYY-MM-DD) independently of the device timezone.
 */
export function formatDate(
  isoDate: string | null | undefined,
  locale: Locale,
  options: Intl.DateTimeFormatOptions = {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }
): string {
  if (!isoDate) {
    return UNAVAILABLE_LABEL[locale];
  }
  const utcDate = parseIsoDateAsUtc(isoDate);
  if (!utcDate) {
    return UNAVAILABLE_LABEL[locale];
  }
  return new Intl.DateTimeFormat(getBcp47Locale(locale), {
    ...options,
    timeZone: "UTC",
  }).format(utcDate);
}

/**
 * Formats a clock time ("HH:mm" or "HH:mm:ss") without device-timezone drift:
 * - "player": localized 12-hour format with explicit AM/PM period.
 * - "staff": aligned 24-hour format (HH:mm) for operational schedule scanning.
 */
export function formatTime(
  clockTime: string | null | undefined,
  locale: Locale,
  audience: "player" | "staff"
): string {
  if (!clockTime) {
    return UNAVAILABLE_LABEL[locale];
  }
  const parsed = parseClockTime(clockTime);
  if (!parsed) {
    return UNAVAILABLE_LABEL[locale];
  }

  if (audience === "staff") {
    const hh = String(parsed.hour).padStart(2, "0");
    const mm = String(parsed.minute).padStart(2, "0");
    return `${hh}:${mm}`;
  }

  const utcDate = new Date(
    Date.UTC(2026, 0, 1, parsed.hour, parsed.minute, parsed.second)
  );
  return new Intl.DateTimeFormat(getBcp47Locale(locale), {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "UTC",
  }).format(utcDate);
}

/**
 * Formats a numeric value using locale conventions while preserving real zero.
 */
export function formatNumber(
  value: number | null | undefined,
  locale: Locale,
  options?: Intl.NumberFormatOptions
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return UNAVAILABLE_LABEL[locale];
  }
  return new Intl.NumberFormat(getBcp47Locale(locale), {
    numberingSystem: "latn",
    ...options,
  }).format(value);
}

/**
 * Matches Laravel `config/venue_markets.php` currency minor-unit precision.
 */
const THREE_DECIMAL_CURRENCIES = new Set(["KWD", "BHD", "OMR", "JOD", "TND"]);

export function getCurrencyFractionDigits(currency = "EGP"): number {
  return THREE_DECIMAL_CURRENCIES.has(currency.trim().toUpperCase()) ? 3 : 2;
}

/**
 * Formats a monetary value while preserving real zero, supported currency
 * precision (e.g. 3 decimals for KWD/BHD/OMR/JOD/TND), and missing values.
 * Defaults to EGP for Egypt-only verified records where currency is omitted.
 */
export function formatCurrency(
  amount: number | null | undefined,
  locale: Locale,
  currency = "EGP",
  exactFractionDigits?: number
): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return UNAVAILABLE_LABEL[locale];
  }
  const currencyScale = getCurrencyFractionDigits(currency);
  const scale =
    exactFractionDigits !== undefined
      ? Math.max(0, Math.min(3, Math.trunc(exactFractionDigits)))
      : currencyScale;
  const hasFraction = !Number.isInteger(amount);
  return new Intl.NumberFormat(getBcp47Locale(locale), {
    style: "currency",
    currency,
    numberingSystem: "latn",
    minimumFractionDigits: hasFraction ? scale : 0,
    maximumFractionDigits: scale,
  }).format(amount);
}

/**
 * Preserves leading zeros and normalizes digits for display inside an LTR isolate.
 */
export function formatPhoneDisplay(
  phone: string | null | undefined
): string | null {
  if (!phone) {
    return null;
  }
  const trimmed = normalizeDigits(phone.trim());
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Resolves the actual calendar ISO date (YYYY-MM-DD) for a slot under D29 using
 * BOTH verified opening and closing clock times.
 *
 * - Always preserves the original backend `operatingDate`.
 * - Next-day rollover occurs ONLY when `closing < opening` (verified overnight
 *   window) and the slot start falls strictly before `closing`.
 * - Equal opening/closing times, missing hours, invalid inputs, or slots
 *   outside the verified window return `{ status: "unresolved", reason }`.
 */
export function resolveActualCalendarDate(
  operatingDate: string,
  slotStartClock: string | null | undefined,
  shiftOpeningClock: string | null | undefined,
  shiftClosingClock: string | null | undefined
): OvernightDateResult {
  const baseDate = parseIsoDateAsUtc(operatingDate);
  if (!baseDate) {
    return {
      status: "unresolved",
      operatingDate,
      actualDate: null,
      reason: "invalid_operating_date",
    };
  }

  if (!slotStartClock) {
    return {
      status: "unresolved",
      operatingDate,
      actualDate: null,
      reason: "invalid_slot_time",
    };
  }

  const start = parseClockTime(slotStartClock);
  if (!start) {
    return {
      status: "unresolved",
      operatingDate,
      actualDate: null,
      reason: "invalid_slot_time",
    };
  }

  if (!shiftOpeningClock || !shiftClosingClock) {
    return {
      status: "unresolved",
      operatingDate,
      actualDate: null,
      reason: "missing_operating_hours",
    };
  }

  const opening = parseClockTime(shiftOpeningClock);
  const closing = parseClockTime(shiftClosingClock);
  if (!opening || !closing) {
    return {
      status: "unresolved",
      operatingDate,
      actualDate: null,
      reason: "invalid_operating_hours",
    };
  }

  if (opening.totalSeconds === closing.totalSeconds) {
    return {
      status: "unresolved",
      operatingDate,
      actualDate: null,
      reason: "ambiguous_operating_hours",
    };
  }

  // Same-day operating window: never roll over past midnight.
  if (closing.totalSeconds > opening.totalSeconds) {
    if (
      start.totalSeconds >= opening.totalSeconds &&
      start.totalSeconds < closing.totalSeconds
    ) {
      return {
        status: "resolved",
        operatingDate,
        actualDate: formatUtcIsoDate(baseDate),
        isOvernightRollover: false,
      };
    }

    return {
      status: "unresolved",
      operatingDate,
      actualDate: null,
      reason: "slot_outside_window",
    };
  }

  // Verified overnight operating window (closing < opening).
  if (start.totalSeconds >= opening.totalSeconds) {
    return {
      status: "resolved",
      operatingDate,
      actualDate: formatUtcIsoDate(baseDate),
      isOvernightRollover: false,
    };
  }

  if (start.totalSeconds < closing.totalSeconds) {
    const nextDay = new Date(baseDate.getTime() + 86_400_000);
    return {
      status: "resolved",
      operatingDate,
      actualDate: formatUtcIsoDate(nextDay),
      isOvernightRollover: true,
    };
  }

  return {
    status: "unresolved",
    operatingDate,
    actualDate: null,
    reason: "slot_outside_window",
  };
}
