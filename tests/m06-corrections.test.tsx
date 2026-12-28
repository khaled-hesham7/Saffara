import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExploreClient } from "@/features/discovery/components/ExploreClient";
import { PitchDetailClient } from "@/features/discovery/components/PitchDetailClient";
import { getDiscoveryCopy } from "@/features/discovery/copy";
import {
  assemblePlayingDateAvailability,
  computeRequiredOperatingDates,
  isSlotSelectable,
} from "@/features/discovery/playing-date";
import { validateSafeExploreReturn } from "@/features/discovery/utils";
import type {
  ExplorePitchesResult,
  PlayerAvailableSlotsResult,
  PlayerPitchDetail,
} from "@/features/discovery/adapters/types";

const replaceMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
  usePathname: () => "/en/explore",
  useSearchParams: () => new URLSearchParams(),
}));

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

const FRIDAY_MIXED_OPERATING_SLOTS: PlayerAvailableSlotsResult = {
  pitch: { id: 901, name: "Light Arena 1" },
  date: "2027-01-01",
  availableCount: 3,
  channelStatusProvided: false,
  slots: [
    {
      id: 101,
      operatingDate: "2027-01-01",
      actualDate: "2027-01-01",
      isOvernightRollover: false,
      unresolvedDateReason: null,
      startTime: "23:00",
      endTime: "00:00",
      timeLabel: "23:00 - 00:00",
      onlinePrice: 420,
    },
    {
      id: 102,
      operatingDate: "2027-01-01",
      actualDate: "2027-01-02", // Saturday spillover — MUST NOT appear under Friday 2027-01-01!
      isOvernightRollover: true,
      unresolvedDateReason: null,
      startTime: "00:00",
      endTime: "01:00",
      timeLabel: "00:00 - 01:00",
      onlinePrice: 420,
    },
    {
      id: 103,
      operatingDate: "2027-01-01",
      actualDate: "2027-01-02", // Saturday spillover — MUST NOT appear under Friday 2027-01-01!
      isOvernightRollover: true,
      unresolvedDateReason: null,
      startTime: "01:00",
      endTime: "02:00",
      timeLabel: "01:00 - 02:00",
      onlinePrice: 420,
    },
  ],
};

const EXPLORE_PAGE_2: ExplorePitchesResult = {
  venues: [
    {
      id: 501,
      name: "Sample Arena",
      slug: "sample-arena",
      city: "Giza",
      address: "Zayed",
      phone: "01000000901",
      logoUrl: null,
      distanceKm: null,
      sportsAvailable: ["football"],
      startingPrice: 400,
      pitchesCount: 1,
      pitches: [
        {
          id: 901,
          name: "Light Arena 1",
          sportType: "football",
          courtSize: "5x5",
          surfaceType: "artificial",
          isIndoor: false,
          onlineDayPrice: 320,
          onlineNightPrice: 420,
          startingPrice: 320,
          primaryImageUrl: null,
        },
      ],
    },
  ],
  pagination: { currentPage: 2, perPage: 15, total: 20, lastPage: 2 },
  appliedFilters: {
    hasCoordinates: false,
    sportType: null,
    city: null,
    date: null,
    time: null,
    timeFrom: null,
    timeTo: null,
    sort: null,
  },
};

afterEach(() => {
  vi.restoreAllMocks();
  replaceMock.mockReset();
});

describe("M06 corrections TDD regression suite (items 1–6)", () => {
  it("1. excludes Saturday spillover slots when viewing Friday 2027-01-01", () => {
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_901}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-26"
        initialSlotsResult={FRIDAY_MIXED_OPERATING_SLOTS}
        initialSlotsError={null}
        source="review_fixture"
      />
    );

    // Must ONLY show Friday 2027-01-01 start (23:00–00:00), NEVER Saturday 00:00 or 01:00!
    expect(screen.getByRole("button", { name: /11:00 PM.*12:00 AM/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /12:00 AM.*1:00 AM/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /1:00 AM.*2:00 AM/i })).not.toBeInTheDocument();
  });

  it("2. blocks selection of slots with actualDate: null", async () => {
    const user = userEvent.setup();
    const unresolvedPayload: PlayerAvailableSlotsResult = {
      pitch: { id: 901, name: "Light Arena 1" },
      date: "2027-01-01",
      availableCount: 1,
      channelStatusProvided: false,
      slots: [
        {
          id: 999,
          operatingDate: "2027-01-01",
          actualDate: null,
          isOvernightRollover: false,
          unresolvedDateReason: "ambiguous_operating_hours",
          startTime: "01:00",
          endTime: "02:00",
          timeLabel: "01:00 - 02:00",
          onlinePrice: 0,
        },
      ],
    };

    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_901}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-26"
        initialSlotsResult={unresolvedPayload}
        initialSlotsError={null}
        source="review_fixture"
      />
    );

    const btn = screen.queryByRole("button", { name: /1:00 AM.*2:00 AM/i });
    if (btn) {
      expect(btn).toBeDisabled();
      await user.click(btn);
    }
    expect(screen.queryByRole("link", { name: /Call to confirm time and price/i })).not.toBeInTheDocument();
  });

  it("3. withholds time-specific call action and keeps general contact only when refresh returns HTTP 502", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({ ok: false, error: { code: "upstream_error", status: 502, message: "Bad Gateway" } }),
          { status: 502, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_901}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-26"
        initialSlotsResult={FRIDAY_MIXED_OPERATING_SLOTS}
        initialSlotsError={null}
        source="review_fixture"
      />
    );

    // Select valid Friday 23:00 slot
    await user.click(screen.getByRole("button", { name: /11:00 PM.*12:00 AM/i }));
    expect(screen.getByRole("link", { name: /Call to confirm time and price/i })).toBeInTheDocument();

    // Refresh fails with HTTP 502 -> time-specific CTA MUST be withheld!
    await user.click(screen.getByRole("button", { name: /Refresh times/i }));
    await waitFor(() => {
      expect(
        screen.queryByRole("link", { name: /Call to confirm time and price/i })
      ).not.toBeInTheDocument();
    });
    expect(
      screen.getByRole("link", { name: /Call for general availability/i })
    ).toBeInTheDocument();
  });

  it("4. restores filtered Explore path on Back to results link (and rejects unsafe return URLs)", () => {
    const props = {
      locale: "en" as const,
      pitch: PITCH_901,
      initialDate: "2027-01-01",
      todayIsoDate: "2026-12-26",
      initialSlotsResult: FRIDAY_MIXED_OPERATING_SLOTS,
      initialSlotsError: null,
      source: "review_fixture" as const,
      returnToHref: "/en/explore?city=Cairo&page=2",
    };

    render(<PitchDetailClient {...props} />);
    expect(screen.getByRole("link", { name: /Back to results/i })).toHaveAttribute(
      "href",
      "/en/explore?city=Cairo&page=2"
    );
  });

  it("5. retries the EXACT failed filter criteria and page (Cairo page 1, NOT stale page 2)", async () => {
    const fetchSpy = vi.fn(async (input: string | URL | Request) => {
      void input;
      return new Response(
        JSON.stringify({ ok: false, source: "review_fixture", error: { message: "Upstream error" } }),
        { status: 502, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchSpy);

    const user = userEvent.setup();
    render(
      <ExploreClient
        locale="en"
        initialFilters={{ page: 2 }}
        initialResult={EXPLORE_PAGE_2}
        initialError={null}
        initialSource="review_fixture"
        todayIsoDate="2026-12-26"
      />
    );

    await user.click(screen.getByLabelText("City"));
    await user.click(await screen.findByRole("option", { name: "Cairo" }));
    await user.click(screen.getByRole("button", { name: "Apply filters" }));

    const retryBtn = await screen.findByRole("button", { name: "Retry" });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0][0])).toContain("city=Cairo");
    expect(String(fetchSpy.mock.calls[0][0])).toContain("page=1");

    // Clicking Retry MUST re-issue city=Cairo&page=1 (NOT drop Cairo and ask for page=2!)
    await user.click(retryBtn);
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    const retryUrl = String(fetchSpy.mock.calls[1][0]);
    expect(retryUrl).toContain("city=Cairo");
    expect(retryUrl).toContain("page=1");
    expect(retryUrl).not.toContain("page=2");
    expect(replaceMock).not.toHaveBeenCalled();
  });

  it("5b. stays in-app with Retry when network is offline (no Next.js RSC router.replace)", async () => {
    const fetchSpy = vi.fn(async (input: string | URL | Request) => {
      void input;
      throw new TypeError("Failed to fetch");
    });
    vi.stubGlobal("fetch", fetchSpy);

    const user = userEvent.setup();
    render(
      <ExploreClient
        locale="en"
        initialFilters={{ city: "Cairo", page: 1 }}
        initialResult={EXPLORE_PAGE_2}
        initialError={null}
        initialSource="review_fixture"
        todayIsoDate="2026-12-26"
      />
    );

    await user.click(screen.getByLabelText("Sport"));
    await user.click(await screen.findByRole("option", { name: "Football" }));
    await user.click(screen.getByRole("button", { name: "Apply filters" }));

    const retryBtn = await screen.findByRole("button", { name: "Retry" });
    expect(replaceMock).not.toHaveBeenCalled();
    expect(window.location.search).toContain("city=Cairo");
    expect(window.location.search).toContain("sport_type=football");

    await user.click(retryBtn);
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    expect(String(fetchSpy.mock.calls[1][0])).toContain("city=Cairo");
    expect(String(fetchSpy.mock.calls[1][0])).toContain("sport_type=football");
    expect(String(fetchSpy.mock.calls[1][0])).toContain("page=1");
  });

  it("6. contains zero internal milestone names or test criterion codes in public AR/EN copy", () => {
    for (const locale of ["ar", "en"] as const) {
      const text = JSON.stringify(getDiscoveryCopy(locale));
      expect(text).not.toMatch(/\bM0[0-9]\b|\bM1[0-9]\b|\bP0[0-9]\b|\bD[0-3][0-9]\b/);
    }
  });

  it("7. playing-date planner & assembler cover year boundary, today prior-day overnight check, day 59 (+60 rejected), failed prior day, ambiguous hours, and Cairo elapsed clock", () => {
    // Today 2026-12-26: Laravel 2eaaed5 allows requesting yesterday (2026-12-25) for overnight carryover
    const todayPlan = computeRequiredOperatingDates("2026-12-26", "18:00", "03:00", "2026-12-26");
    expect(todayPlan.permittedDates).toEqual(["2026-12-25", "2026-12-26"]);
    expect(todayPlan.skippedDates).toEqual([]);

    // Day +59 inclusive (2027-02-23) permitted; day +60 (2027-02-24) rejected per BOOKABLE_DAYS = 60
    const day59Plan = computeRequiredOperatingDates("2027-02-23", "18:00", "03:00", "2026-12-26");
    expect(day59Plan.permittedDates).toEqual(["2027-02-22", "2027-02-23"]);
    const day60Plan = computeRequiredOperatingDates("2027-02-24", "18:00", "03:00", "2026-12-26");
    expect(day60Plan.permittedDates).toEqual([]);
    expect(day60Plan.partialReasons).toContain("selected_day_out_of_range");

    // Ambiguous equal opening/closing hours never blindly request prior day
    const ambPlan = computeRequiredOperatingDates("2027-01-01", "09:00", "09:00", "2026-12-26");
    expect(ambPlan.permittedDates).toEqual(["2027-01-01"]);
    expect(ambPlan.partialReasons).toContain("ambiguous_operating_hours");

    // Year boundary: Thu 2026-12-31 spillover + Fri 2027-01-01 shift -> ONLY Fri 2027-01-01 starts
    const assembled = assemblePlayingDateAvailability(
      [
        {
          operatingDate: "2026-12-31",
          failed: false,
          result: {
            pitch: { id: 901, name: "Light Arena 1" },
            date: "2026-12-31",
            availableCount: 2,
            channelStatusProvided: false,
            slots: [
              { id: 10, operatingDate: "2026-12-31", actualDate: "2026-12-31", isOvernightRollover: false, unresolvedDateReason: null, startTime: "23:00", endTime: "00:00", timeLabel: "23:00 - 00:00", onlinePrice: 420 },
              { id: 11, operatingDate: "2026-12-31", actualDate: "2027-01-01", isOvernightRollover: true, unresolvedDateReason: null, startTime: "01:00", endTime: "02:00", timeLabel: "01:00 - 02:00", onlinePrice: 0 },
            ],
          },
        },
        {
          operatingDate: "2027-01-01",
          failed: false,
          result: {
            pitch: { id: 901, name: "Light Arena 1" },
            date: "2027-01-01",
            availableCount: 3,
            channelStatusProvided: false,
            slots: [
              // Duplicate ID 11 must deduplicate cleanly
              { id: 11, operatingDate: "2026-12-31", actualDate: "2027-01-01", isOvernightRollover: true, unresolvedDateReason: null, startTime: "01:00", endTime: "02:00", timeLabel: "01:00 - 02:00", onlinePrice: 0 },
              { id: 21, operatingDate: "2027-01-01", actualDate: "2027-01-01", isOvernightRollover: false, unresolvedDateReason: null, startTime: "23:00", endTime: "00:00", timeLabel: "23:00 - 00:00", onlinePrice: 420 },
              { id: 22, operatingDate: "2027-01-01", actualDate: "2027-01-02", isOvernightRollover: true, unresolvedDateReason: null, startTime: "01:00", endTime: "02:00", timeLabel: "01:00 - 02:00", onlinePrice: 420 },
            ],
          },
        },
      ],
      {
        selectedPlayingDate: "2027-01-01",
        pitch: { id: 901, name: "Light Arena 1" },
        openingTime: "18:00",
        closingTime: "03:00",
        venueTimeZone: "Africa/Cairo",
        apiTodayUtcIso: "2026-12-26",
        // Clock at 2027-01-01 01:30 Cairo (UTC 2026-12-31T23:30:00Z, UTC+2 winter) -> 01:00 is ELAPSED!
        now: () => new Date("2026-12-31T23:30:00Z"),
      }
    );

    expect(assembled.coverageStatus).toBe("complete");
    expect(assembled.slots.map((s) => s.id)).toEqual([11, 21]);
    expect(assembled.slots[0].onlinePrice).toBe(0);
    expect(assembled.slots[0].eligibility).toBe("elapsed");
    expect(isSlotSelectable(assembled.slots[0])).toBe(false);
    expect(assembled.slots[1].endActualDate).toBe("2027-01-02");
    expect(assembled.slots[1].endsOnNextCalendarDay).toBe(true);
    expect(isSlotSelectable(assembled.slots[1])).toBe(true);

    // Failed prior-day read produces partial coverage while keeping confirmed Friday slot
    const partialFail = assemblePlayingDateAvailability(
      [
        { operatingDate: "2026-12-31", failed: true, result: null },
        {
          operatingDate: "2027-01-01",
          failed: false,
          result: {
            pitch: { id: 901, name: "Light Arena 1" },
            date: "2027-01-01",
            availableCount: 1,
            channelStatusProvided: false,
            slots: [
              { id: 21, operatingDate: "2027-01-01", actualDate: "2027-01-01", isOvernightRollover: false, unresolvedDateReason: null, startTime: "23:00", endTime: "00:00", timeLabel: "23:00 - 00:00", onlinePrice: 420 },
            ],
          },
        },
      ],
      {
        selectedPlayingDate: "2027-01-01",
        pitch: { id: 901, name: "Light Arena 1" },
        openingTime: "18:00",
        closingTime: "03:00",
        venueTimeZone: "Africa/Cairo",
        apiTodayUtcIso: "2026-12-26",
        now: () => new Date("2026-12-26T10:00:00Z"),
      }
    );
    expect(partialFail.coverageStatus).toBe("partial");
    expect(partialFail.partialReasons).toContain("prior_day_failed");
    expect(partialFail.slots.map((s) => s.id)).toEqual([21]);
  });

  it("8. validates safe Explore return URLs and rejects external/protocol-relative/coords/non-Explore links", () => {
    expect(validateSafeExploreReturn("/explore?city=Cairo&page=2&latitude=30.04", "en")).toBe(
      "/en/explore?city=Cairo&page=2"
    );
    expect(validateSafeExploreReturn("/en/explore?sport_type=padel", "ar")).toBe(
      "/explore?sport_type=padel"
    );
    expect(validateSafeExploreReturn("https://evil.example/explore?city=Cairo", "en")).toBe(
      "/en/explore"
    );
    expect(validateSafeExploreReturn("//evil.example/explore", "ar")).toBe("/explore");
    expect(validateSafeExploreReturn("/login", "en")).toBe("/en/explore");
    expect(validateSafeExploreReturn("javascript:alert(1)", "ar")).toBe("/explore");
  });
});
