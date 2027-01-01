import { getCurrencyFractionDigits } from "@/lib/format";
import { parseExactDecimalInput } from "@/lib/money";
import { createApiError, err, ok, type Result } from "@/lib/results";
import { assertServerOnly } from "@/server/assert-server";
import { executeApiOperation, type TransportOptions } from "@/server/transport";
import {
  isSupportedTransferMethod,
  normalizeTransactionReference,
  type SupportedTransferMethod,
} from "../payment-types";
import {
  parseBookingResource,
  type PlayerBooking,
  type PlayerPaymentStatus,
} from "./booking-adapter";
import { formatFixedMinorUnits } from "./quote-adapter";

const CURRENCY_CODE_RE = /^[A-Z]{3}$/;
const PAYMENT_STATUS_SET = new Set<string>(["pending", "completed", "failed"]);

export interface SubmittedPaymentClaim {
  readonly paymentCode: string;
  readonly amount: string;
  readonly amountMinorUnits: number;
  readonly currency: string;
  readonly precision: number;
  readonly status: PlayerPaymentStatus;
  readonly booking: PlayerBooking;
  /** True when the upstream returned HTTP 201 (newly created claim); false on HTTP 200 idempotent replay. */
  readonly wasCreated: boolean;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function malformed(message: string): Result<never> {
  return err(
    createApiError({
      code: "invalid_response",
      message,
      operationId: "A49",
      retryable: false,
    })
  );
}

/**
 * Strictly parses the Laravel `POST /api/v1/player/bookings/{booking}/payment` envelope.
 * Never infers that a missing nested `booking.payments` means no prior claim exists.
 */
export function parsePaymentClaimEnvelope(
  body: unknown,
  expectedBookingId: number,
  httpStatus: number
): Result<SubmittedPaymentClaim> {
  if (!isRecord(body) || body.success !== true || !isRecord(body.data)) {
    return malformed("Unexpected payment submission response envelope.");
  }
  const d = body.data;
  if (typeof d.payment_code !== "string" || !d.payment_code.trim()) {
    return malformed("Payment claim code is missing.");
  }
  if (typeof d.currency !== "string") {
    return malformed("Payment claim currency is missing.");
  }
  const currency = d.currency.trim().toUpperCase();
  if (!CURRENCY_CODE_RE.test(currency)) {
    return malformed("Payment claim currency is invalid.");
  }
  if (typeof d.status !== "string" || !PAYMENT_STATUS_SET.has(d.status)) {
    return malformed("Payment claim status is missing or unrecognized.");
  }

  const precision = getCurrencyFractionDigits(currency);
  let amountStr: string | null = null;
  if (typeof d.amount === "string") {
    amountStr = d.amount.trim();
  } else if (typeof d.amount === "number" && Number.isFinite(d.amount)) {
    amountStr = d.amount.toFixed(precision);
  }
  if (!amountStr) {
    return malformed("Payment claim amount is missing.");
  }
  // Laravel Payment::$casts['amount'] = 'decimal:3' emits e.g. "100.000" even for 2-decimal EGP.
  // Allow trailing zeros beyond currency precision, but strictly reject non-zero sub-unit digits.
  const dotMatch = amountStr.match(/^(\d+)\.(\d+)$/);
  if (dotMatch && dotMatch[2].length > precision) {
    const extra = dotMatch[2].slice(precision);
    if (!/^0+$/.test(extra)) {
      return malformed("Payment claim amount exceeds currency precision.");
    }
    amountStr = `${dotMatch[1]}.${dotMatch[2].slice(0, precision)}`;
  }
  const parsedAmount = parseExactDecimalInput(amountStr, {
    maxDecimals: precision,
    allowNegative: false,
  });
  if (parsedAmount.status !== "valid" || parsedAmount.minorUnits <= 0) {
    return malformed("Payment claim amount is invalid.");
  }

  const bookingRes = parseBookingResource(d.booking, "A49");
  if (!bookingRes.ok) {
    return bookingRes;
  }
  if (bookingRes.data.id !== expectedBookingId) {
    return malformed("Returned booking identifier did not match submitted booking.");
  }
  if (bookingRes.data.currency !== currency) {
    return malformed("Payment claim currency did not match booking currency.");
  }

  return ok({
    paymentCode: d.payment_code.trim(),
    amount: formatFixedMinorUnits(parsedAmount.minorUnits, precision),
    amountMinorUnits: parsedAmount.minorUnits,
    currency,
    precision,
    status: d.status as PlayerPaymentStatus,
    booking: bookingRes.data,
    wasCreated: httpStatus === 201,
  });
}

export interface SubmitPaymentRequest {
  readonly bookingId: number;
  readonly paymentMethod: SupportedTransferMethod;
  readonly transactionId: string;
}

/**
 * Server-only adapter for A49 (`POST /api/v1/player/bookings/{booking}/payment`).
 * Sends strictly `{"payment_method", "transaction_id"}` — never amount, file, user, or status.
 * Strictly non-retryable and never logs `transaction_id`.
 */
export async function fetchSubmitPaymentReference(
  input: SubmitPaymentRequest,
  authToken: string,
  options?: TransportOptions
): Promise<Result<SubmittedPaymentClaim>> {
  assertServerOnly("src/features/checkout/adapters/payment-adapter.ts");

  if (!authToken || !authToken.trim()) {
    return err(
      createApiError({
        code: "unauthorized",
        status: 401,
        message: "Active player authentication is required.",
        operationId: "A49",
      })
    );
  }
  if (!Number.isSafeInteger(input.bookingId) || input.bookingId <= 0) {
    return err(
      createApiError({
        code: "invalid_request",
        message: "Invalid booking identifier.",
        operationId: "A49",
      })
    );
  }
  if (!isSupportedTransferMethod(input.paymentMethod)) {
    return err(
      createApiError({
        code: "invalid_request",
        message: "Unsupported transfer payment method.",
        operationId: "A49",
      })
    );
  }
  const refCheck = normalizeTransactionReference(input.transactionId);
  if (!refCheck.ok) {
    return err(
      createApiError({
        code: "validation_error",
        status: 422,
        message: "Invalid transfer reference.",
        operationId: "A49",
      })
    );
  }

  const res = await executeApiOperation(
    {
      operationId: "A49",
      pathParams: { booking: input.bookingId },
      body: {
        json: {
          payment_method: input.paymentMethod,
          transaction_id: refCheck.value,
        },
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

  return parsePaymentClaimEnvelope(res.data.body, input.bookingId, res.data.status);
}
