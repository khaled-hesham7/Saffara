import { parseExactDecimalInput } from "@/lib/money";
import { createApiError, err, ok, type Result } from "@/lib/results";
import { assertServerOnly } from "@/server/assert-server";
import { executeApiOperation, type TransportOptions } from "@/server/transport";

/**
 * Matches Laravel 2eaaed5 `config/venue_markets.php` fractional digit precision.
 */
const THREE_DECIMAL_CURRENCIES = new Set(["KWD", "BHD", "OMR", "JOD", "TND"]);
const CURRENCY_CODE_RE = /^[A-Z]{3}$/;

export function getCurrencyPrecision(currency: string): number {
  return THREE_DECIMAL_CURRENCIES.has(currency.trim().toUpperCase()) ? 3 : 2;
}

export interface PlayerSlotQuote {
  readonly slotId: number;
  readonly currency: string;
  readonly precision: number;
  /** Exact decimal string from server (e.g. "260.00"). */
  readonly totalPrice: string;
  /** Exact decimal string due at booking (e.g. "50.00"). */
  readonly depositAmount: string;
  /** Exact decimal string remaining after booking deposit (e.g. "210.00" or "0.00"). */
  readonly remainingAmount: string;
  readonly totalMinorUnits: number;
  readonly depositMinorUnits: number;
  readonly remainingMinorUnits: number;
  readonly isFullPaymentDue: boolean;
  /** Non-negative integer hours before start (0 is valid). */
  readonly cancellationDeadlineHours: number;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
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
 * Formats exact integer minor units with fixed currency decimal places (e.g. "260.00").
 */
export function formatFixedMinorUnits(minorUnits: number, precision: number): string {
  const scale = 10 ** precision;
  const safe = Math.abs(Math.trunc(minorUnits));
  const whole = Math.floor(safe / scale);
  const frac = String(safe % scale).padStart(precision, "0");
  return `${whole}.${frac}`;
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
 * Validates and normalizes `GET /api/v1/player/slots/{slot}/quote` strictly:
 * - Confirms `success === true` and matching `slot_id`.
 * - Parses exact minor units at the currency's supported precision (zero floats).
 * - Enforces total > 0, 0 < due <= total, remaining >= 0, due + remaining === total.
 * - Accepts zero remaining balance (full payment) and zero cancellation hours.
 * - Strips/never exposes `commission_amount` or unknown upstream fields.
 */
export function parseSlotQuoteResponse(
  body: unknown,
  expectedSlotId: number
): Result<PlayerSlotQuote> {
  if (!Number.isSafeInteger(expectedSlotId) || expectedSlotId <= 0) {
    return err(
      createApiError({
        code: "invalid_request",
        message: "Invalid slot identifier.",
        operationId: "A45",
      })
    );
  }

  if (!isRecord(body) || body.success !== true || !isRecord(body.data)) {
    return malformed("Unexpected quote response envelope.");
  }

  const data = body.data;
  if (
    typeof data.slot_id !== "number" ||
    !Number.isSafeInteger(data.slot_id) ||
    data.slot_id !== expectedSlotId
  ) {
    return malformed("Quote slot identifier did not match the requested period.");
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

  return ok({
    slotId: expectedSlotId,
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
 * Requires a verified active-player bearer token (never a restricted checkout token).
 */
export async function fetchSlotQuote(
  slotId: number,
  authToken: string,
  options?: TransportOptions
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

  const res = await executeApiOperation(
    {
      operationId: "A45",
      pathParams: { slot: slotId },
    },
    {
      ...options,
      authToken,
    }
  );

  if (!res.ok) {
    return res;
  }

  return parseSlotQuoteResponse(res.data.body, slotId);
}
