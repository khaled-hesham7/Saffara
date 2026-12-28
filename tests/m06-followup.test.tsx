import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExploreClient } from "@/features/discovery/components/ExploreClient";
import { PitchDetailClient } from "@/features/discovery/components/PitchDetailClient";
import type {
  ExplorePitchesResult,
  PlayerPitchDetail,
} from "@/features/discovery/adapters/types";
import { getDiscoveryCopy } from "@/features/discovery/copy";
import { getAuthCopy } from "@/features/identity/copy";
import type { PlayingDateAvailabilityPayload } from "@/features/discovery/playing-date";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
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

const FRI_COMPLETE: PlayingDateAvailabilityPayload = {
  playingDate: "2027-01-01",
  pitch: { id: 901, name: "Light Arena 1" },
  coverageStatus: "complete",
  partialReasons: [],
  requestedOperatingDates: ["2026-12-31", "2027-01-01"],
  failedOperatingDates: [],
  skippedOperatingDates: [],
  slots: [
    {
      id: 11,
      operatingDate: "2026-12-31",
      actualDate: "2027-01-01",
      isOvernightRollover: true,
      unresolvedDateReason: null,
      startTime: "01:00",
      endTime: "02:00",
      timeLabel: "01:00 - 02:00",
      onlinePrice: 420,
      endActualDate: "2027-01-01",
      endsOnNextCalendarDay: false,
      eligibility: "selectable",
    },
    {
      id: 21,
      operatingDate: "2027-01-01",
      actualDate: "2027-01-01",
      isOvernightRollover: false,
      unresolvedDateReason: null,
      startTime: "23:00",
      endTime: "00:00",
      timeLabel: "23:00 - 00:00",
      onlinePrice: 420,
      endActualDate: "2027-01-02",
      endsOnNextCalendarDay: true,
      eligibility: "selectable",
    },
  ],
};

const EXPLORE_ONE: ExplorePitchesResult = {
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
      startingPrice: 320,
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
  pagination: { currentPage: 1, perPage: 15, total: 1, lastPage: 1 },
  appliedFilters: {
    hasCoordinates: false,
    sportType: null,
    city: "Cairo",
    date: null,
    time: null,
    timeFrom: null,
    timeTo: null,
    sort: null,
  },
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("M06 follow-up UI regression tests (items 2 & 3)", () => {
  it("2a. retains Thursday 01:00 selection as unverified (NOT gone) when Thursday fails, then restores it when Thursday recovers", async () => {
    const thuFailedPayload: PlayingDateAvailabilityPayload = {
      playingDate: "2027-01-01",
      pitch: { id: 901, name: "Light Arena 1" },
      coverageStatus: "partial",
      partialReasons: ["prior_day_failed"],
      requestedOperatingDates: ["2026-12-31", "2027-01-01"],
      failedOperatingDates: ["2026-12-31"],
      skippedOperatingDates: [],
      slots: [FRI_COMPLETE.slots[1]],
    };

    const thuGonePayload: PlayingDateAvailabilityPayload = {
      ...FRI_COMPLETE,
      slots: [FRI_COMPLETE.slots[1]],
    };

    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: true, source: "review_fixture", data: thuFailedPayload }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: true, source: "review_fixture", data: FRI_COMPLETE }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: true, source: "review_fixture", data: thuGonePayload }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    vi.stubGlobal("fetch", fetchSpy);

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_901}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-26"
        initialAvailability={FRI_COMPLETE}
        initialSlotsError={null}
        source="review_fixture"
      />
    );

    // Select Thursday spillover 01:00
    await user.click(screen.getByRole("button", { name: /1:00 AM.*2:00 AM/i }));
    expect(screen.getByRole("link", { name: /Call to confirm time and price/i })).toBeInTheDocument();

    // Refresh #1: Thursday fails, Friday succeeds -> MUST NOT say "no longer in the online list"!
    await user.click(screen.getByRole("button", { name: /Refresh times/i }));
    await waitFor(() => {
      expect(screen.getByText(/Selected time is currently unverified/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/no longer in the online list/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Call to confirm time and price/i })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Call for general availability/i })
    ).toBeInTheDocument();

    // Refresh #2: Thursday succeeds with same identity/time/price -> selection RESTORED!
    await user.click(screen.getByRole("button", { name: /Refresh times/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("link", { name: /Call to confirm time and price/i })
      ).toBeInTheDocument();
    });

    // Refresh #3: Thursday succeeds and genuinely omits 01:00 -> NOW show disappearance message!
    await user.click(screen.getByRole("button", { name: /Refresh times/i }));
    await waitFor(() => {
      expect(screen.getByText(/no longer in the online list/i)).toBeInTheDocument();
    });
  });

  it("2b. explains partial coverage when current day (Friday) fails or starts are unresolved in EN and AR", () => {
    const friFailedPayload: PlayingDateAvailabilityPayload = {
      playingDate: "2027-01-01",
      pitch: { id: 901, name: "Light Arena 1" },
      coverageStatus: "partial",
      partialReasons: ["current_day_failed", "unresolved_slot_dates"],
      requestedOperatingDates: ["2026-12-31", "2027-01-01"],
      failedOperatingDates: ["2027-01-01"],
      skippedOperatingDates: [],
      slots: [FRI_COMPLETE.slots[0]],
    };

    const { rerender } = render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_901}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-26"
        initialAvailability={friFailedPayload}
        initialSlotsError={null}
        source="review_fixture"
      />
    );
    expect(screen.getByText(/Partial availability coverage/i)).toBeInTheDocument();
    expect(screen.getByText(/selected day/i)).toBeInTheDocument();
    expect(screen.getByText(/unresolved/i)).toBeInTheDocument();
    // Independently verified Thursday spillover remains selectable
    expect(screen.getByRole("button", { name: /1:00 AM.*2:00 AM/i })).toBeEnabled();

    rerender(
      <PitchDetailClient
        locale="ar"
        pitch={PITCH_901}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-26"
        initialAvailability={friFailedPayload}
        initialSlotsError={null}
        source="review_fixture"
      />
    );
    expect(screen.getByText(/تغطية جزئية للمواعيد المعروضة/)).toBeInTheDocument();
    expect(screen.getByText(/تعذّر قراءة مواعيد وردية اليوم المختار/)).toBeInTheDocument();
    expect(screen.getByText(/غير محسومة التاريخ/)).toBeInTheDocument();
  });

  it("2c. clears time-specific call action and avoids fake 420->420 notice when time changes 01:00 -> 01:30 with same ID", async () => {
    const shiftedTimePayload: PlayingDateAvailabilityPayload = {
      ...FRI_COMPLETE,
      slots: [
        {
          ...FRI_COMPLETE.slots[0],
          startTime: "01:30",
          endTime: "02:30",
          timeLabel: "01:30 - 02:30",
        },
        FRI_COMPLETE.slots[1],
      ],
    };

    const priceChangedPayload: PlayingDateAvailabilityPayload = {
      ...FRI_COMPLETE,
      slots: [
        {
          ...FRI_COMPLETE.slots[0],
          startTime: "01:30",
          endTime: "02:30",
          timeLabel: "01:30 - 02:30",
          onlinePrice: 450,
        },
        FRI_COMPLETE.slots[1],
      ],
    };

    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: true, source: "review_fixture", data: shiftedTimePayload }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: true, source: "review_fixture", data: priceChangedPayload }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    vi.stubGlobal("fetch", fetchSpy);

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_901}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-26"
        initialAvailability={FRI_COMPLETE}
        initialSlotsError={null}
        source="review_fixture"
      />
    );

    await user.click(screen.getByRole("button", { name: /1:00 AM.*2:00 AM/i }));
    expect(screen.getByRole("link", { name: /Call to confirm time and price/i })).toBeInTheDocument();

    // Refresh #1: same ID 11, same EGP 420, start shifts 01:00 -> 01:30
    await user.click(screen.getByRole("button", { name: /Refresh times/i }));
    await waitFor(() => {
      expect(
        screen.queryByRole("link", { name: /Call to confirm time and price/i })
      ).not.toBeInTheDocument();
    });
    expect(screen.queryByText(/changed from.*420.*to.*420/i)).not.toBeInTheDocument();
    expect(screen.getByText(/time or date changed/i)).toBeInTheDocument();

    // Select 01:30, then test true price change 420 -> 450 on identical time/date/id
    await user.click(screen.getByRole("button", { name: /1:30 AM.*2:30 AM/i }));
    await user.click(screen.getByRole("button", { name: /Refresh times/i }));
    await waitFor(() => {
      expect(screen.getByText(/changed from.*420.*to.*450/i)).toBeInTheDocument();
    });
    // Per S04 consecutive-slot contract, require explicit review before re-enabling time-specific call CTA
    expect(
      screen.queryByRole("link", { name: /Call to confirm time and price/i })
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Confirm updated price/i }));
    expect(screen.getByRole("link", { name: /Call to confirm time and price/i })).toBeInTheDocument();
  });

  it("3. hides stale result count from visible text and live region on Explore failure (EN & AR) while keeping Retry", async () => {
    const fetchSpy = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    vi.stubGlobal("fetch", fetchSpy);

    const user = userEvent.setup();
    const { rerender } = render(
      <ExploreClient
        locale="en"
        initialFilters={{ city: "Cairo", page: 1 }}
        initialResult={EXPLORE_ONE}
        initialError={null}
        initialSource="review_fixture"
        todayIsoDate="2026-12-26"
      />
    );

    expect(screen.getByRole("status")).toHaveTextContent(/Found 1 venue/i);
    await user.click(screen.getByLabelText("Sport"));
    await user.click(await screen.findByRole("option", { name: "Football" }));
    await user.click(screen.getByRole("button", { name: "Apply filters" }));

    await screen.findByRole("button", { name: "Retry" });
    expect(screen.getByRole("status")).not.toHaveTextContent(/Found 1 venue/i);

    rerender(
      <ExploreClient
        locale="ar"
        initialFilters={{ city: "Cairo", page: 1 }}
        initialResult={EXPLORE_ONE}
        initialError="تعذّر تحميل النتائج"
        initialSource="review_fixture"
        todayIsoDate="2026-12-26"
      />
    );
    expect(screen.getByRole("status")).not.toHaveTextContent(/تم العثور على/);
  });

  it("4. hides mobile bottom bar until a valid slot is selected, keeps a single tel: CTA, and uses customer-facing copy", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_901}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-26"
        initialAvailability={FRI_COMPLETE}
        initialSlotsError={null}
        source="review_fixture"
      />
    );

    // Before selecting a slot: no fixed bottom bar to obscure #s04-shift-date during keyboard Tab!
    expect(container.querySelector('[data-mobile-selection-bar="true"]')).toBeNull();
    expect(document.getElementById("s04-shift-date")?.className).toContain("scroll-mb-28");

    // Select a valid slot -> compact jump bar appears, keeping ONE authoritative tel: link
    await user.click(screen.getByRole("button", { name: /1:00 AM.*2:00 AM/i }));
    const bar = container.querySelector('[data-mobile-selection-bar="true"]');
    expect(bar).not.toBeNull();
    expect(bar?.querySelector('a[href="#s04-contact-section"]')).not.toBeNull();
    expect(screen.getAllByRole("link", { name: /Call to confirm time and price/i })).toHaveLength(1);

    // Clear selection -> mobile bar disappears again
    await user.click(screen.getByRole("button", { name: /Clear selection/i }));
    expect(container.querySelector('[data-mobile-selection-bar="true"]')).toBeNull();

    // Customer-facing copy checks (zero dev jargon or clipped example email placeholder)
    const discEn = getDiscoveryCopy("en");
    const discAr = getDiscoveryCopy("ar");
    const authEn = getAuthCopy("en");
    const authAr = getAuthCopy("ar");
    expect(discEn.s05HeroTitle).toBe("Keep every pitch on schedule.");
    expect(discEn.s05TermsTitle).toBe("Pricing tailored to your venue");
    expect(discEn.s05Faq3A).not.toMatch(/placeholder prices/i);
    expect(discAr.s05Faq3A).not.toMatch(/أسعار افتراضية/);
    expect(authEn.identifierPlaceholder).toBe("Phone or email");
    expect(authEn.passwordHintLogin).not.toMatch(/cookie/i);
    expect(authEn.reviewBannerBody).not.toMatch(/cookie/i);
    expect(authAr.passwordHintLogin).not.toMatch(/خادم|كوكي/);
  });
});
