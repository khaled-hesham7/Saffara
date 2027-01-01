import { getCurrentUser } from "@/data/identity/get-current-user";
import {
  fetchPlayerBookingsPage,
  type PlayerBookingsPage,
} from "@/features/checkout/adapters/booking-adapter";
import { assertServerOnly } from "@/server/assert-server";
import { resolveServerApiConfig } from "@/server/env";
import { readServerSession } from "@/server/session";
import type { BookingErrorCode } from "./get-player-booking";

export type BookingsListOutcome =
  | { readonly ok: true; readonly data: PlayerBookingsPage }
  | {
      readonly ok: false;
      readonly error: {
        readonly code: BookingErrorCode;
        readonly status: number;
      };
    };

/**
 * Private, uncached server-only reader for A47 (`GET /api/v1/player/bookings`).
 * Used primarily for safe post-timeout hold reconciliation.
 */
export async function listPlayerBookings(options?: {
  readonly page?: number;
  readonly perPage?: number;
  readonly signal?: AbortSignal;
}): Promise<BookingsListOutcome> {
  assertServerOnly("src/data/checkout/list-player-bookings.ts");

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

  const res = await fetchPlayerBookingsPage(session.t, {
    config: configRes.data,
    page: options?.page,
    perPage: options?.perPage,
    signal: options?.signal,
  });

  if (res.ok) {
    return { ok: true, data: res.data };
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
      status: res.error.status && res.error.status >= 400 ? res.error.status : 502,
    },
  };
}
