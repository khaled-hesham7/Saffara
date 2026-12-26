// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/discovery/pitches/[pitch]/available-slots/route";
import { computeRequiredOperatingDates } from "@/features/discovery/playing-date";
import { readPitchPlayingDateAvailability } from "@/features/discovery/server/discovery-service";
import type { PlayerPitchDetail } from "@/features/discovery/adapters/types";

const PITCH_901: PlayerPitchDetail = {
  id: 901,
  name: "Light Arena 1",
  description: "Overnight floodlit pitch",
  sportType: "football",
  courtSize: "5x5",
  surfaceType: "artificial",
  isIndoor: false,
  onlineDayPrice: 320,
  onlineNightPrice: 420,
  nightStartAt: "17:00",
  openingTime: "18:00",
  closingTime: "03:00",
  slotDurationMinutes: 60,
  venueTimeZone: "Africa/Cairo",
  amenities: ["lighting"],
  images: [],
  videos: [],
  distanceKm: null,
  venue: {
    id: 501,
    name: "Sample Arena",
    city: "Cairo",
    address: "Nasr City",
    phone: "01000000901",
    description: null,
    logoUrl: null,
    latitude: null,
    longitude: null,
  },
};

const ORIG_REVIEW = process.env.SUFFARA_ENABLE_FOUNDATION_REVIEW;
const ORIG_API_ORIGIN = process.env.SUFFARA_API_ORIGIN;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-26T10:00:00Z"));
  process.env.SUFFARA_ENABLE_FOUNDATION_REVIEW = "true";
  delete process.env.SUFFARA_API_ORIGIN;
});

afterEach(() => {
  vi.useRealTimers();
  if (ORIG_REVIEW === undefined) delete process.env.SUFFARA_ENABLE_FOUNDATION_REVIEW;
  else process.env.SUFFARA_ENABLE_FOUNDATION_REVIEW = ORIG_REVIEW;
  if (ORIG_API_ORIGIN === undefined) delete process.env.SUFFARA_API_ORIGIN;
  else process.env.SUFFARA_API_ORIGIN = ORIG_API_ORIGIN;
});

describe("M06 follow-up server & API validation (item 1)", () => {
  it("computeRequiredOperatingDates rejects impossible dates without throwing RangeError", () => {
    for (const bad of ["2026-12-32", "2027-01-00", "2027-02-29", "not-a-date", "2026-12-25", "2027-02-25"]) {
      const plan = computeRequiredOperatingDates(bad, "18:00", "03:00", "2026-12-26");
      expect(plan.permittedDates, `expected no permitted dates for ${bad}`).toEqual([]);
      expect(plan.partialReasons).toContain("selected_day_out_of_range");
    }
  });

  it("readPitchPlayingDateAvailability rejects invalid & out-of-range dates with zero A44 reads and allows day 0, day 60, and Fri 2027-01-01", async () => {
    for (const bad of ["2026-12-32", "2027-01-00", "2027-02-29", "2026-12-25", "2027-02-25"]) {
      const res = await readPitchPlayingDateAvailability(PITCH_901, bad, {
        apiTodayUtcIso: "2026-12-26",
        now: () => new Date("2026-12-26T10:00:00Z"),
      });
      expect(res.payload.coverageStatus, bad).toBe("unavailable");
      expect(res.payload.requestedOperatingDates, bad).toEqual([]);
      expect(res.error?.code, bad).toBe("invalid_request");
    }

    // Day 0 (2026-12-26), Day 60 (2027-02-24), and Friday 2027-01-01 MUST succeed
    const day0 = await readPitchPlayingDateAvailability(PITCH_901, "2026-12-26", {
      apiTodayUtcIso: "2026-12-26",
      now: () => new Date("2026-12-26T10:00:00Z"),
    });
    expect(day0.payload.coverageStatus).toBe("partial"); // prior day out of range
    expect(day0.payload.requestedOperatingDates).toEqual(["2026-12-26"]);

    const day60 = await readPitchPlayingDateAvailability(PITCH_901, "2027-02-24", {
      apiTodayUtcIso: "2026-12-26",
      now: () => new Date("2026-12-26T10:00:00Z"),
    });
    expect(day60.payload.coverageStatus).toBe("complete");
    expect(day60.payload.requestedOperatingDates).toEqual(["2027-02-23", "2027-02-24"]);

    const fri = await readPitchPlayingDateAvailability(PITCH_901, "2027-01-01", {
      apiTodayUtcIso: "2026-12-26",
      now: () => new Date("2026-12-26T10:00:00Z"),
    });
    expect(fri.payload.coverageStatus).toBe("complete");
    expect(fri.payload.slots.map((s) => s.startTime)).toEqual([
      "00:00",
      "01:00",
      "20:00",
      "21:00",
      "23:00",
    ]);
  });

  it("API route returns typed HTTP 400 JSON for impossible, non-leap Feb 29, past, and day-61 playing_date values", async () => {
    for (const bad of ["2026-12-32", "2027-01-00", "2027-02-29", "2026-12-25", "2027-02-25"]) {
      const req = new NextRequest(
        `http://127.0.0.1:3007/api/discovery/pitches/901/available-slots?playing_date=${bad}`
      );
      const res = await GET(req, { params: Promise.resolve({ pitch: "901" }) });
      expect(res.status, `expected 400 for ${bad}`).toBe(400);
      const body = await res.json();
      expect(body.ok, bad).toBe(false);
      expect(body.error?.code, bad).toBe("invalid_request");
    }

    // Valid Friday 2027-01-01 returns HTTP 200 ok=true
    const okReq = new NextRequest(
      "http://127.0.0.1:3007/api/discovery/pitches/901/available-slots?playing_date=2027-01-01"
    );
    const okRes = await GET(okReq, { params: Promise.resolve({ pitch: "901" }) });
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.ok).toBe(true);
    expect(okBody.data.slots).toHaveLength(5);
  });
});
