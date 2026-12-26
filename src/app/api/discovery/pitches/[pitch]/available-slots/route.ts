import { NextResponse, type NextRequest } from "next/server";
import {
  readPitchAvailableSlots,
  readPitchDetail,
} from "@/features/discovery/server/discovery-service";

export const dynamic = "force-dynamic";

function statusForError(code: string, httpStatus: number | null): number {
  if (httpStatus && httpStatus >= 400 && httpStatus < 600) {
    return httpStatus;
  }
  switch (code) {
    case "invalid_request":
      return 400;
    case "validation_error":
      return 422;
    case "not_found":
      return 404;
    case "rate_limited":
      return 429;
    case "config_error":
      return 503;
    default:
      return 502;
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ pitch: string }> }
) {
  const { pitch } = await context.params;
  const sp = request.nextUrl.searchParams;
  const date = sp.get("date");
  const simulateRefreshChange = sp.get("review_refresh_change") === "1";

  // Fetch verified pitch opening/closing hours for D29 actual-date derivation
  const detail = await readPitchDetail(pitch);
  const openingTime = detail.ok ? detail.data.openingTime : null;
  const closingTime = detail.ok ? detail.data.closingTime : null;

  const outcome = await readPitchAvailableSlots(
    pitch,
    { date, openingTime, closingTime },
    {
      signal: request.signal,
      simulateRefreshChange,
    }
  );
  const headers = { "Cache-Control": "private, no-store" };

  if (!outcome.ok) {
    return NextResponse.json(
      {
        ok: false,
        source: outcome.source,
        error: outcome.error,
      },
      { status: statusForError(outcome.error.code, outcome.error.status), headers }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      source: outcome.source,
      data: outcome.data,
    },
    { status: 200, headers }
  );
}
