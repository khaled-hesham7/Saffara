import { getCurrencyFractionDigits } from "@/lib/format";
import { parseExactDecimalInput } from "@/lib/money";
import { createApiError, err, ok, type Result } from "@/lib/results";
import { assertServerOnly } from "@/server/assert-server";
import { executeApiOperation, type TransportOptions } from "@/server/transport";
import {
  formatFixedMinorUnits,
  validateQuoteSlotSelection,
  type PlayerSlotQuote,
} from "./quote-adapter";
import {
  compareBookingAgainstQuote,
  type BookingQuoteMismatchField,
} from "../quote-comparison";

export type { BookingQuoteMismatchField };

const CURRENCY_CODE_RE = /^[A-Z]{3}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK_HM_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

export const BOOKING_STATUSES = [
  "pending_payment",
  "confirmed",
  "completed",
  "cancelled",
  "no_show",
] as const;

export type PlayerBookingStatus = (typeof BOOKING_STATUSES)[number];

const BOOKING_STATUS_SET = new Set<string>(BOOKING_STATUSES);

export interface PlayerBookingPeriodItem {
  readonly id: number;
  readonly operatingDate: string;
  readonly startTime: string; // normalized "HH:mm"
  readonly endTime: string;   // normalized "HH:mm"
  readonly durationMinutes: number;
  readonly price: string;
  readonly priceMinorUnits: number;
}

export const PAYMENT_SUMMARY_STATUSES = [
  "pending",
  "completed",
  "failed",
] as const;

export type PlayerPaymentStatus = (typeof PAYMENT_SUMMARY_STATUSES)[number];

const PAYMENT_STATUS_SET = new Set<string>(PAYMENT_SUMMARY_STATUSES);

/**
 * Allowlisted summary of a single entry from Laravel `BookingHistoryResource::payments`.
 * Raw payloads, submitted references, notes, and internal audit fields are stripped.
 */
export interface PlayerBookingPaymentSummary {
  readonly paymentCode: string;
  readonly paymentType: string;
  readonly paymentMethod: string;
  readonly amount: string;
  readonly amountMinorUnits: number;
  readonly currency: string;
  readonly precision: number;
  readonly status: PlayerPaymentStatus;
  readonly paidAt: string | null;
}

export interface PlayerBooking {
  readonly id: number;
  readonly bookingCode: string;
  readonly bookingType: string;
  readonly status: PlayerBookingStatus;
  readonly venue: {
    readonly id: number;
    readonly name: string | null;
    readonly city: string | null;
  };
  readonly pitch: {
    readonly id: number;
    readonly name: string | null;
  };
  readonly slot: {
    readonly id: number;
    readonly operatingDate: string | null;
    readonly startTime: string | null;
    readonly endTime: string | null;
    readonly timezone: string | null;
  };
  readonly slotIds: readonly number[];
  readonly periodCount: number;
  readonly durationMinutes: number;
  readonly slots: readonly PlayerBookingPeriodItem[];
  readonly currency: string;
  readonly precision: number;
  readonly totalPrice: string;
  readonly depositAmount: string;
  readonly paidAmount: string;
  readonly remainingAmount: string;
  readonly totalMinorUnits: number;
  readonly depositMinorUnits: number;
  readonly paidMinorUnits: number;
  readonly remainingMinorUnits: number;
  /** Authoritative ISO-8601 deadline for pending holds; null if absent or invalid. */
  readonly lockedUntil: string | null;
  /**
   * Allowlisted payment summaries when loaded by the backend.
   * `null` means the response omitted `payments` — NEVER assume zero prior claims!
   */
  readonly payments?: readonly PlayerBookingPaymentSummary[] | null;
  readonly createdAt: string | null;
  readonly cancelledAt: string | null;
}

export interface PlayerBookingsPage {
  readonly items: readonly PlayerBooking[];
  readonly currentPage: number;
  readonly perPage: number;
  readonly total: number;
  readonly lastPage: number;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function normalizeClockHm(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const match = raw.trim().match(CLOCK_HM_RE);
  if (!match) return null;
  return `${match[1]}:${match[2]}`;
}

function normalizeIsoTimestamp(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return null;
  return trimmed;
}

/**
 * Parses a raw JSON string or number at exact currency precision WITHOUT rounding.
 * - Accepts trailing zeros beyond precision (e.g. Laravel decimal:3 "100.000" for 2-decimal EGP).
 * - Rejects scientific notation and any non-zero sub-unit digits (e.g. numeric 100.005 for EGP).
 */
export function parseExactCurrencyAmount(
  raw: unknown,
  precision: number
): { readonly formatted: string; readonly minorUnits: number } | null {
  let str: string | null = null;
  if (typeof raw === "string") {
    str = raw.trim();
  } else if (typeof raw === "number" && Number.isFinite(raw)) {
    str = String(raw);
    if (/[eE]/.test(str)) {
      return null;
    }
  }
  if (!str) return null;

  const dotMatch = str.match(/^(\d+)\.(\d+)$/);
  if (dotMatch && dotMatch[2].length > precision) {
    const extra = dotMatch[2].slice(precision);
    if (!/^0+$/.test(extra)) {
      return null;
    }
    str = `${dotMatch[1]}.${dotMatch[2].slice(0, precision)}`;
  }

  const parsed = parseExactDecimalInput(str, {
    maxDecimals: precision,
    allowNegative: false,
  });
  if (parsed.status !== "valid") {
    return null;
  }
  return {
    formatted: formatFixedMinorUnits(parsed.minorUnits, precision),
    minorUnits: parsed.minorUnits,
  };
}

function parseMoney(
  raw: unknown,
  precision: number
): { readonly formatted: string; readonly minorUnits: number } | null {
  return parseExactCurrencyAmount(raw, precision);
}

function malformed(operationId: "A46" | "A47" | "A48" | "A49", message: string): Result<never> {
  return err(
    createApiError({
      code: "invalid_response",
      message,
      operationId,
      retryable: false,
    })
  );
}

/**
 * Separates allowlisted booking payment entries into incoming claims/receipts
 * and outgoing refunds. Returns `loaded: false` when `payments` was omitted.
 */
export function classifyBookingPayments(
  payments: readonly PlayerBookingPaymentSummary[] | null | undefined
): {
  readonly loaded: boolean;
  readonly incoming: readonly PlayerBookingPaymentSummary[];
  readonly refunds: readonly PlayerBookingPaymentSummary[];
  readonly activeNonCashClaim: PlayerBookingPaymentSummary | null;
  readonly latestFailedNonCashClaim: PlayerBookingPaymentSummary | null;
} {
  if (payments === null || payments === undefined) {
    return {
      loaded: false,
      incoming: [],
      refunds: [],
      activeNonCashClaim: null,
      latestFailedNonCashClaim: null,
    };
  }
  const incoming: PlayerBookingPaymentSummary[] = [];
  const refunds: PlayerBookingPaymentSummary[] = [];
  for (const entry of payments) {
    if (entry.paymentType === "refund") {
      refunds.push(entry);
    } else {
      incoming.push(entry);
    }
  }
  const activeNonCashClaim =
    incoming.find(
      (p) =>
        p.paymentMethod !== "cash" &&
        (p.status === "pending" || p.status === "completed")
    ) ?? null;
  const failedNonCashClaims = incoming.filter(
    (p) => p.paymentMethod !== "cash" && p.status === "failed"
  );
  const latestFailedNonCashClaim =
    failedNonCashClaims.length > 0
      ? failedNonCashClaims[failedNonCashClaims.length - 1]
      : null;

  return {
    loaded: true,
    incoming,
    refunds,
    activeNonCashClaim,
    latestFailedNonCashClaim,
  };
}

function parsePaymentSummaries(
  raw: unknown,
  operationId: "A46" | "A47" | "A48" | "A49"
): Result<readonly PlayerBookingPaymentSummary[] | null> {
  if (raw === undefined || raw === null) {
    return ok(null);
  }
  if (!Array.isArray(raw)) {
    return malformed(operationId, "Booking payments field is malformed.");
  }
  const items: PlayerBookingPaymentSummary[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) {
      return malformed(operationId, "Booking payment summary entry is malformed.");
    }
    if (typeof entry.payment_code !== "string" || !entry.payment_code.trim()) {
      return malformed(operationId, "Booking payment_code is missing.");
    }
    if (typeof entry.payment_type !== "string" || !entry.payment_type.trim()) {
      return malformed(operationId, "Booking payment_type is missing.");
    }
    if (typeof entry.payment_method !== "string" || !entry.payment_method.trim()) {
      return malformed(operationId, "Booking payment_method is missing.");
    }
    if (typeof entry.status !== "string" || !PAYMENT_STATUS_SET.has(entry.status)) {
      return malformed(operationId, "Booking payment status is unrecognized.");
    }
    if (typeof entry.currency !== "string") {
      return malformed(operationId, "Booking payment currency is missing.");
    }
    const currency = entry.currency.trim().toUpperCase();
    if (!CURRENCY_CODE_RE.test(currency)) {
      return malformed(operationId, "Booking payment currency is invalid.");
    }
    const precision = getCurrencyFractionDigits(currency);
    const amount = parseExactCurrencyAmount(entry.amount, precision);
    if (!amount || amount.minorUnits < 0) {
      return malformed(operationId, "Booking payment amount is invalid.");
    }
    items.push({
      paymentCode: entry.payment_code.trim(),
      paymentType: entry.payment_type.trim(),
      paymentMethod: entry.payment_method.trim(),
      amount: amount.formatted,
      amountMinorUnits: amount.minorUnits,
      currency,
      precision,
      status: entry.status as PlayerPaymentStatus,
      paidAt: normalizeIsoTimestamp(entry.paid_at),
    });
  }
  return ok(items);
}

/**
 * Parses a single Laravel `BookingHistoryResource` object strictly.
 * - Accepts JSON numbers OR decimal strings for money fields at currency precision.
 * - Preserves real zero values (e.g. `paid_amount: 0`, `remaining_amount: 520`).
 * - Never subtracts deposit twice from remaining_amount.
 * - Strips/ignores `commission_amount` and raw payment payload details.
 */
export function parseBookingResource(
  data: unknown,
  operationId: "A46" | "A47" | "A48" | "A49"
): Result<PlayerBooking> {
  if (!isRecord(data)) {
    return malformed(operationId, "Booking record is malformed.");
  }
  if (typeof data.id !== "number" || !Number.isSafeInteger(data.id) || data.id <= 0) {
    return malformed(operationId, "Booking ID is missing or invalid.");
  }
  if (typeof data.booking_code !== "string" || !data.booking_code.trim()) {
    return malformed(operationId, "Booking code is missing.");
  }
  if (typeof data.status !== "string" || !BOOKING_STATUS_SET.has(data.status)) {
    return malformed(operationId, "Booking status is missing or unrecognized.");
  }
  const status = data.status as PlayerBookingStatus;

  if (!isRecord(data.venue) || typeof data.venue.id !== "number" || !Number.isSafeInteger(data.venue.id) || data.venue.id <= 0) {
    return malformed(operationId, "Booking venue details are missing.");
  }
  if (!isRecord(data.pitch) || typeof data.pitch.id !== "number" || !Number.isSafeInteger(data.pitch.id) || data.pitch.id <= 0) {
    return malformed(operationId, "Booking pitch details are missing.");
  }
  if (!isRecord(data.slot) || typeof data.slot.id !== "number" || !Number.isSafeInteger(data.slot.id) || data.slot.id <= 0) {
    return malformed(operationId, "Booking primary slot details are missing.");
  }

  if (typeof data.currency !== "string") {
    return malformed(operationId, "Booking currency is missing.");
  }
  const currency = data.currency.trim().toUpperCase();
  if (!CURRENCY_CODE_RE.test(currency)) {
    return malformed(operationId, "Booking currency code is invalid.");
  }
  const precision = getCurrencyFractionDigits(currency);

  const total = parseMoney(data.total_price, precision);
  const deposit = parseMoney(data.deposit_amount, precision);
  const paid = parseMoney(data.paid_amount, precision);
  const remaining = parseMoney(data.remaining_amount, precision);

  if (!total || !deposit || !paid || !remaining) {
    return malformed(operationId, "Booking monetary amounts are missing or invalid.");
  }
  if (total.minorUnits <= 0) {
    return malformed(operationId, "Booking total must be positive.");
  }
  if (deposit.minorUnits < 0 || deposit.minorUnits > total.minorUnits) {
    return malformed(operationId, "Booking deposit is outside the valid range.");
  }
  if (paid.minorUnits < 0 || remaining.minorUnits < 0) {
    return malformed(operationId, "Booking balance cannot be negative.");
  }
  if (paid.minorUnits > total.minorUnits) {
    return malformed(operationId, "Booking paid amount cannot exceed total.");
  }
  if (status === "cancelled") {
    // Laravel 1f2f1b3 releases remaining_amount to 0 on cancellation while keeping
    // the original total_price and actual paid_amount (refunds are separate records).
    if (remaining.minorUnits !== 0) {
      return malformed(operationId, "Cancelled booking remaining balance must be zero.");
    }
  } else if (paid.minorUnits + remaining.minorUnits !== total.minorUnits) {
    return malformed(operationId, "Booking paid and remaining amounts do not equal total.");
  }

  if (
    !Array.isArray(data.slot_ids) ||
    data.slot_ids.length === 0 ||
    typeof data.period_count !== "number" ||
    !Number.isSafeInteger(data.period_count) ||
    data.period_count !== data.slot_ids.length ||
    typeof data.duration_minutes !== "number" ||
    !Number.isSafeInteger(data.duration_minutes) ||
    data.duration_minutes <= 0 ||
    !Array.isArray(data.slots) ||
    data.slots.length !== data.slot_ids.length
  ) {
    return malformed(operationId, "Booking period metadata is incomplete or inconsistent.");
  }

  const slotIds: number[] = [];
  const seenIds = new Set<number>();
  const slots: PlayerBookingPeriodItem[] = [];
  let sumPricesMinor = 0;
  let sumDurationMinutes = 0;

  for (let i = 0; i < data.slot_ids.length; i++) {
    const expectedId = data.slot_ids[i];
    if (typeof expectedId !== "number" || !Number.isSafeInteger(expectedId) || expectedId <= 0 || seenIds.has(expectedId)) {
      return malformed(operationId, "Booking slot_ids contains an invalid or duplicate identifier.");
    }
    seenIds.add(expectedId);

    const rawItem = data.slots[i];
    if (!isRecord(rawItem) || rawItem.id !== expectedId) {
      return malformed(operationId, "Booking slot item order or identifier mismatch.");
    }
    if (typeof rawItem.date !== "string" || !ISO_DATE_RE.test(rawItem.date.trim())) {
      return malformed(operationId, "Booking slot item date is invalid.");
    }
    const startTime = normalizeClockHm(rawItem.start_time);
    const endTime = normalizeClockHm(rawItem.end_time);
    if (!startTime || !endTime) {
      return malformed(operationId, "Booking slot item times are invalid.");
    }
    if (
      typeof rawItem.duration_minutes !== "number" ||
      !Number.isSafeInteger(rawItem.duration_minutes) ||
      rawItem.duration_minutes <= 0
    ) {
      return malformed(operationId, "Booking slot item duration is invalid.");
    }
    const itemPrice = parseMoney(rawItem.price, precision);
    if (!itemPrice) {
      return malformed(operationId, "Booking slot item price is invalid.");
    }

    sumPricesMinor += itemPrice.minorUnits;
    sumDurationMinutes += rawItem.duration_minutes;
    slotIds.push(expectedId);
    slots.push({
      id: expectedId,
      operatingDate: rawItem.date.trim(),
      startTime,
      endTime,
      durationMinutes: rawItem.duration_minutes,
      price: itemPrice.formatted,
      priceMinorUnits: itemPrice.minorUnits,
    });
  }

  if (slotIds[0] !== data.slot.id) {
    return malformed(operationId, "Booking primary slot does not match first period.");
  }
  if (sumDurationMinutes !== data.duration_minutes) {
    return malformed(operationId, "Booking total duration does not equal period sum.");
  }
  if (sumPricesMinor !== total.minorUnits) {
    return malformed(operationId, "Booking item prices do not equal total price.");
  }

  const paymentsRes = parsePaymentSummaries(data.payments, operationId);
  if (!paymentsRes.ok) {
    return paymentsRes;
  }

  return ok({
    id: data.id,
    bookingCode: data.booking_code.trim(),
    bookingType: typeof data.booking_type === "string" ? data.booking_type : "online",
    status,
    venue: {
      id: data.venue.id,
      name: typeof data.venue.name === "string" ? data.venue.name : null,
      city: typeof data.venue.city === "string" ? data.venue.city : null,
    },
    pitch: {
      id: data.pitch.id,
      name: typeof data.pitch.name === "string" ? data.pitch.name : null,
    },
    slot: {
      id: data.slot.id,
      operatingDate: typeof data.slot.date === "string" ? data.slot.date.trim() : null,
      startTime: normalizeClockHm(data.slot.start_time),
      endTime: normalizeClockHm(data.slot.end_time),
      timezone: typeof data.slot.timezone === "string" ? data.slot.timezone.trim() : null,
    },
    slotIds,
    periodCount: data.period_count,
    durationMinutes: data.duration_minutes,
    slots,
    currency,
    precision,
    totalPrice: total.formatted,
    depositAmount: deposit.formatted,
    paidAmount: paid.formatted,
    remainingAmount: remaining.formatted,
    totalMinorUnits: total.minorUnits,
    depositMinorUnits: deposit.minorUnits,
    paidMinorUnits: paid.minorUnits,
    remainingMinorUnits: remaining.minorUnits,
    lockedUntil: status === "pending_payment" ? normalizeIsoTimestamp(data.locked_until) : null,
    payments: paymentsRes.data,
    createdAt: normalizeIsoTimestamp(data.created_at),
    cancelledAt: normalizeIsoTimestamp(data.cancelled_at),
  });
}

export function parseBookingEnvelope(
  body: unknown,
  operationId: "A46" | "A48"
): Result<PlayerBooking> {
  if (!isRecord(body) || body.success !== true || !isRecord(body.data)) {
    return malformed(operationId, "Unexpected booking response envelope.");
  }
  return parseBookingResource(body.data, operationId);
}

export function parseBookingsListEnvelope(body: unknown): Result<PlayerBookingsPage> {
  if (!isRecord(body) || body.success !== true || !Array.isArray(body.data)) {
    return malformed("A47", "Unexpected bookings list response envelope.");
  }
  const items: PlayerBooking[] = [];
  for (const raw of body.data) {
    const parsed = parseBookingResource(raw, "A47");
    if (!parsed.ok) {
      return parsed;
    }
    items.push(parsed.data);
  }
  const meta = isRecord(body.meta) ? body.meta : {};
  const currentPage =
    typeof meta.current_page === "number" && Number.isSafeInteger(meta.current_page) && meta.current_page > 0
      ? meta.current_page
      : 1;
  const perPage =
    typeof meta.per_page === "number" && Number.isSafeInteger(meta.per_page) && meta.per_page > 0
      ? meta.per_page
      : 15;
  const total =
    typeof meta.total === "number" && Number.isSafeInteger(meta.total) && meta.total >= 0
      ? meta.total
      : items.length;
  const lastPage =
    typeof meta.last_page === "number" && Number.isSafeInteger(meta.last_page) && meta.last_page > 0
      ? meta.last_page
      : 1;
  return ok({ items, currentPage, perPage, total, lastPage });
}

/**
 * Compares an actually created booking against the quote the player reviewed.
 * Remember Laravel 1f2f1b3 has NO atomic quote-version guard, so we surface
 * mismatches explicitly instead of auto-creating a replacement.
 */
export function compareBookingToReviewedQuote(
  booking: PlayerBooking,
  quote: Pick<
    PlayerSlotQuote,
    | "slotIds"
    | "periodCount"
    | "durationMinutes"
    | "currency"
    | "totalMinorUnits"
    | "depositMinorUnits"
    | "slots"
  >,
  expectedPitchId: number
): BookingQuoteMismatchField[] {
  return compareBookingAgainstQuote(booking, quote, expectedPitchId);
}

export interface ExpectedHoldPeriod {
  readonly id: number;
  readonly operatingDate: string;
  readonly startTime: string;
  readonly endTime: string;
  readonly durationMinutes: number;
}

export type HoldReconciliationResult =
  | { readonly status: "unique"; readonly booking: PlayerBooking }
  | { readonly status: "ambiguous" }
  | { readonly status: "not_found" };

/**
 * Safely reconciles an ambiguous checkout POST against user-scoped recent bookings.
 * Matches ONLY pending_payment holds on the exact pitch, ordered slot IDs, optional
 * exact slot dates/times/durations, and recent creation window around `attemptStartedAtMs`.
 */
export function findUniqueMatchingHold(
  bookings: readonly PlayerBooking[],
  criteria: {
    readonly pitchId: number;
    readonly orderedSlotIds: readonly number[];
    readonly expectedSlots?: readonly ExpectedHoldPeriod[];
    readonly attemptStartedAtMs: number;
  }
): HoldReconciliationResult {
  const minCreatedMs = criteria.attemptStartedAtMs - 60_000;
  const maxCreatedMs = criteria.attemptStartedAtMs + 10 * 60_000;
  const matches = bookings.filter((b) => {
    if (b.status !== "pending_payment") return false;
    if (b.pitch.id !== criteria.pitchId) return false;
    if (
      b.slotIds.length !== criteria.orderedSlotIds.length ||
      b.slotIds.some((id, idx) => id !== criteria.orderedSlotIds[idx])
    ) {
      return false;
    }
    if (criteria.expectedSlots) {
      if (b.slots.length !== criteria.expectedSlots.length) return false;
      const allMatch = criteria.expectedSlots.every((exp, idx) => {
        const bs = b.slots[idx];
        return (
          bs &&
          bs.id === exp.id &&
          bs.operatingDate === exp.operatingDate &&
          bs.startTime.slice(0, 5) === exp.startTime.slice(0, 5) &&
          bs.endTime.slice(0, 5) === exp.endTime.slice(0, 5) &&
          bs.durationMinutes === exp.durationMinutes
        );
      });
      if (!allMatch) return false;
    }
    if (!b.createdAt) return false;
    const createdMs = Date.parse(b.createdAt);
    return Number.isFinite(createdMs) && createdMs >= minCreatedMs && createdMs <= maxCreatedMs;
  });

  if (matches.length === 1) {
    return { status: "unique", booking: matches[0] };
  }
  if (matches.length > 1) {
    return { status: "ambiguous" };
  }
  return { status: "not_found" };
}

/**
 * Server-only adapter for A46 (`POST /api/v1/player/slots/{slot}/checkout`).
 * Sends strictly `{"slot_ids": orderedIds}` (never deposit, payment, recurring, or user info).
 */
export async function fetchCreateCheckout(
  slotIds: readonly number[],
  authToken: string,
  options?: TransportOptions
): Promise<Result<PlayerBooking>> {
  assertServerOnly("src/features/checkout/adapters/booking-adapter.ts");

  if (!authToken || !authToken.trim()) {
    return err(
      createApiError({
        code: "unauthorized",
        status: 401,
        message: "Active player authentication is required.",
        operationId: "A46",
      })
    );
  }

  if (slotIds.length === 0) {
    return err(
      createApiError({
        code: "invalid_request",
        message: "At least one period is required.",
        operationId: "A46",
      })
    );
  }

  const selectionRes = validateQuoteSlotSelection(slotIds[0], slotIds);
  if (!selectionRes.ok) {
    return selectionRes;
  }
  const orderedIds = selectionRes.data;

  const res = await executeApiOperation(
    {
      operationId: "A46",
      pathParams: { slot: orderedIds[0] },
      body: {
        json: orderedIds.length > 1 ? { slot_ids: [...orderedIds] } : { slot_ids: [orderedIds[0]] },
      },
    },
    {
      ...options,
      authToken,
    }
  );

  if (!res.ok) {
    return res;
  }

  return parseBookingEnvelope(res.data.body, "A46");
}

/**
 * Server-only adapter for A48 (`GET /api/v1/player/bookings/{booking}`).
 */
export async function fetchPlayerBookingDetail(
  bookingId: number,
  authToken: string,
  options?: TransportOptions
): Promise<Result<PlayerBooking>> {
  assertServerOnly("src/features/checkout/adapters/booking-adapter.ts");

  if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
    return err(
      createApiError({
        code: "invalid_request",
        message: "Invalid booking identifier.",
        operationId: "A48",
      })
    );
  }
  if (!authToken || !authToken.trim()) {
    return err(
      createApiError({
        code: "unauthorized",
        status: 401,
        message: "Active player authentication is required.",
        operationId: "A48",
      })
    );
  }

  const res = await executeApiOperation(
    {
      operationId: "A48",
      pathParams: { booking: bookingId },
    },
    {
      ...options,
      authToken,
    }
  );

  if (!res.ok) {
    return res;
  }

  const parsed = parseBookingEnvelope(res.data.body, "A48");
  if (!parsed.ok) return parsed;
  if (parsed.data.id !== bookingId) {
    return malformed("A48", "Returned booking identifier did not match request.");
  }
  return parsed;
}

/**
 * Server-only adapter for A47 (`GET /api/v1/player/bookings`).
 */
export async function fetchPlayerBookingsPage(
  authToken: string,
  options?: TransportOptions & {
    readonly page?: number;
    readonly perPage?: number;
  }
): Promise<Result<PlayerBookingsPage>> {
  assertServerOnly("src/features/checkout/adapters/booking-adapter.ts");

  if (!authToken || !authToken.trim()) {
    return err(
      createApiError({
        code: "unauthorized",
        status: 401,
        message: "Active player authentication is required.",
        operationId: "A47",
      })
    );
  }

  const page =
    options?.page && Number.isSafeInteger(options.page) && options.page > 0
      ? options.page
      : 1;
  const perPage =
    options?.perPage && Number.isSafeInteger(options.perPage) && options.perPage >= 1 && options.perPage <= 50
      ? options.perPage
      : 15;

  const res = await executeApiOperation(
    {
      operationId: "A47",
      pathParams: undefined,
      query: { page, per_page: perPage },
    },
    {
      ...options,
      authToken,
    }
  );

  if (!res.ok) {
    return res;
  }

  return parseBookingsListEnvelope(res.data.body);
}
