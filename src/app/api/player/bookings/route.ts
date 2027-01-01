import { NextResponse, type NextRequest } from "next/server";
import { listPlayerBookings } from "@/data/checkout/list-player-bookings";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };
const POSITIVE_INT_RE = /^[1-9]\d*$/;

function badRequest() {
  return NextResponse.json(
    { ok: false, error: { code: "invalid_request", status: 400 } },
    { status: 400, headers: NO_STORE_HEADERS }
  );
}

/**
 * Private uncached BFF endpoint for A47 (`GET /api/v1/player/bookings`).
 */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  for (const key of sp.keys()) {
    if (key !== "page" && key !== "per_page") {
      return badRequest();
    }
  }

  let page = 1;
  const rawPage = sp.get("page");
  if (rawPage !== null) {
    if (!POSITIVE_INT_RE.test(rawPage.trim())) return badRequest();
    page = Number(rawPage.trim());
    if (!Number.isSafeInteger(page) || page <= 0) return badRequest();
  }

  let perPage = 15;
  const rawPerPage = sp.get("per_page");
  if (rawPerPage !== null) {
    if (!POSITIVE_INT_RE.test(rawPerPage.trim())) return badRequest();
    perPage = Number(rawPerPage.trim());
    if (!Number.isSafeInteger(perPage) || perPage < 1 || perPage > 50) {
      return badRequest();
    }
  }

  const outcome = await listPlayerBookings({
    page,
    perPage,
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
