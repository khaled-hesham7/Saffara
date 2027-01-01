import { NextResponse, type NextRequest } from "next/server";
import { getPlayerBooking } from "@/data/checkout/get-player-booking";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };
const POSITIVE_INT_RE = /^[1-9]\d*$/;

/**
 * Private uncached BFF endpoint for A48 (`GET /api/v1/player/bookings/{booking}`).
 * Enforces server-side active-player identity and ownership checks.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ booking: string }> }
) {
  const { booking } = await context.params;
  const trimmed = booking.trim();
  if (!POSITIVE_INT_RE.test(trimmed)) {
    return NextResponse.json(
      { ok: false, error: { code: "invalid_request", status: 400 } },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const bookingId = Number(trimmed);
  if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
    return NextResponse.json(
      { ok: false, error: { code: "invalid_request", status: 400 } },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const outcome = await getPlayerBooking(bookingId, { signal: request.signal });
  if (!outcome.ok) {
    return NextResponse.json(
      { ok: false, error: outcome.error },
      { status: outcome.error.status, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json(
    { ok: true, data: outcome.data },
    { status: 200, headers: NO_STORE_HEADERS }
  );
}
