import { getBcp47Locale, type Locale } from "../i18n/config.ts";

const ARABIC_INDIC_DIGIT_RE = /[\u0660-\u0669]/g;
const EASTERN_ARABIC_DIGIT_RE = /[\u06F0-\u06F9]/g;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const CLOCK_TIME_RE = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;

const UNAVAILABLE_LABEL: Record<Locale, string> = {
  ar: "غير متاح",
  en: "Unavailable",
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

function parseClockTime(clockTime: string): { hour: number; minute: number } | null {
  const match = normalizeDigits(clockTime.trim()).match(CLOCK_TIME_RE);
  if (!match) {
    return null;
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }
  return { hour, minute };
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

  const utcDate = new Date(Date.UTC(2026, 0, 1, parsed.hour, parsed.minute));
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
 * Formats a monetary value while preserving real zero and marking missing values.
 * Defaults to EGP for Egypt-only verified records where currency is omitted.
 */
export function formatCurrency(
  amount: number | null | undefined,
  locale: Locale,
  currency = "EGP"
): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return UNAVAILABLE_LABEL[locale];
  }
  const hasFraction = !Number.isInteger(amount);
  return new Intl.NumberFormat(getBcp47Locale(locale), {
    style: "currency",
    currency,
    numberingSystem: "latn",
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

/**
 * Preserves leading zeros and normalizes digits for display inside an LTR isolate.
 */
export function formatPhoneDisplay(phone: string | null | undefined): string | null {
  if (!phone) {
    return null;
  }
  const trimmed = normalizeDigits(phone.trim());
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Computes the actual calendar ISO date (YYYY-MM-DD) for a slot under D29 when
 * an overnight shift crosses midnight relative to the shift's opening clock time.
 */
export function resolveActualCalendarDate(
  operatingDate: string,
  slotStartClock: string,
  shiftOpeningClock: string
): string | null {
  const baseDate = parseIsoDateAsUtc(operatingDate);
  const start = parseClockTime(slotStartClock);
  const opening = parseClockTime(shiftOpeningClock);
  if (!baseDate || !start || !opening) {
    return null;
  }

  const startMinutes = start.hour * 60 + start.minute;
  const openingMinutes = opening.hour * 60 + opening.minute;
  const rollsOverMidnight = startMinutes < openingMinutes;

  const actualDate = new Date(
    baseDate.getTime() + (rollsOverMidnight ? 86_400_000 : 0)
  );
  const y = actualDate.getUTCFullYear();
  const m = String(actualDate.getUTCMonth() + 1).padStart(2, "0");
  const d = String(actualDate.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
