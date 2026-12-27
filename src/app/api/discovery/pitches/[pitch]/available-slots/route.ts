import { NextResponse, type NextRequest } from "next/server";
import {
  getServerTodayIsoDate,
  validateAvailableSlotsQuery,
} from "@/features/discovery/adapters/validators";
import { getOperatingDaySlots } from "@/data/discovery/get-operating-day-slots";
import { getPitchDetail } from "@/data/discovery/get-pitch-detail";
import { getPlayingDateAvailability } from "@/data/discovery/get-playing-date-availability";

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
  const simulateCurrentDayFail = sp.get("review_fail_current_day") === "1";
  const headers = { "Cache-Control": "private, no-store" };
  const todayIso = getServerTodayIsoDate();

  // Fetch verified pitch opening/closing hours & optional timezone for D29 resolution
  const detail = await getPitchDetail(pitch);

  // Actual playing-date mode (combines permitted operating days inside A44 UTC window)
  if (playingDate !== null) {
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

    const trimmedPlayingDate = playingDate.trim();
    const validation = validateAvailableSlotsQuery(
      { date: trimmedPlayingDate },
      todayIso
    );
    if (!trimmedPlayingDate || !validation.ok) {
      const msg = !validation.ok
        ? validation.error.message
        : "playing_date must be a valid YYYY-MM-DD calendar date within today..today+60.";
      return NextResponse.json(
        {
          ok: false,
          source: detail.source,
          error: {
            code: "invalid_request",
            status: 400,
            message: msg,
            fieldErrors: {
              playing_date: [
                !validation.ok
                  ? (validation.error.fieldErrors?.date?.[0] ?? msg)
                  : "Use YYYY-MM-DD format within 60 days from today.",
              ],
            },
            retryable: false,
            retryAfterMs: null,
            operationId: "A44",
          },
        },
        { status: 400, headers }
      );
    }

    const { payload, source, error } = await getPlayingDateAvailability(
      detail.data,
      trimmedPlayingDate,
      {
        signal: request.signal,
        simulateRefreshChange,
        simulatePriorDayFail,
        simulateCurrentDayFail,
        apiTodayUtcIso: todayIso,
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
  if (operatingDate !== null && operatingDate.trim() !== "") {
    const validation = validateAvailableSlotsQuery(
      { date: operatingDate.trim() },
      todayIso
    );
    if (!validation.ok) {
      return NextResponse.json(
        {
          ok: false,
          source: detail.ok ? detail.source : "unconfigured",
          error: { ...validation.error, status: 400 },
        },
        { status: 400, headers }
      );
    }
  }
  const openingTime = detail.ok ? detail.data.openingTime : null;
  const closingTime = detail.ok ? detail.data.closingTime : null;

  const outcome = await getOperatingDaySlots(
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
