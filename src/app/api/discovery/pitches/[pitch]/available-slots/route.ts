import { NextResponse, type NextRequest } from "next/server";
import {
  readPitchAvailableSlots,
  readPitchDetail,
  readPitchPlayingDateAvailability,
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
  const playingDate = sp.get("playing_date");
  const operatingDate = sp.get("date");
  const simulateRefreshChange = sp.get("review_refresh_change") === "1";
  const simulatePriorDayFail = sp.get("review_fail_prior_day") === "1";
  const headers = { "Cache-Control": "private, no-store" };

  // Fetch verified pitch opening/closing hours & optional timezone for D29 resolution
  const detail = await readPitchDetail(pitch);

  // Actual playing-date mode (combines permitted operating days inside A44 UTC window)
  if (playingDate) {
    if (!detail.ok) {
      return NextResponse.json(
        {
          ok: false,
          source: detail.source,
          error: detail.error,
        },
        { status: statusForError(detail.error.code, detail.error.status), headers }
      );
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(playingDate.trim())) {
      return NextResponse.json(
        {
          ok: false,
          source: detail.source,
          error: {
            code: "invalid_request",
            status: 400,
            message: "playing_date must be YYYY-MM-DD.",
            fieldErrors: { playing_date: ["Use YYYY-MM-DD format."] },
            retryable: false,
            retryAfterMs: null,
            operationId: "A44",
          },
        },
        { status: 400, headers }
      );
    }

    const { payload, source, error } = await readPitchPlayingDateAvailability(
      detail.data,
      playingDate.trim(),
      {
        signal: request.signal,
        simulateRefreshChange,
        simulatePriorDayFail,
        sourceHint: detail.source,
      }
    );

    if (payload.coverageStatus === "unavailable" && error) {
      return NextResponse.json(
        { ok: false, source, error },
        { status: statusForError(error.code, error.status), headers }
      );
    }

    return NextResponse.json(
      { ok: true, source, mode: "playing_date", data: payload },
      { status: 200, headers }
    );
  }

  // Legacy single operating-date mode
  const openingTime = detail.ok ? detail.data.openingTime : null;
  const closingTime = detail.ok ? detail.data.closingTime : null;

  const outcome = await readPitchAvailableSlots(
    pitch,
    { date: operatingDate, openingTime, closingTime },
    {
      signal: request.signal,
      simulateRefreshChange,
    }
  );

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
      mode: "operating_date",
      data: outcome.data,
    },
    { status: 200, headers }
  );
}
