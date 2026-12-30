import { NextResponse, type NextRequest } from "next/server";
import { getSlotQuote } from "@/data/checkout/get-slot-quote";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };

/**
 * Private uncached BFF endpoint for Player 1 (`GET /api/v1/player/slots/{slot}/quote`).
 * - Strictly requires a server-verified active player session.
 * - Never leaks bearer tokens, commission amounts, or raw upstream error strings.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slot: string }> }
) {
  const { slot } = await context.params;
  const trimmed = slot.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "invalid_request",
          status: 400,
          retryable: false,
          retryAfterMs: null,
        },
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const slotId = Number(trimmed);
  if (!Number.isSafeInteger(slotId) || slotId <= 0) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "invalid_request",
          status: 400,
          retryable: false,
          retryAfterMs: null,
        },
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const outcome = await getSlotQuote(slotId, { signal: request.signal });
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
