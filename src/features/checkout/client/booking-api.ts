import type {
  PlayerBooking,
  PlayerBookingsPage,
} from "../adapters/booking-adapter";

export type ClientBookingResult =
  | { readonly ok: true; readonly data: PlayerBooking }
  | { readonly ok: false; readonly error: { readonly code: string; readonly status: number } };

export type ClientBookingsListResult =
  | { readonly ok: true; readonly data: PlayerBookingsPage }
  | { readonly ok: false; readonly error: { readonly code: string; readonly status: number } };

/**
 * Browser client helper calling the private, uncached A48 booking detail BFF route.
 */
export async function fetchPlayerBookingClient(
  bookingId: number,
  options?: { readonly signal?: AbortSignal }
): Promise<ClientBookingResult> {
  if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
    return { ok: false, error: { code: "invalid_request", status: 400 } };
  }

  let response: Response;
  try {
    response = await fetch(
      `/api/player/bookings/${encodeURIComponent(String(bookingId))}`,
      {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
        signal: options?.signal,
      }
    );
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw err;
    }
    return { ok: false, error: { code: "network_error", status: 0 } };
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    return { ok: false, error: { code: "malformed_response", status: response.status } };
  }

  if (response.ok && body && typeof body === "object" && (body as { ok?: unknown }).ok === true) {
    return { ok: true, data: (body as { data: PlayerBooking }).data };
  }

  const rawCode =
    body && typeof body === "object"
      ? (body as { error?: { code?: unknown } }).error?.code
      : null;

  return {
    ok: false,
    error: {
      code: typeof rawCode === "string" ? rawCode : "upstream_error",
      status: response.status,
    },
  };
}

/**
 * Browser client helper calling the private, uncached A47 bookings list BFF route
 * (used strictly for read-only reconciliation after an ambiguous checkout outcome).
 */
export async function fetchPlayerBookingsPageClient(
  options?: {
    readonly page?: number;
    readonly perPage?: number;
    readonly signal?: AbortSignal;
  }
): Promise<ClientBookingsListResult> {
  const page = options?.page ?? 1;
  const perPage = options?.perPage ?? 50;
  let response: Response;
  try {
    response = await fetch(
      `/api/player/bookings?page=${encodeURIComponent(String(page))}&per_page=${encodeURIComponent(String(perPage))}`,
      {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
        headers: { Accept: "application/json" },
        signal: options?.signal,
      }
    );
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw err;
    }
    return { ok: false, error: { code: "network_error", status: 0 } };
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    return { ok: false, error: { code: "malformed_response", status: response.status } };
  }

  if (response.ok && body && typeof body === "object" && (body as { ok?: unknown }).ok === true) {
    return { ok: true, data: (body as { data: PlayerBookingsPage }).data };
  }

  const rawCode =
    body && typeof body === "object"
      ? (body as { error?: { code?: unknown } }).error?.code
      : null;

  return {
    ok: false,
    error: {
      code: typeof rawCode === "string" ? rawCode : "upstream_error",
      status: response.status,
    },
  };
}
