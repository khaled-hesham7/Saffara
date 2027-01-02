import { createApiError, err, ok, type Result } from "@/lib/results";
import { assertServerOnly } from "@/server/assert-server";
import { executeApiOperation, type TransportOptions } from "@/server/transport";
import { normalizeCancelReason } from "../cancel-types";
import {
  parseBookingResource,
  type PlayerBooking,
} from "./booking-adapter";

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function malformed(message: string): Result<never> {
  return err(
    createApiError({
      code: "invalid_response",
      message,
      operationId: "A50",
      retryable: false,
    })
  );
}

/**
 * Strictly parses the Laravel `POST /api/v1/player/bookings/{booking}/cancel` envelope.
 * Requires matching booking ID and authoritative `status === "cancelled"`.
 */
export function parseCancelBookingEnvelope(
  body: unknown,
  expectedBookingId: number
): Result<PlayerBooking> {
  if (!isRecord(body) || body.success !== true || !isRecord(body.data)) {
    return malformed("Unexpected cancellation response envelope.");
  }
  const parsed = parseBookingResource(body.data, "A48");
  if (!parsed.ok) {
    return err(
      createApiError({
        code: "invalid_response",
        message: parsed.error.message,
        operationId: "A50",
        retryable: false,
      })
    );
  }
  if (parsed.data.id !== expectedBookingId) {
    return malformed("Returned booking identifier did not match cancelled booking.");
  }
  if (parsed.data.status !== "cancelled") {
    return malformed("Returned booking status was not cancelled.");
  }
  return ok(parsed.data);
}

export interface CancelBookingRequest {
  readonly bookingId: number;
  readonly reason?: string | null;
}

/**
 * Server-only adapter for A50 (`POST /api/v1/player/bookings/{booking}/cancel`).
 * Sends strictly `{}` or `{"reason": "..."}` — never `refund_deposit`, amounts,
 * account IDs, payment details, or period IDs.
 * Strictly non-retryable and never logs `reason`.
 */
export async function fetchCancelPlayerBooking(
  input: CancelBookingRequest,
  authToken: string,
  options?: TransportOptions
): Promise<Result<PlayerBooking>> {
  assertServerOnly("src/features/checkout/adapters/cancel-adapter.ts");

  if (!authToken || !authToken.trim()) {
    return err(
      createApiError({
        code: "unauthorized",
        status: 401,
        message: "Active player authentication is required.",
        operationId: "A50",
      })
    );
  }
  if (!Number.isSafeInteger(input.bookingId) || input.bookingId <= 0) {
    return err(
      createApiError({
        code: "invalid_request",
        message: "Invalid booking identifier.",
        operationId: "A50",
      })
    );
  }

  const reasonCheck = normalizeCancelReason(input.reason);
  if (!reasonCheck.ok) {
    return err(
      createApiError({
        code: "validation_error",
        status: 422,
        message: "Invalid cancellation reason.",
        operationId: "A50",
      })
    );
  }

  const payload =
    reasonCheck.value !== null ? { reason: reasonCheck.value } : {};

  const res = await executeApiOperation(
    {
      operationId: "A50",
      pathParams: { booking: input.bookingId },
      body: { json: payload },
    },
    {
      ...options,
      authToken,
    }
  );

  if (!res.ok) {
    return res;
  }

  return parseCancelBookingEnvelope(res.data.body, input.bookingId);
}
