import { getCurrencyFractionDigits } from "@/lib/format";
import { parseExactDecimalInput } from "@/lib/money";
import { createApiError, err, ok, type Result } from "@/lib/results";
import { assertServerOnly } from "@/server/assert-server";
import { executeApiOperation, type TransportOptions } from "@/server/transport";

const CURRENCY_CODE_RE = /^[A-Z]{3}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK_HM_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

/** Matches Laravel `BookingSelection::rules()` upper bound. */
export const MAX_GROUPED_QUOTE_SLOTS = 1440;

export function getCurrencyPrecision(currency: string): number {
  return getCurrencyFractionDigits(currency);
}

export interface ExpectedQuoteSlot {
  readonly id: number;
  readonly operatingDate: string;
  readonly startTime: string;
  readonly endTime: string;
  readonly durationMinutes?: number;
}

export interface PlayerSlotQuoteItem {
  readonly id: number;
  readonly operatingDate: string;
  readonly startTime: string; // normalized "HH:mm"
  readonly endTime: string;   // normalized "HH:mm"
  readonly durationMinutes: number;
  readonly price: string;     // exact fixed decimal string
  readonly priceMinorUnits: number;
}

export interface PlayerSlotQuote {
  /** First period in operating order (canonical anchor returned by server). */
  readonly slotId: number;
  /** Exact ordered operating-day slot IDs covered by this quote. */
  readonly slotIds: readonly number[];
  readonly periodCount: number;
  /** Total duration in minutes across all periods (null only for legacy 1-slot responses). */
  readonly durationMinutes: number | null;
  /** Per-period breakdown when returned by the grouped 1f2f1b3 contract. */
  readonly slots: readonly PlayerSlotQuoteItem[] | null;
  readonly hasGroupedBreakdown: boolean;
  readonly currency: string;
  readonly precision: number;
  /** Exact decimal string from server (e.g. "520.00" or "12.345"). */
  readonly totalPrice: string;
  /** Exact decimal string due at booking (e.g. "100.00"). */
  readonly depositAmount: string;
  /** Exact decimal string remaining after booking deposit (e.g. "420.00" or "0.00"). */
  readonly remainingAmount: string;
  readonly totalMinorUnits: number;
  readonly depositMinorUnits: number;
  readonly remainingMinorUnits: number;
  readonly isFullPaymentDue: boolean;
  /** Non-negative integer hours before start (0 is valid). */
  readonly cancellationDeadlineHours: number;
}

export interface ParseQuoteOptions {
  /** Full expected ordered slot IDs (operating order, including anchor as first element). */
  readonly expectedSlotIds?: readonly number[];
  /** Optional detailed slot expectations for strict period-by-period verification. */
  readonly expectedSlots?: readonly ExpectedQuoteSlot[];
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

function parseQuoteAmount(
  raw: unknown,
  precision: number
): { readonly normalized: string; readonly minorUnits: number } | null {
  let str: string | null = null;
  if (typeof raw === "string") {
    str = raw.trim();
  } else if (typeof raw === "number" && Number.isFinite(raw)) {
    str = String(raw);
  }
  if (!str) return null;
  const parsed = parseExactDecimalInput(str, {
    maxDecimals: precision,
    allowNegative: false,
  });
  if (parsed.status !== "valid") {
    return null;
  }
  return {
    normalized: parsed.normalized,
    minorUnits: parsed.minorUnits,
  };
}

/**
 * Formats exact integer minor units with fixed currency decimal places (e.g. "260.00" or "12.345").
 */
export function formatFixedMinorUnits(minorUnits: number, precision: number): string {
  const scale = 10 ** precision;
  const safe = Math.abs(Math.trunc(minorUnits));
  const whole = Math.floor(safe / scale);
  const frac = String(safe % scale).padStart(precision, "0");
  return `${whole}.${frac}`;
}

export function validateQuoteSlotSelection(
  anchorSlotId: number,
  slotIds?: readonly number[]
): Result<readonly number[]> {
  if (!Number.isSafeInteger(anchorSlotId) || anchorSlotId <= 0) {
    return err(
      createApiError({
        code: "invalid_request",
        message: "Invalid slot identifier.",
        operationId: "A45",
      })
    );
  }

  if (slotIds === undefined) {
    return ok([anchorSlotId]);
  }

  if (
    !Array.isArray(slotIds) ||
    slotIds.length === 0 ||
    slotIds.length > MAX_GROUPED_QUOTE_SLOTS
  ) {
    return err(
      createApiError({
        code: "invalid_request",
        message: "Invalid slot selection list.",
        operationId: "A45",
      })
    );
  }

  const seen = new Set<number>();
  for (const id of slotIds) {
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) {
      return err(
        createApiError({
          code: "invalid_request",
          message: "Selection contains an invalid slot identifier.",
          operationId: "A45",
        })
      );
    }
    if (seen.has(id)) {
      return err(
        createApiError({
          code: "invalid_request",
          message: "Selection contains duplicate slot identifiers.",
          operationId: "A45",
        })
      );
    }
    seen.add(id);
  }

  if (!seen.has(anchorSlotId)) {
    return err(
      createApiError({
        code: "invalid_request",
        message: "Selection must include the anchor period.",
        operationId: "A45",
      })
    );
  }

  if (slotIds[0] !== anchorSlotId) {
    return err(
      createApiError({
        code: "invalid_request",
        message: "The first period in operating order must be the anchor.",
        operationId: "A45",
      })
    );
  }

  return ok([...slotIds]);
}

function malformed(message: string): Result<never> {
  return err(
    createApiError({
      code: "invalid_response",
      message,
      operationId: "A45",
      retryable: false,
    })
  );
}

/**
 * Validates and normalizes `GET /api/v1/player/slots/{slot}/quote` strictly
 * for both single-period (legacy `2eaaed5` & `1f2f1b3`) and grouped consecutive
 * periods (`1f2f1b3`).
 *
 * - For multi-period requests, rejects any response missing grouped fields
 *   (e.g. an older backend silently ignoring `slot_ids[]`), partial, duplicate,
 *   reordered, or mismatched period responses — even on HTTP 200.
 * - Verifies exact minor-unit sums: sum(slots[].price) === total_price,
 *   sum(slots[].duration_minutes) === duration_minutes, and
 *   deposit_amount + remaining_amount === total_price.
 * - Strips/never exposes `commission_amount` or unknown upstream fields.
 */
export function parseSlotQuoteResponse(
  body: unknown,
  expectedSlotId: number,
  options?: ParseQuoteOptions
): Result<PlayerSlotQuote> {
  const expectedIdsRes = validateQuoteSlotSelection(
    expectedSlotId,
    options?.expectedSlotIds
  );
  if (!expectedIdsRes.ok) {
    return expectedIdsRes;
  }
  const expectedIds = expectedIdsRes.data;
  const isMultiPeriod = expectedIds.length > 1;

  if (!isRecord(body) || body.success !== true || !isRecord(body.data)) {
    return malformed("Unexpected quote response envelope.");
  }

  const data = body.data;
  if (
    typeof data.slot_id !== "number" ||
    !Number.isSafeInteger(data.slot_id) ||
    data.slot_id !== expectedIds[0]
  ) {
    return malformed("Quote slot identifier did not match the first operating period.");
  }

  if (typeof data.currency !== "string") {
    return malformed("Quote currency is missing.");
  }
  const currency = data.currency.trim().toUpperCase();
  if (!CURRENCY_CODE_RE.test(currency)) {
    return malformed("Quote currency code is invalid.");
  }
  const precision = getCurrencyPrecision(currency);

  const total = parseQuoteAmount(data.total_price, precision);
  const deposit = parseQuoteAmount(data.deposit_amount, precision);
  const remaining = parseQuoteAmount(data.remaining_amount, precision);

  if (!total || !deposit || !remaining) {
    return malformed("Quote monetary amounts are missing or invalid.");
  }

  if (total.minorUnits <= 0) {
    return malformed("Quote total must be positive.");
  }
  if (deposit.minorUnits <= 0 || deposit.minorUnits > total.minorUnits) {
    return malformed("Quote amount due is outside the valid range.");
  }
  if (remaining.minorUnits < 0) {
    return malformed("Quote remaining balance cannot be negative.");
  }
  if (deposit.minorUnits + remaining.minorUnits !== total.minorUnits) {
    return malformed("Quote amounts are inconsistent.");
  }

  if (
    typeof data.cancellation_deadline_hours !== "number" ||
    !Number.isSafeInteger(data.cancellation_deadline_hours) ||
    data.cancellation_deadline_hours < 0
  ) {
    return malformed("Quote cancellation deadline hours are missing or invalid.");
  }

  const hasAnyGroupedField =
    data.slot_ids !== undefined ||
    data.period_count !== undefined ||
    data.duration_minutes !== undefined ||
    data.slots !== undefined;

  if (!hasAnyGroupedField) {
    if (isMultiPeriod) {
      return malformed(
        "Server returned a legacy single-period quote for a multi-period request."
      );
    }
    return ok({
      slotId: expectedIds[0],
      slotIds: [expectedIds[0]],
      periodCount: 1,
      durationMinutes: null,
      slots: null,
      hasGroupedBreakdown: false,
      currency,
      precision,
      totalPrice: formatFixedMinorUnits(total.minorUnits, precision),
      depositAmount: formatFixedMinorUnits(deposit.minorUnits, precision),
      remainingAmount: formatFixedMinorUnits(remaining.minorUnits, precision),
      totalMinorUnits: total.minorUnits,
      depositMinorUnits: deposit.minorUnits,
      remainingMinorUnits: remaining.minorUnits,
      isFullPaymentDue: remaining.minorUnits === 0,
      cancellationDeadlineHours: data.cancellation_deadline_hours,
    });
  }

  // Grouped contract (1f2f1b3): ALL grouped fields must be present and strictly match.
  if (
    !Array.isArray(data.slot_ids) ||
    typeof data.period_count !== "number" ||
    !Number.isSafeInteger(data.period_count) ||
    typeof data.duration_minutes !== "number" ||
    !Number.isSafeInteger(data.duration_minutes) ||
    data.duration_minutes <= 0 ||
    !Array.isArray(data.slots)
  ) {
    return malformed("Grouped quote metadata is incomplete or invalid.");
  }

  if (data.period_count !== expectedIds.length) {
    return malformed("Quote period count did not match the requested selection.");
  }
  if (
    data.slot_ids.length !== expectedIds.length ||
    data.slots.length !== expectedIds.length
  ) {
    return malformed("Quote period list length did not match the requested selection.");
  }

  for (let i = 0; i < expectedIds.length; i++) {
    if (data.slot_ids[i] !== expectedIds[i]) {
      return malformed("Quote slot_ids did not match the exact expected operating order.");
    }
  }

  const normalizedSlots: PlayerSlotQuoteItem[] = [];
  let sumPricesMinor = 0;
  let sumDurationMinutes = 0;
  let sharedOperatingDate: string | null = null;
  const expectedSlotsByIndex = options?.expectedSlots;

  for (let i = 0; i < expectedIds.length; i++) {
    const rawItem = data.slots[i];
    if (!isRecord(rawItem)) {
      return malformed("Quote slot item is malformed.");
    }
    if (rawItem.id !== expectedIds[i]) {
      return malformed("Quote slot item order or identifier did not match.");
    }
    if (typeof rawItem.date !== "string" || !ISO_DATE_RE.test(rawItem.date.trim())) {
      return malformed("Quote slot item operating date is invalid.");
    }
    const opDate = rawItem.date.trim();
    if (sharedOperatingDate === null) {
      sharedOperatingDate = opDate;
    } else if (sharedOperatingDate !== opDate) {
      return malformed("Quote slot items must belong to the same operating date.");
    }

    const startTime = normalizeClockHm(rawItem.start_time);
    const endTime = normalizeClockHm(rawItem.end_time);
    if (!startTime || !endTime) {
      return malformed("Quote slot item clock times are invalid.");
    }

    if (
      typeof rawItem.duration_minutes !== "number" ||
      !Number.isSafeInteger(rawItem.duration_minutes) ||
      rawItem.duration_minutes <= 0
    ) {
      return malformed("Quote slot item duration is invalid.");
    }

    const itemPrice = parseQuoteAmount(rawItem.price, precision);
    if (!itemPrice) {
      return malformed("Quote slot item price is invalid.");
    }

    if (expectedSlotsByIndex) {
      const exp = expectedSlotsByIndex[i];
      if (!exp) {
        return malformed("Unexpected extra slot item in quote response.");
      }
      const expStart = normalizeClockHm(exp.startTime);
      const expEnd = normalizeClockHm(exp.endTime);
      if (
        exp.id !== rawItem.id ||
        exp.operatingDate !== opDate ||
        expStart !== startTime ||
        expEnd !== endTime ||
        (exp.durationMinutes !== undefined &&
          exp.durationMinutes !== rawItem.duration_minutes)
      ) {
        return malformed("Quote slot item did not match the verified schedule period.");
      }
    }

    sumPricesMinor += itemPrice.minorUnits;
    sumDurationMinutes += rawItem.duration_minutes;
    normalizedSlots.push({
      id: expectedIds[i],
      operatingDate: opDate,
      startTime,
      endTime,
      durationMinutes: rawItem.duration_minutes,
      price: formatFixedMinorUnits(itemPrice.minorUnits, precision),
      priceMinorUnits: itemPrice.minorUnits,
    });
  }

  if (sumDurationMinutes !== data.duration_minutes) {
    return malformed("Quote total duration did not equal the sum of period durations.");
  }
  if (sumPricesMinor !== total.minorUnits) {
    return malformed("Quote item prices did not equal the total price.");
  }

  return ok({
    slotId: expectedIds[0],
    slotIds: [...expectedIds],
    periodCount: expectedIds.length,
    durationMinutes: data.duration_minutes,
    slots: normalizedSlots,
    hasGroupedBreakdown: true,
    currency,
    precision,
    totalPrice: formatFixedMinorUnits(total.minorUnits, precision),
    depositAmount: formatFixedMinorUnits(deposit.minorUnits, precision),
    remainingAmount: formatFixedMinorUnits(remaining.minorUnits, precision),
    totalMinorUnits: total.minorUnits,
    depositMinorUnits: deposit.minorUnits,
    remainingMinorUnits: remaining.minorUnits,
    isFullPaymentDue: remaining.minorUnits === 0,
    cancellationDeadlineHours: data.cancellation_deadline_hours,
  });
}

/**
 * Server-only adapter for A45 (`GET /api/v1/player/slots/{slot}/quote`).
 * Sends one grouped GET with `slot_ids[]` when multiple consecutive periods are requested.
 * Requires a verified active-player bearer token (never a restricted checkout token).
 */
export async function fetchSlotQuote(
  slotId: number,
  authToken: string,
  options?: TransportOptions & ParseQuoteOptions
): Promise<Result<PlayerSlotQuote>> {
  assertServerOnly("src/features/checkout/adapters/quote-adapter.ts");

  if (!authToken || !authToken.trim()) {
    return err(
      createApiError({
        code: "unauthorized",
        status: 401,
        message: "Active player authentication is required.",
        operationId: "A45",
      })
    );
  }

  const selectionRes = validateQuoteSlotSelection(slotId, options?.expectedSlotIds);
  if (!selectionRes.ok) {
    return selectionRes;
  }
  const slotIds = selectionRes.data;

  const res = await executeApiOperation(
    {
      operationId: "A45",
      pathParams: { slot: slotIds[0] },
      query: slotIds.length > 1 ? { "slot_ids[]": slotIds } : undefined,
    },
    {
      ...options,
      authToken,
    }
  );

  if (!res.ok) {
    return res;
  }

  return parseSlotQuoteResponse(res.data.body, slotIds[0], {
    expectedSlotIds: slotIds,
    expectedSlots: options?.expectedSlots,
  });
}
