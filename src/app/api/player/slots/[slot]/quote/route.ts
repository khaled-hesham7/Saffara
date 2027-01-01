import { NextResponse, type NextRequest } from "next/server";
import { getSlotQuote } from "@/data/checkout/get-slot-quote";
import { MAX_GROUPED_QUOTE_SLOTS } from "@/features/checkout/adapters/quote-adapter";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };
const POSITIVE_INT_RE = /^[1-9]\d*$/;

function badRequest() {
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

/**
 * Private uncached BFF endpoint for Player 1 (`GET /api/v1/player/slots/{slot}/quote`).
 * - Accepts optional repeated `slot_ids[]` query parameters preserving operating order.
 * - Rejects unknown query keys, non-positive/duplicate/malformed IDs, or missing anchor.
 * - Strictly requires a server-verified active player session.
 * - Never leaks bearer tokens, commission amounts, or raw upstream error strings.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slot: string }> }
) {
  const { slot } = await context.params;
  const trimmed = slot.trim();
  if (!POSITIVE_INT_RE.test(trimmed)) {
    return badRequest();
  }

  const slotId = Number(trimmed);
  if (!Number.isSafeInteger(slotId) || slotId <= 0) {
    return badRequest();
  }

  const searchParams = request.nextUrl.searchParams;
  for (const key of searchParams.keys()) {
    if (key !== "slot_ids[]") {
      return badRequest();
    }
  }

  const rawSlotIds = searchParams.getAll("slot_ids[]");
  let slotIds: number[] | undefined;

  if (rawSlotIds.length > 0) {
    if (rawSlotIds.length > MAX_GROUPED_QUOTE_SLOTS) {
      return badRequest();
    }
    const parsedIds: number[] = [];
    const seen = new Set<number>();
    for (const raw of rawSlotIds) {
      const value = raw.trim();
      if (!POSITIVE_INT_RE.test(value)) {
        return badRequest();
      }
      const id = Number(value);
      if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) {
        return badRequest();
      }
      seen.add(id);
      parsedIds.push(id);
    }
    if (!seen.has(slotId) || parsedIds[0] !== slotId) {
      return badRequest();
    }
    slotIds = parsedIds;
  }

  const outcome = await getSlotQuote(slotId, {
    slotIds,
    signal: request.signal,
  });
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
