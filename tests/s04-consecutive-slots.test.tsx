import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PitchDetailClient } from "@/features/discovery/components/PitchDetailClient";
import type { PlayerPitchDetail } from "@/features/discovery/adapters/types";
import type {
  PlayingDateAvailabilityPayload,
  ResolvedPlayingSlot,
} from "@/features/discovery/playing-date";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/en/pitches/134",
  useSearchParams: () => new URLSearchParams(),
}));

const PITCH_134_SAMPLE: PlayerPitchDetail = {
  id: 134,
  name: "Champions 7-a-side",
  description: "Outdoor floodlit pitch",
  sportType: "football",
  courtSize: "7v7",
  surfaceType: "Artificial Grass",
  isIndoor: false,
  onlineDayPrice: 255,
  onlineNightPrice: 335,
  nightStartAt: "17:00",
  openingTime: "08:00",
  closingTime: "23:00",
  slotDurationMinutes: 60,
  venueTimeZone: "Africa/Cairo",
  currency: "EGP",
  countryCode: "EG",
  amenities: ["Night lighting"],
  images: [],
  videos: [],
  distanceKm: null,
  venue: {
    id: 45,
    name: "Safwa Maamoura",
    city: "Alexandria",
    address: "Sports Street",
    phone: "01200000045",
    description: null,
    logoUrl: null,
    latitude: null,
    longitude: null,
  },
};

function makeSlot(
  overrides: Partial<ResolvedPlayingSlot> & {
    id: number;
    actualDate: string;
    startTime: string;
    endTime: string;
  }
): ResolvedPlayingSlot {
  const endActualDate =
    overrides.endActualDate ??
    (overrides.endTime <= overrides.startTime
      ? addOneDay(overrides.actualDate)
      : overrides.actualDate);
  return {
    operatingDate: overrides.actualDate,
    isOvernightRollover: false,
    unresolvedDateReason: null,
    timeLabel: `${overrides.startTime} - ${overrides.endTime}`,
    onlinePrice: 335,
    currency: "EGP",
    endActualDate,
    endsOnNextCalendarDay: endActualDate !== overrides.actualDate,
    eligibility: "selectable",
    ...overrides,
  };
}

function addOneDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(
    dt.getUTCDate()
  ).padStart(2, "0")}`;
}

function makePayload(
  playingDate: string,
  slots: ResolvedPlayingSlot[],
  extra?: Partial<PlayingDateAvailabilityPayload>
): PlayingDateAvailabilityPayload {
  return {
    playingDate,
    pitch: { id: 134, name: "Champions 7-a-side" },
    coverageStatus: "complete",
    partialReasons: [],
    requestedOperatingDates: [playingDate],
    failedOperatingDates: [],
    skippedOperatingDates: [],
    slots,
    ...extra,
  };
}

const DEC_28_LIVE_LIKE = makePayload("2026-12-28", [
  makeSlot({ id: 146739, actualDate: "2026-12-28", startTime: "16:00", endTime: "17:00", onlinePrice: 255 }),
  // Gap: 17:00–19:00 unavailable!
  makeSlot({ id: 146742, actualDate: "2026-12-28", startTime: "19:00", endTime: "20:00", onlinePrice: 335 }),
  makeSlot({ id: 146743, actualDate: "2026-12-28", startTime: "20:00", endTime: "21:00", onlinePrice: 335 }),
  makeSlot({ id: 146744, actualDate: "2026-12-28", startTime: "21:00", endTime: "22:00", onlinePrice: 335 }),
  makeSlot({ id: 146745, actualDate: "2026-12-28", startTime: "22:00", endTime: "23:00", onlinePrice: 335 }),
]);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("S04 consecutive slot selection — PitchDetailClient regression suite", () => {
  it("selects two adjacent slots (19:00–20:00 + 20:00–21:00 = 120 min, EGP 670), updates summary & mobile bar, supports reverse extension, endpoint trim, and clear", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_134_SAMPLE}
        initialDate="2026-12-28"
        todayIsoDate="2026-12-28"
        initialAvailability={DEC_28_LIVE_LIKE}
        initialSlotsError={null}
        source="live"
      />
    );

    const slot19 = screen.getByRole("button", { name: /7:00 PM.*8:00 PM/i });
    const slot20 = screen.getByRole("button", { name: /8:00 PM.*9:00 PM/i });
    const slot21 = screen.getByRole("button", { name: /9:00 PM.*10:00 PM/i });

    // Reverse selection: pick 20:00 first, then prepend 19:00
    await user.click(slot20);
    await user.click(slot19);

    expect(slot19).toHaveAttribute("aria-pressed", "true");
    expect(slot20).toHaveAttribute("aria-pressed", "true");

    const summary = document.getElementById("s04-contact-section")!;
    expect(within(summary).getByText(/7:00 PM.*9:00 PM/i)).toBeInTheDocument();
    expect(within(summary).getByText(/120\s*min/i)).toBeInTheDocument();
    expect(within(summary).getByText(/670/)).toBeInTheDocument();
    expect(within(summary).getByText(/never creates a reservation/i)).toBeInTheDocument();

    // Mobile sticky bar matches desktop summary
    const mobileBar = container.querySelector('[data-mobile-selection-bar="true"]')!;
    expect(mobileBar).not.toBeNull();
    expect(mobileBar).toHaveTextContent(/7:00 PM.*9:00 PM/i);
    expect(mobileBar).toHaveTextContent(/120\s*min/i);
    expect(mobileBar).toHaveTextContent(/670/);

    // Extend forward to 21:00 -> 3 slots (180 min, 1,005)
    await user.click(slot21);
    expect(slot21).toHaveAttribute("aria-pressed", "true");
    expect(within(summary).getByText(/180\s*min/i)).toBeInTheDocument();
    expect(within(summary).getByText(/1,005|1005/)).toBeInTheDocument();

    // Clicking middle slot (20:00) MUST NOT split the range into a gap!
    await user.click(slot20);
    expect(slot19).toHaveAttribute("aria-pressed", "true");
    expect(slot20).toHaveAttribute("aria-pressed", "true");
    expect(slot21).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByText(/Cannot remove a middle slot and split the range/i)
    ).toBeInTheDocument();

    // Trim end (21:00) -> back to 120 min, 670
    await user.click(slot21);
    expect(slot21).toHaveAttribute("aria-pressed", "false");
    expect(within(summary).getByText(/120\s*min/i)).toBeInTheDocument();
    expect(within(summary).getByText(/670/)).toBeInTheDocument();

    // Clear all
    await user.click(within(summary).getByRole("button", { name: /Clear selection/i }));
    expect(slot19).toHaveAttribute("aria-pressed", "false");
    expect(slot20).toHaveAttribute("aria-pressed", "false");
    expect(container.querySelector('[data-mobile-selection-bar="true"]')).toBeNull();
  });

  it("rejects non-adjacent slot across a hidden gap (16:00 + 19:00) while preserving current selection and explaining how to start over", async () => {
    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_134_SAMPLE}
        initialDate="2026-12-28"
        todayIsoDate="2026-12-28"
        initialAvailability={DEC_28_LIVE_LIKE}
        initialSlotsError={null}
        source="live"
      />
    );

    const slot16 = screen.getByRole("button", { name: /4:00 PM.*5:00 PM/i });
    const slot19 = screen.getByRole("button", { name: /7:00 PM.*8:00 PM/i });

    await user.click(slot16);
    await user.click(slot19);

    expect(slot16).toHaveAttribute("aria-pressed", "true");
    expect(slot19).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByText(/Only back-to-back consecutive slots can be combined/i)
    ).toBeInTheDocument();
  });

  it("sums mixed exact decimal prices without float errors, supports 90-minute slots, and withholds total on missing price or mixed currency", async () => {
    const user = userEvent.setup();
    const mixedPayload = makePayload("2026-12-28", [
      makeSlot({ id: 1, actualDate: "2026-12-28", startTime: "18:00", endTime: "19:30", onlinePrice: 300.1 }),
      makeSlot({ id: 2, actualDate: "2026-12-28", startTime: "19:30", endTime: "21:00", onlinePrice: 350.2 }),
    ]);

    const { rerender } = render(
      <PitchDetailClient
        locale="en"
        pitch={{ ...PITCH_134_SAMPLE, slotDurationMinutes: 90 }}
        initialDate="2026-12-28"
        todayIsoDate="2026-12-28"
        initialAvailability={mixedPayload}
        initialSlotsError={null}
        source="live"
      />
    );

    await user.click(screen.getByRole("button", { name: /6:00 PM.*7:30 PM/i }));
    await user.click(screen.getByRole("button", { name: /7:30 PM.*9:00 PM/i }));

    const summary = document.getElementById("s04-contact-section")!;
    expect(within(summary).getByText(/180\s*min/i)).toBeInTheDocument();
    expect(within(summary).getByText(/650\.30|650\.3/)).toBeInTheDocument();

    // Missing price in one slot -> withhold total!
    const missingPricePayload = makePayload("2026-12-28", [
      makeSlot({ id: 1, actualDate: "2026-12-28", startTime: "18:00", endTime: "19:30", onlinePrice: 300 }),
      makeSlot({ id: 2, actualDate: "2026-12-28", startTime: "19:30", endTime: "21:00", onlinePrice: null }),
    ]);

    rerender(
      <PitchDetailClient
        key="missing-price"
        locale="en"
        pitch={{ ...PITCH_134_SAMPLE, slotDurationMinutes: 90 }}
        initialDate="2026-12-28"
        todayIsoDate="2026-12-28"
        initialAvailability={missingPricePayload}
        initialSlotsError={null}
        source="live"
      />
    );
    await user.click(screen.getByRole("button", { name: /6:00 PM.*7:30 PM/i }));
    await user.click(screen.getByRole("button", { name: /7:30 PM.*9:00 PM/i }));
    expect(
      within(document.getElementById("s04-contact-section")!).getByText(
        /Total unavailable — confirm final price with the venue/i
      )
    ).toBeInTheDocument();
  });

  it("supports explicit midnight next-day continuation without automatic prefetch and combines exact end-to-start instant only", async () => {
    const dec28Late = makePayload("2026-12-28", [
      makeSlot({
        id: 201,
        actualDate: "2026-12-28",
        endActualDate: "2026-12-29",
        endsOnNextCalendarDay: true,
        startTime: "23:00",
        endTime: "00:00",
        onlinePrice: 335,
      }),
    ]);

    const dec29Early = makePayload("2026-12-29", [
      makeSlot({
        id: 202,
        operatingDate: "2026-12-28",
        actualDate: "2026-12-29",
        isOvernightRollover: true,
        startTime: "00:00",
        endTime: "01:00",
        onlinePrice: 350,
      }),
      makeSlot({
        id: 203,
        operatingDate: "2026-12-28",
        actualDate: "2026-12-29",
        isOvernightRollover: true,
        startTime: "02:00",
        endTime: "03:00",
        onlinePrice: 350,
      }),
    ]);

    const fetchSpy = vi.fn(async (url: string | URL | Request) => {
      expect(String(url)).toContain("playing_date=2026-12-29");
      return new Response(
        JSON.stringify({ ok: true, source: "live", data: dec29Early }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });
    vi.stubGlobal("fetch", fetchSpy);

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={{ ...PITCH_134_SAMPLE, openingTime: "18:00", closingTime: "03:00" }}
        initialDate="2026-12-28"
        todayIsoDate="2026-12-28"
        initialAvailability={dec28Late}
        initialSlotsError={null}
        source="live"
      />
    );

    // Zero automatic prefetch on mount!
    expect(fetchSpy).not.toHaveBeenCalled();

    // Select 23:00–00:00 -> explicit button appears to load after midnight (2026-12-29)
    await user.click(screen.getByRole("button", { name: /11:00 PM.*12:00 AM/i }));
    const loadNextBtn = screen.getByRole("button", { name: /Load times after midnight/i });
    expect(fetchSpy).not.toHaveBeenCalled();

    await user.click(loadNextBtn);
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));

    // Only exact matching start (00:00–01:00) is offered as continuation (02:00–03:00 excluded from continuation)
    const slot00 = await screen.findByRole("button", { name: /12:00 AM.*1:00 AM/i });
    expect(screen.queryByRole("button", { name: /2:00 AM.*3:00 AM/i })).not.toBeInTheDocument();

    await user.click(slot00);
    const summary = document.getElementById("s04-contact-section")!;
    expect(within(summary).getByText(/120\s*min/i)).toBeInTheDocument();
    expect(within(summary).getByText(/685/)).toBeInTheDocument();
    expect(summary.textContent).toMatch(/Dec 28/i);
    expect(summary.textContent).toMatch(/Dec 29/i);
  });

  it("revalidates every slot on refresh, names the specific changed/disappeared slot, never silently shortens, and requires review before calling", async () => {
    const updatedPricePayload = makePayload("2026-12-28", [
      makeSlot({ id: 146742, actualDate: "2026-12-28", startTime: "19:00", endTime: "20:00", onlinePrice: 335 }),
      makeSlot({ id: 146743, actualDate: "2026-12-28", startTime: "20:00", endTime: "21:00", onlinePrice: 380 }),
    ]);
    const slotGonePayload = makePayload("2026-12-28", [
      makeSlot({ id: 146742, actualDate: "2026-12-28", startTime: "19:00", endTime: "20:00", onlinePrice: 335 }),
      // 20:00–21:00 disappeared!
    ]);

    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: true, source: "live", data: updatedPricePayload }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: true, source: "live", data: slotGonePayload }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    vi.stubGlobal("fetch", fetchSpy);

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_134_SAMPLE}
        initialDate="2026-12-28"
        todayIsoDate="2026-12-28"
        initialAvailability={DEC_28_LIVE_LIKE}
        initialSlotsError={null}
        source="live"
      />
    );

    await user.click(screen.getByRole("button", { name: /7:00 PM.*8:00 PM/i }));
    await user.click(screen.getByRole("button", { name: /8:00 PM.*9:00 PM/i }));
    expect(screen.getByRole("link", { name: /Call to confirm time and price/i })).toBeInTheDocument();

    // Refresh #1: second slot (20:00–21:00) price changed 335 -> 380
    await user.click(screen.getByRole("button", { name: /Refresh times/i }));
    await waitFor(() => {
      expect(screen.getByText(/8:00 PM.*9:00 PM.*335.*380/i)).toBeInTheDocument();
    });
    // Must require review before time-specific call action is re-enabled!
    expect(
      screen.queryByRole("link", { name: /Call to confirm time and price/i })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Call for general availability/i })
    ).toBeInTheDocument();

    // Accept/review updated price -> total becomes 335 + 380 = 715
    await user.click(screen.getByRole("button", { name: /Confirm updated price|Accept updated/i }));
    const summary = document.getElementById("s04-contact-section")!;
    expect(within(summary).getByText(/715/)).toBeInTheDocument();
    expect(within(summary).getByRole("link", { name: /Call to confirm time and price/i })).toBeInTheDocument();

    // Refresh #2: second slot disappeared -> must NOT silently shorten to 19:00–20:00!
    await user.click(screen.getByRole("button", { name: /Refresh times/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/8:00 PM.*9:00 PM.*no longer in the online list/i)
      ).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("link", { name: /Call to confirm time and price/i })
    ).not.toBeInTheDocument();
  });

  it("covers pure range edge cases: mixed currency, free zero prices, overlap, pitch mismatch, Arabic RTL live region, and refresh failure", async () => {
    const { evaluateRangeToggle, summarizeSlotRange } = await import(
      "@/features/discovery/slot-range"
    );

    const freeSlot = makeSlot({ id: 1, actualDate: "2026-12-28", startTime: "18:00", endTime: "19:00", onlinePrice: 0, currency: "EGP" });
    const paidSlot = makeSlot({ id: 2, actualDate: "2026-12-28", startTime: "19:00", endTime: "20:00", onlinePrice: 200, currency: "EGP" });
    const usdSlot = makeSlot({ id: 3, actualDate: "2026-12-28", startTime: "20:00", endTime: "21:00", onlinePrice: 10, currency: "USD" });
    const overlapSlot = makeSlot({ id: 4, actualDate: "2026-12-28", startTime: "18:30", endTime: "19:30", onlinePrice: 150, currency: "EGP" });

    // Free (0) + 200 = exact 200 EGP
    const freePlusPaid = summarizeSlotRange([freeSlot, paidSlot], "EGP");
    expect(freePlusPaid?.totalPriceState).toBe("exact");
    expect(freePlusPaid?.totalMinorUnits).toBe(20000);
    expect(freePlusPaid?.totalExactString).toBe("200");

    // Mixed currencies withhold total
    const mixedCurr = summarizeSlotRange([paidSlot, usdSlot], "EGP");
    expect(mixedCurr?.totalPriceState).toBe("mixed_currency");
    expect(mixedCurr?.totalOnlinePrice).toBeNull();
    expect(mixedCurr?.currency).toBeNull();

    // Overlap rejected without clearing
    const overlapOutcome = evaluateRangeToggle([freeSlot], overlapSlot);
    expect(overlapOutcome.action).toBe("rejected");
    expect(overlapOutcome.reason).toBe("overlap");
    expect(overlapOutcome.range).toHaveLength(1);

    // Pitch mismatch rejected
    const pitchMismatch = evaluateRangeToggle([freeSlot], paidSlot, {
      expectedPitchId: 134,
      candidatePitchId: 999,
    });
    expect(pitchMismatch.action).toBe("rejected");
    expect(pitchMismatch.reason).toBe("pitch_mismatch");

    // Arabic RTL component feedback & refresh failure keeps unverified snapshot
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("error", { status: 502 }))
    );

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="ar"
        pitch={PITCH_134_SAMPLE}
        initialDate="2026-12-28"
        todayIsoDate="2026-12-28"
        initialAvailability={DEC_28_LIVE_LIKE}
        initialSlotsError={null}
        source="live"
      />
    );

    const slots = screen.getAllByRole("button", { name: /335/ });
    await user.click(slots[0]);
    await user.click(slots[1]);
    const arSummary = document.getElementById("s04-contact-section")!;
    expect(within(arSummary).getByText(/فترتين متتاليتين/)).toBeInTheDocument();
    expect(within(arSummary).getByText(/670/)).toBeInTheDocument();

    // Screen-reader polite announcement updated in Arabic
    const liveRegion = document.querySelector('[aria-live="polite"]');
    expect(liveRegion?.textContent).toMatch(/120/);

    // Refresh fails -> snapshot kept as unverified, time-specific CTA withheld
    await user.click(screen.getByRole("button", { name: /تحديث المواعيد/ }));
    await waitFor(() => {
      expect(screen.getByText(/تعذّر تأكيد الميعاد المختار حالياً/)).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("link", { name: /اتصل لتأكيد الميعاد والسعر/ })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /اتصل للاستفسار العام عن التوفر/ })
    ).toBeInTheDocument();
  });

  it("ignores stale out-of-order refresh responses so late data never overwrites the latest range check", async () => {
    let resolveFirst!: (value: Response) => void;
    let resolveSecond!: (value: Response) => void;
    const firstPromise = new Promise<Response>((r) => {
      resolveFirst = r;
    });
    const secondPromise = new Promise<Response>((r) => {
      resolveSecond = r;
    });

    const fetchSpy = vi
      .fn()
      .mockReturnValueOnce(firstPromise)
      .mockReturnValueOnce(secondPromise);
    vi.stubGlobal("fetch", fetchSpy);

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_134_SAMPLE}
        initialDate="2026-12-28"
        todayIsoDate="2026-12-28"
        initialAvailability={DEC_28_LIVE_LIKE}
        initialSlotsError={null}
        source="live"
      />
    );

    await user.click(screen.getByRole("button", { name: /7:00 PM.*8:00 PM/i }));
    await user.click(screen.getByRole("button", { name: /8:00 PM.*9:00 PM/i }));

    // Trigger refresh #1 (stale, returns EGP 999) via button, then refresh #2 (latest, returns unchanged 335) via visibilitychange
    const refreshBtn = screen.getByRole("button", { name: /Refresh times/i });
    await user.click(refreshBtn);
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    // Resolve latest (#2) first -> verified at 670
    resolveSecond(
      new Response(JSON.stringify({ ok: true, source: "live", data: DEC_28_LIVE_LIKE }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Call to confirm time and price/i })).toBeInTheDocument();
    });

    // Now resolve stale (#1) with EGP 999 -> MUST be ignored!
    const stalePayload = makePayload("2026-12-28", [
      makeSlot({ id: 146742, actualDate: "2026-12-28", startTime: "19:00", endTime: "20:00", onlinePrice: 999 }),
      makeSlot({ id: 146743, actualDate: "2026-12-28", startTime: "20:00", endTime: "21:00", onlinePrice: 335 }),
    ]);
    resolveFirst(
      new Response(JSON.stringify({ ok: true, source: "live", data: stalePayload }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    // Flush microtasks and confirm stale 999 never took effect
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText(/999/)).not.toBeInTheDocument();
    expect(within(document.getElementById("s04-contact-section")!).getByText(/670/)).toBeInTheDocument();
  });

  it("extends through 23:00–00:00 → 00:00–01:00 → 01:00–02:00 (180 min) while excluding a gap slot (03:00–04:00)", async () => {
    const night = makePayload("2026-12-28", [
      makeSlot({ id: 301, actualDate: "2026-12-28", endActualDate: "2026-12-29", endsOnNextCalendarDay: true, startTime: "23:00", endTime: "00:00", onlinePrice: 300 }),
    ]);
    const nextNight = makePayload("2026-12-29", [
      makeSlot({ id: 302, operatingDate: "2026-12-28", actualDate: "2026-12-29", isOvernightRollover: true, startTime: "00:00", endTime: "01:00", onlinePrice: 320 }),
      makeSlot({ id: 303, operatingDate: "2026-12-28", actualDate: "2026-12-29", isOvernightRollover: true, startTime: "01:00", endTime: "02:00", onlinePrice: 340 }),
      // Gap at 02:00–03:00
      makeSlot({ id: 304, operatingDate: "2026-12-28", actualDate: "2026-12-29", isOvernightRollover: true, startTime: "03:00", endTime: "04:00", onlinePrice: 340 }),
    ]);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, source: "live", data: nextNight }), { status: 200, headers: { "Content-Type": "application/json" } })));

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={{ ...PITCH_134_SAMPLE, openingTime: "18:00", closingTime: "04:00" }}
        initialDate="2026-12-28"
        todayIsoDate="2026-12-28"
        initialAvailability={night}
        initialSlotsError={null}
        source="live"
      />
    );

    await user.click(screen.getByRole("button", { name: /11:00 PM.*12:00 AM/i }));
    await user.click(screen.getByRole("button", { name: /Load times after midnight/i }));
    await user.click(await screen.findByRole("button", { name: /12:00 AM.*1:00 AM/i }));
    const slot01 = await screen.findByRole("button", { name: /1:00 AM.*2:00 AM/i });
    expect(screen.queryByRole("button", { name: /3:00 AM.*4:00 AM/i })).not.toBeInTheDocument();

    await user.click(slot01);
    const summary = document.getElementById("s04-contact-section")!;
    expect(within(summary).getByText(/180\s*min/i)).toBeInTheDocument();
    expect(within(summary).getByText(/960/)).toBeInTheDocument();
    expect(summary.textContent).toMatch(/Dec 28/i);
    expect(summary.textContent).toMatch(/Dec 29/i);
    expect(screen.queryByRole("button", { name: /3:00 AM.*4:00 AM/i })).not.toBeInTheDocument();
  });

  it("tracks repeated price changes (335→380→400) against last accepted price and distinguishes failed continuation reads from removal", async () => {
    const p380 = makePayload("2026-12-28", DEC_28_LIVE_LIKE.slots.map((s) => (s.id === 146743 ? { ...s, onlinePrice: 380 } : s)));
    const p400 = makePayload("2026-12-28", DEC_28_LIVE_LIKE.slots.map((s) => (s.id === 146743 ? { ...s, onlinePrice: 400 } : s)));

    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, source: "live", data: p380 }), { status: 200, headers: { "Content-Type": "application/json" } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, source: "live", data: p400 }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchSpy);

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_134_SAMPLE}
        initialDate="2026-12-28"
        todayIsoDate="2026-12-28"
        initialAvailability={DEC_28_LIVE_LIKE}
        initialSlotsError={null}
        source="live"
      />
    );

    await user.click(screen.getByRole("button", { name: /7:00 PM.*8:00 PM/i }));
    await user.click(screen.getByRole("button", { name: /8:00 PM.*9:00 PM/i }));

    // Refresh #1: 335 -> 380 (latest total 715, pending review)
    await user.click(screen.getByRole("button", { name: /Refresh times/i }));
    await waitFor(() => expect(screen.getByText(/335.*380/)).toBeInTheDocument());
    expect(within(document.getElementById("s04-contact-section")!).getByText(/715/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Call to confirm time and price/i })).not.toBeInTheDocument();

    // Refresh #2: 380 -> 400 (still compared against last accepted 335 -> 400, latest total 735)
    await user.click(screen.getByRole("button", { name: /Refresh times/i }));
    await waitFor(() => expect(screen.getByText(/335.*400/)).toBeInTheDocument());
    expect(within(document.getElementById("s04-contact-section")!).getByText(/735/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Call to confirm time and price/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Call for general availability/i })).toBeInTheDocument();

    // Accept updated price -> total 735 confirmed and call link unlocked
    await user.click(screen.getByRole("button", { name: /Confirm updated price/i }));
    expect(screen.getByRole("link", { name: /Call to confirm time and price/i })).toBeInTheDocument();
  });

  it("distinguishes failed continuation refresh from confirmed removal and ignores late continuation load after clear", async () => {
    const night = makePayload("2026-12-28", [
      makeSlot({ id: 401, actualDate: "2026-12-28", endActualDate: "2026-12-29", endsOnNextCalendarDay: true, startTime: "23:00", endTime: "00:00", onlinePrice: 300 }),
    ]);
    const nextNight = makePayload("2026-12-29", [
      makeSlot({ id: 402, operatingDate: "2026-12-28", actualDate: "2026-12-29", isOvernightRollover: true, startTime: "00:00", endTime: "01:00", onlinePrice: 320 }),
    ]);

    let resolveLateCont!: (value: Response) => void;
    const fetchSpy = vi
      .fn()
      // 1st: explicit load next day succeeds
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, source: "live", data: nextNight }), { status: 200, headers: { "Content-Type": "application/json" } }))
      // 2nd & 3rd: refresh fetches dec28 (ok) and dec29 (502 failure)
      .mockImplementationOnce(async (url: string | URL | Request) =>
        String(url).includes("2026-12-29")
          ? new Response("Bad Gateway", { status: 502 })
          : new Response(JSON.stringify({ ok: true, source: "live", data: night }), { status: 200, headers: { "Content-Type": "application/json" } })
      )
      .mockImplementationOnce(async (url: string | URL | Request) =>
        String(url).includes("2026-12-29")
          ? new Response("Bad Gateway", { status: 502 })
          : new Response(JSON.stringify({ ok: true, source: "live", data: night }), { status: 200, headers: { "Content-Type": "application/json" } })
      )
      // 4th: late continuation load after clear
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveLateCont = resolve; }));
    vi.stubGlobal("fetch", fetchSpy);

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={{ ...PITCH_134_SAMPLE, openingTime: "18:00", closingTime: "03:00" }}
        initialDate="2026-12-28"
        todayIsoDate="2026-12-28"
        initialAvailability={night}
        initialSlotsError={null}
        source="live"
      />
    );

    await user.click(screen.getByRole("button", { name: /11:00 PM.*12:00 AM/i }));
    await user.click(screen.getByRole("button", { name: /Load times after midnight/i }));
    await user.click(await screen.findByRole("button", { name: /12:00 AM.*1:00 AM/i }));

    // Refresh where next-day fails -> button disabled & unverified (NOT "no longer in the online list")
    await user.click(screen.getByRole("button", { name: /Refresh times/i }));
    await waitFor(() => {
      expect(screen.getByText(/could not be verified right now/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/no longer in the online list/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /12:00 AM.*1:00 AM/i })).toBeDisabled();
    expect(screen.queryByRole("link", { name: /Call to confirm time and price/i })).not.toBeInTheDocument();

    // Clear, re-select 23:00, start continuation load, clear again before it resolves
    await user.click(within(document.getElementById("s04-contact-section")!).getByRole("button", { name: /Clear selection/i }));
    await user.click(screen.getByRole("button", { name: /11:00 PM.*12:00 AM/i }));
    await user.click(screen.getByRole("button", { name: /Load times after midnight/i }));
    await user.click(within(document.getElementById("s04-contact-section")!).getByRole("button", { name: /Clear selection/i }));

    resolveLateCont(new Response(JSON.stringify({ ok: true, source: "live", data: nextNight }), { status: 200, headers: { "Content-Type": "application/json" } }));
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByRole("button", { name: /12:00 AM.*1:00 AM/i })).not.toBeInTheDocument();
    expect(document.querySelectorAll("button[aria-pressed=true]").length).toBe(0);
  });

  it("recovers cleanly after mixed price change + failed next-day read, stale unselected midnight reload, and failed refresh before price acceptance", async () => {
    const day = "2026-12-28";
    const tom = "2026-12-29";
    const s22 = makeSlot({ id: 501, actualDate: day, startTime: "22:00", endTime: "23:00", onlinePrice: 300 });
    const s23 = makeSlot({ id: 502, actualDate: day, endActualDate: tom, endsOnNextCalendarDay: true, startTime: "23:00", endTime: "00:00", onlinePrice: 335 });
    const s00 = makeSlot({ id: 503, operatingDate: day, actualDate: tom, isOvernightRollover: true, startTime: "00:00", endTime: "01:00", onlinePrice: 335 });

    const startDay = makePayload(day, [s22, s23]);
    const changedDay = makePayload(day, [s22, { ...s23, onlinePrice: 380 }]);
    const nextDay = makePayload(tom, [s00]);

    let failNext = true;
    const fetchSpy = vi.fn(async (url: string | URL | Request) => {
      if (String(url).includes(`playing_date=${tom}`)) {
        if (failNext) {
          throw new Error("next day offline");
        }
        return new Response(JSON.stringify({ ok: true, source: "live", data: nextDay }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify({ ok: true, source: "live", data: changedDay }), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchSpy);

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={{ ...PITCH_134_SAMPLE, openingTime: "18:00", closingTime: "03:00" }}
        initialDate={day}
        todayIsoDate={day}
        initialAvailability={startDay}
        initialSlotsError={null}
        source="live"
      />
    );

    // 1. Load next day successfully, select 23:00 + 00:00, then fail next-day read while 23:00 price changes 335 -> 380
    failNext = false;
    await user.click(screen.getByRole("button", { name: /11:00 PM.*12:00 AM/i }));
    await user.click(screen.getByRole("button", { name: /Load times after midnight/i }));
    await user.click(await screen.findByRole("button", { name: /12:00 AM.*1:00 AM/i }));

    failNext = true;
    await user.click(screen.getByRole("button", { name: /Refresh times/i }));
    await waitFor(() => expect(screen.getByText(/could not be verified right now/i)).toBeInTheDocument());
    expect(screen.queryByRole("link", { name: /Call to confirm time and price/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Confirm updated price/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Call for general availability/i })).toBeInTheDocument();

    // Recover via inline Retry once next day is back online -> price review MUST STILL be required before calling!
    failNext = false;
    await user.click(screen.getByRole("button", { name: /^Retry$/i }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Confirm updated price/i })).toBeInTheDocument());
    expect(screen.queryByRole("link", { name: /Call to confirm time and price/i })).not.toBeInTheDocument();

    // Confirm updated price -> total 380 + 335 = 715 unlocked
    await user.click(screen.getByRole("button", { name: /Confirm updated price/i }));
    expect(within(document.getElementById("s04-contact-section")!).getByText(/715/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Call to confirm time and price/i })).toBeInTheDocument();

    // Clear resets everything cleanly and next selection works
    await user.click(within(document.getElementById("s04-contact-section")!).getByRole("button", { name: /Clear selection/i }));
    await user.click(screen.getByRole("button", { name: /10:00 PM.*11:00 PM/i }));
    expect(screen.getByRole("link", { name: /Call to confirm time and price/i })).toBeInTheDocument();
  });
});
