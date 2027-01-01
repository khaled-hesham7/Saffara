import type { PlayerBooking } from "../adapters/booking-adapter";

export type ClientBookingResult =
  | { readonly ok: true; readonly data: PlayerBooking }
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
