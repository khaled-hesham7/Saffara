import { getCurrentUser } from "@/data/identity/get-current-user";
import {
  fetchPlayerBookingDetail,
  type PlayerBooking,
} from "@/features/checkout/adapters/booking-adapter";
import { assertServerOnly } from "@/server/assert-server";
import { resolveServerApiConfig } from "@/server/env";
import { readServerSession } from "@/server/session";

export type BookingErrorCode =
  | "unauthorized"
  | "forbidden"
  | "invalid_request"
  | "not_found"
  | "rate_limited"
  | "timeout"
  | "network_error"
  | "malformed_response"
  | "config_error"
  | "upstream_error";

export type BookingReadOutcome =
  | { readonly ok: true; readonly data: PlayerBooking; readonly serverNowMs: number }
  | {
      readonly ok: false;
      readonly error: {
        readonly code: BookingErrorCode;
        readonly status: number;
      };
    };

function mapStatus(code: BookingErrorCode, upstreamStatus: number | null): number {
  if (upstreamStatus && upstreamStatus >= 400 && upstreamStatus < 600) {
    return upstreamStatus;
  }
  switch (code) {
    case "unauthorized":
      return 401;
    case "forbidden":
      return 403;
    case "invalid_request":
      return 400;
    case "not_found":
      return 404;
    case "rate_limited":
      return 429;
    case "timeout":
      return 504;
    case "config_error":
      return 503;
    default:
      return 502;
  }
}

/**
 * Private, uncached server-only reader for A48 (`GET /api/v1/player/bookings/{booking}`).
 * Strictly verifies active player identity and server-side ownership.
 */
export async function getPlayerBooking(
  bookingId: number,
  options?: { readonly signal?: AbortSignal }
): Promise<BookingReadOutcome> {
  assertServerOnly("src/data/checkout/get-player-booking.ts");

  if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
    return { ok: false, error: { code: "invalid_request", status: 400 } };
  }

  const userState = await getCurrentUser();
  if (userState.status === "anonymous" || userState.status === "expired") {
    return { ok: false, error: { code: "unauthorized", status: 401 } };
  }
  if (
    userState.status === "restricted_checkout" ||
    (userState.status === "authenticated" &&
      (userState.identity.role !== "player" || userState.identity.status !== "active"))
  ) {
    return { ok: false, error: { code: "forbidden", status: 403 } };
  }
  if (userState.status !== "authenticated") {
    return {
      ok: false,
      error: {
        code: userState.reason === "config_error" ? "config_error" : "unauthorized",
        status: userState.reason === "config_error" ? 503 : 401,
      },
    };
  }

  const session = await readServerSession();
  if (!session || session.m !== "live" || session.k !== "account") {
    return { ok: false, error: { code: "unauthorized", status: 401 } };
  }

  const configRes = resolveServerApiConfig();
  if (!configRes.ok) {
    return { ok: false, error: { code: "config_error", status: 503 } };
  }

  const res = await fetchPlayerBookingDetail(bookingId, session.t, {
    config: configRes.data,
    signal: options?.signal,
  });

  if (res.ok) {
    return { ok: true, data: res.data, serverNowMs: Date.now() };
  }

  const rawCode = res.error.code;
  const safeCode: BookingErrorCode =
    rawCode === "invalid_response"
      ? "malformed_response"
      : rawCode === "unauthorized" ||
        rawCode === "forbidden" ||
        rawCode === "invalid_request" ||
        rawCode === "not_found" ||
        rawCode === "rate_limited" ||
        rawCode === "timeout" ||
        rawCode === "network_error" ||
        rawCode === "config_error"
      ? rawCode
      : "upstream_error";

  return {
    ok: false,
    error: {
      code: safeCode,
      status: mapStatus(safeCode, res.error.status),
    },
  };
}
