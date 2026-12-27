import { NextResponse, type NextRequest } from "next/server";
import type { ExplorePitchesQueryInput } from "@/features/discovery/adapters/types";
import { getExploreVenues } from "@/data/discovery/get-explore-venues";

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

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const isIndoorRaw = sp.get("is_indoor");

  const input: ExplorePitchesQueryInput = {
    search: sp.get("search"),
    city: sp.get("city"),
    sportType: sp.get("sport_type"),
    courtSize: sp.get("court_size"),
    surfaceType: sp.get("surface_type"),
    isIndoor:
      isIndoorRaw === "1" || isIndoorRaw === "true"
        ? true
        : isIndoorRaw === "0" || isIndoorRaw === "false"
        ? false
        : undefined,
    maxPrice: sp.get("max_price"),
    date: sp.get("date"),
    time: sp.get("time"),
    timeFrom: sp.get("time_from"),
    timeTo: sp.get("time_to"),
    sort: sp.get("sort"),
    page: sp.get("page"),
    perPage: sp.get("per_page"),
    latitude: sp.get("latitude"),
    longitude: sp.get("longitude"),
    maxDistance: sp.get("max_distance"),
  };

  const bypassCache = sp.get("refresh") === "1";
  const outcome = await getExploreVenues(input, {
    signal: request.signal,
    bypassCache,
  });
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
