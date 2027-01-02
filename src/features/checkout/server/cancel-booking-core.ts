import {
  fetchPlayerBookingDetail,
  type PlayerBooking,
} from "../adapters/booking-adapter";
import { fetchCancelPlayerBooking } from "../adapters/cancel-adapter";
import {
  doesCancelSnapshotMatchBooking,
  hasCompletedCashPayment,
  normalizeCancelReason,
  type CancelBookingSnapshot,
} from "../cancel-types";
import type { Locale } from "@/i18n/config";
import type { Result } from "@/lib/results";

export interface CancelBookingInput {
  readonly locale: Locale;
  readonly bookingId: number;
  readonly reason?: string | null;
  readonly confirmed: true;
  readonly reviewedSnapshot: CancelBookingSnapshot;
}

export type CancelBookingActionResult =
  | {
      readonly status: "cancelled";
      readonly booking: PlayerBooking;
    }
  | {
      readonly status: "review_changed";
      readonly booking: PlayerBooking;
    }
  | {
      readonly status: "already_cancelled";
      readonly booking: PlayerBooking;
    }
  | {
      readonly status: "cash_restricted";
      readonly booking: PlayerBooking;
    }
  | {
      readonly status: "not_eligible";
      readonly booking: PlayerBooking;
    }
  | {
      readonly status: "ambiguous";
      readonly booking: PlayerBooking | null;
    }
  | {
      readonly status: "error";
      readonly code:
        | "forbidden_origin"
        | "unauthorized"
        | "forbidden"
        | "invalid_request"
        | "not_found"
        | "conflict"
        | "validation_error"
        | "rate_limited"
        | "config_error"
        | "upstream_error";
      readonly statusCode: number;
    };

export interface CancelBookingActionDeps {
  verifyOrigin(): Promise<boolean>;
  readActivePlayerToken(): Promise<
    | { readonly status: "ok"; readonly token: string }
    | { readonly status: "unauthorized" }
    | { readonly status: "forbidden" }
  >;
  isApiConfigured(): boolean;
  getBooking(bookingId: number, token: string): Promise<Result<PlayerBooking>>;
  cancelBooking(
    input: { readonly bookingId: number; readonly reason: string | null },
    token: string
  ): Promise<Result<PlayerBooking>>;
  revalidatePublicPitch(pitchId: number): void;
}

/**
 * Pure server-side execution core for Player 4b booking cancellation (`A50`).
 * Enforces CSRF origin, active player auth, explicit confirmation, fresh A48 re-read,
 * snapshot match, cash restriction, single non-retried POST, read-only reconciliation,
 * and D33 public pitch tag invalidation.
 */
export async function runCancelBooking(
  input: CancelBookingInput,
  deps: CancelBookingActionDeps
): Promise<CancelBookingActionResult> {
  if (!(await deps.verifyOrigin())) {
    return { status: "error", code: "forbidden_origin", statusCode: 403 };
  }

  const auth = await deps.readActivePlayerToken();
  if (auth.status === "unauthorized") {
    return { status: "error", code: "unauthorized", statusCode: 401 };
  }
  if (auth.status === "forbidden") {
    return { status: "error", code: "forbidden", statusCode: 403 };
  }

  if (
    !input ||
    input.confirmed !== true ||
    !Number.isSafeInteger(input.bookingId) ||
    input.bookingId <= 0
  ) {
    return { status: "error", code: "invalid_request", statusCode: 400 };
  }

  const reasonCheck = normalizeCancelReason(input.reason);
  if (!reasonCheck.ok) {
    return { status: "error", code: "validation_error", statusCode: 422 };
  }

  if (!deps.isApiConfigured()) {
    return { status: "error", code: "config_error", statusCode: 503 };
  }

  // 1. Fresh private A48 read before ANY write
  const freshRes = await deps.getBooking(input.bookingId, auth.token);
  if (!freshRes.ok) {
    const s = freshRes.error.status ?? 0;
    if (s === 401) return { status: "error", code: "unauthorized", statusCode: 401 };
    if (s === 403) return { status: "error", code: "forbidden", statusCode: 403 };
    if (s === 404) return { status: "error", code: "not_found", statusCode: 404 };
    if (s === 429) return { status: "error", code: "rate_limited", statusCode: 429 };
    return { status: "error", code: "upstream_error", statusCode: s || 502 };
  }
  const freshBooking = freshRes.data;

  // 2. Handle already cancelled cleanly without sending A50
  if (freshBooking.status === "cancelled") {
    return { status: "already_cancelled", booking: freshBooking };
  }

  // 3. Reject ineligible statuses
  if (freshBooking.status !== "pending_payment" && freshBooking.status !== "confirmed") {
    return { status: "not_eligible", booking: freshBooking };
  }

  // 4. Reject completed cash payments (must be handled at venue)
  if (hasCompletedCashPayment(freshBooking)) {
    return { status: "cash_restricted", booking: freshBooking };
  }

  // 5. Verify reviewed identity, periods, status & financial state match fresh A48
  if (!doesCancelSnapshotMatchBooking(input.reviewedSnapshot, freshBooking)) {
    return { status: "review_changed", booking: freshBooking };
  }

  // 6. Send ONE non-retried POST /api/v1/player/bookings/{booking}/cancel
  const cancelRes = await deps.cancelBooking(
    { bookingId: freshBooking.id, reason: reasonCheck.value },
    auth.token
  );

  if (!cancelRes.ok) {
    const code = cancelRes.error.code;
    const status = cancelRes.error.status ?? 0;

    if (
      code === "timeout" ||
      code === "network_error" ||
      code === "invalid_response" ||
      status >= 500 ||
      status === 0
    ) {
      // Read-only reconciliation via fresh A48 — NEVER retry POST!
      const checkRes = await deps.getBooking(freshBooking.id, auth.token);
      if (checkRes.ok && checkRes.data.status === "cancelled") {
        deps.revalidatePublicPitch(checkRes.data.pitch.id);
        return { status: "cancelled", booking: checkRes.data };
      }
      return { status: "ambiguous", booking: checkRes.ok ? checkRes.data : null };
    }

    if (status === 401) return { status: "error", code: "unauthorized", statusCode: 401 };
    if (status === 403) return { status: "error", code: "forbidden", statusCode: 403 };
    if (status === 404) return { status: "error", code: "not_found", statusCode: 404 };
    if (status === 409) {
      // Re-read fresh A48 to verify whether cash restriction or status change caused 409
      const recheck = await deps.getBooking(freshBooking.id, auth.token);
      if (recheck.ok) {
        if (recheck.data.status === "cancelled") {
          return { status: "already_cancelled", booking: recheck.data };
        }
        if (hasCompletedCashPayment(recheck.data)) {
          return { status: "cash_restricted", booking: recheck.data };
        }
      }
      return { status: "error", code: "conflict", statusCode: 409 };
    }
    if (status === 422) return { status: "error", code: "validation_error", statusCode: 422 };
    if (status === 429) return { status: "error", code: "rate_limited", statusCode: 429 };
    return { status: "error", code: "upstream_error", statusCode: status || 502 };
  }

  // 7. Invalidate public pitch availability tag (D33 action-mode)
  deps.revalidatePublicPitch(cancelRes.data.pitch.id);

  // Re-read fresh A48 only if payments were omitted on the cancel response
  if (cancelRes.data.payments === null) {
    const reloaded = await deps.getBooking(freshBooking.id, auth.token);
    if (reloaded.ok && reloaded.data.status === "cancelled") {
      return { status: "cancelled", booking: reloaded.data };
    }
  }

  return { status: "cancelled", booking: cancelRes.data };
}

export const defaultCancelBookingDeps: Omit<
  CancelBookingActionDeps,
  "verifyOrigin" | "readActivePlayerToken" | "isApiConfigured" | "revalidatePublicPitch"
> = {
  getBooking: (bookingId, token) => fetchPlayerBookingDetail(bookingId, token),
  cancelBooking: (input, token) => fetchCancelPlayerBooking(input, token),
};
