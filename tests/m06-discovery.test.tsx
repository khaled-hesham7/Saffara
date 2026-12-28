import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExploreClient } from "@/features/discovery/components/ExploreClient";
import { PitchDetailClient } from "@/features/discovery/components/PitchDetailClient";
import { buildExploreHref, isDialablePhone } from "@/features/discovery/utils";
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

const SAMPLE_EXPLORE: ExplorePitchesResult = {
  venues: [
    {
      id: 501,
      name: "Sample Arena",
      slug: "sample-arena",
      city: "Cairo",
      address: "Nasr City",
      phone: "01000000901",
      logoUrl: null,
      distanceKm: null,
      sportsAvailable: ["football"],
      startingPrice: 0,
      pitchesCount: 1,
      pitches: [
        {
          id: 901,
          name: "Court Alpha",
          sportType: "football",
          courtSize: "5x5",
          surfaceType: "artificial",
          isIndoor: false,
          onlineDayPrice: 0,
          onlineNightPrice: 420,
          startingPrice: 0,
          primaryImageUrl: null,
        },
      ],
    },
  ],
  pagination: {
    currentPage: 2,
    perPage: 15,
    total: 20,
    lastPage: 2,
  },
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

const SAMPLE_PITCH: PlayerPitchDetail = {
  id: 901,
  name: "Night Court 1",
  description: "Outdoor floodlit 5-a-side pitch",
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
  amenities: ["lighting", "parking"],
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

const SAMPLE_OVERNIGHT_SLOTS: PlayerAvailableSlotsResult = {
  pitch: { id: 901, name: "Night Court 1" },
  date: "2026-12-24",
  availableCount: 3,
  channelStatusProvided: false,
  slots: [
    // Intentionally shuffled to verify chronological D29 sorting!
    {
      id: 3,
      operatingDate: "2026-12-24",
      actualDate: "2026-12-25",
      isOvernightRollover: true,
      unresolvedDateReason: null,
      startTime: "01:00",
      endTime: "02:00",
      timeLabel: "01:00 - 02:00",
      onlinePrice: 420,
    },
    {
      id: 1,
      operatingDate: "2026-12-24",
      actualDate: "2026-12-24",
      isOvernightRollover: false,
      unresolvedDateReason: null,
      startTime: "23:00",
      endTime: "00:00",
      timeLabel: "23:00 - 00:00",
      onlinePrice: 420,
    },
    {
      id: 2,
      operatingDate: "2026-12-24",
      actualDate: "2026-12-25",
      isOvernightRollover: true,
      unresolvedDateReason: null,
      startTime: "00:00",
      endTime: "01:00",
      timeLabel: "00:00 - 01:00",
      onlinePrice: 420,
    },
  ],
};

afterEach(() => {
  vi.restoreAllMocks();
  replaceMock.mockReset();
});

describe("M06 discovery utilities & P06 Explore behavior", () => {
  it("never persists precise coordinates in shareable Explore URLs", () => {
    const href = buildExploreHref("en", {
      city: "Cairo",
      sportType: "padel",
      latitude: 30.0444,
      longitude: 31.2357,
      page: 2,
    });
    expect(href).toBe("/en/explore?city=Cairo&sport_type=padel&page=2");
    expect(href).not.toContain("latitude");
    expect(href).not.toContain("30.0444");
    expect(isDialablePhone("01000000901")).toBe(true);
    expect(isDialablePhone(null)).toBe(false);
    expect(isDialablePhone("abc")).toBe(false);
  });

  it("P06: preserves zero prices, resets page on filter change, and handles denied geolocation cleanly", async () => {
    const fetchSpy = vi.fn(async (input: string | URL | Request) => {
      void input;
      return new Response(
        JSON.stringify({ ok: true, source: "review_fixture", data: SAMPLE_EXPLORE }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    });
    vi.stubGlobal("fetch", fetchSpy);

    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (_ok: unknown, fail: () => void) => fail(),
      },
    });

    const user = userEvent.setup();
    render(
      <ExploreClient
        locale="en"
        initialFilters={{ page: 2 }}
        initialResult={SAMPLE_EXPLORE}
        initialError={null}
        initialSource="review_fixture"
        todayIsoDate="2026-12-24"
      />
    );

    // Zero price is rendered explicitly as Free (0), never blank/unavailable
    expect(screen.getAllByText(/Free \(0\)/i).length).toBeGreaterThanOrEqual(2);

    // Declining location keeps search usable with explicit feedback
    await user.click(screen.getByRole("button", { name: /Use my location/i }));
    expect(screen.getByText(/Location permission was denied/i)).toBeInTheDocument();

    // Changing city filter resets page back to 1
    await user.click(screen.getByLabelText("City"));
    await user.click(await screen.findByRole("option", { name: "Cairo" }));
    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    const calledUrl = String(fetchSpy.mock.calls[0][0]);
    expect(calledUrl).toContain("city=Cairo");
    expect(calledUrl).toContain("page=1");
  });

  it("shows honest unconfigured state without fictional fallback records in production mode", () => {
    render(
      <ExploreClient
        locale="en"
        initialFilters={{}}
        initialResult={null}
        initialError={null}
        initialSource="unconfigured"
        todayIsoDate="2026-12-24"
      />
    );
    expect(
      screen.getByText(/Live discovery is not connected/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/Sample Arena/i)).not.toBeInTheDocument();
  });
});

describe("M06 P07 & P08 Pitch detail, D29 overnight dates, and safe phone handoff", () => {
  it("P07: combines only confirmed starts on the selected actual playing date (Fri Dec 25 from Thu Dec 24 spillover) and excludes Fri Dec 25 23:00", async () => {
    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={SAMPLE_PITCH}
        initialDate="2026-12-25"
        todayIsoDate="2026-12-24"
        initialSlotsResult={SAMPLE_OVERNIGHT_SLOTS}
        initialSlotsError={null}
        source="review_fixture"
      />
    );

    const slotButtons = screen.getAllByRole("button", { name: /EGP\s*420/i });
    expect(slotButtons).toHaveLength(2);
    expect(slotButtons[0]).toHaveTextContent(/12:00 AM.*1:00 AM/i);
    expect(slotButtons[1]).toHaveTextContent(/1:00 AM.*2:00 AM/i);
    expect(slotButtons[1]).toHaveTextContent(/After midnight/i);
    expect(screen.queryByRole("button", { name: /11:00 PM.*12:00 AM/i })).not.toBeInTheDocument();

    // Selecting Fri 01:00 shows BOTH actual playing date & server operating date + call disclaimer
    await user.click(slotButtons[1]);
    expect(screen.getAllByText(/Actual playing date/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Venue operating date/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Call to confirm time and price/i })).toBeInTheDocument();
    expect(screen.getByText(/never creates a reservation/i)).toBeInTheDocument();
  });

  it("P07 & P08: preserves general contact on empty/failed slots, intercepts test dial safely, and flags post-call price change", async () => {
    const changedPayload = {
      playingDate: "2026-12-25",
      pitch: { id: 901, name: "Night Court 1" },
      coverageStatus: "complete",
      partialReasons: [],
      requestedOperatingDates: ["2026-12-24", "2026-12-25"],
      failedOperatingDates: [],
      skippedOperatingDates: [],
      slots: [
        {
          id: 2,
          operatingDate: "2026-12-24",
          actualDate: "2026-12-25",
          endActualDate: "2026-12-25",
          endsOnNextCalendarDay: false,
          isOvernightRollover: true,
          unresolvedDateReason: null,
          startTime: "00:00",
          endTime: "01:00",
          timeLabel: "00:00 - 01:00",
          onlinePrice: 470,
          eligibility: "selectable",
        },
      ],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({ ok: true, source: "review_fixture", data: changedPayload }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={SAMPLE_PITCH}
        initialDate="2026-12-25"
        todayIsoDate="2026-12-24"
        initialSlotsResult={SAMPLE_OVERNIGHT_SLOTS}
        initialSlotsError={null}
        source="review_fixture"
      />
    );

    // Select 00:00 (EGP 420)
    await user.click(screen.getByRole("button", { name: /12:00 AM.*1:00 AM/i }));
    // Safe test dial intercept never claims booking confirmed
    await user.click(screen.getByRole("link", { name: /Call to confirm time and price/i }));
    expect(screen.getByText(/intercepted tel:01000000901/i)).toBeInTheDocument();

    // Refresh times returns EGP 470 -> must flag price change explicitly!
    await user.click(screen.getByRole("button", { name: /Refresh times/i }));
    await waitFor(() => {
      expect(screen.getByText(/Times updated since your selection/i)).toBeInTheDocument();
      expect(screen.getByText(/420.*470/i)).toBeInTheDocument();
    });
  });

  it("P07 & P08: preserves general phone contact when availability fails and warns when phone is missing", () => {
    const { rerender } = render(
      <PitchDetailClient
        locale="en"
        pitch={SAMPLE_PITCH}
        initialDate="2026-12-24"
        todayIsoDate="2026-12-24"
        initialSlotsResult={null}
        initialSlotsError="Network failure"
        source="review_fixture"
      />
    );
    expect(screen.getByText(/Could not load times for this day/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Call for general availability/i })).toBeInTheDocument();
    expect(screen.getByText("01000000901")).toBeInTheDocument();

    rerender(
      <PitchDetailClient
        locale="en"
        pitch={{
          ...SAMPLE_PITCH,
          venue: { ...SAMPLE_PITCH.venue, phone: null },
        }}
        initialDate="2026-12-24"
        todayIsoDate="2026-12-24"
        initialSlotsResult={SAMPLE_OVERNIGHT_SLOTS}
        initialSlotsError={null}
        source="review_fixture"
      />
    );
    expect(screen.getByText(/Phone number unavailable/i)).toBeInTheDocument();
  });
});
