import { act, render, screen, waitFor, within } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BookingStatusClient } from "@/features/checkout/components/BookingStatusClient";
import type { PlayerBooking } from "@/features/checkout/adapters/booking-adapter";
import { PitchDetailClient } from "@/features/discovery/components/PitchDetailClient";
import type { PlayerPitchDetail } from "@/features/discovery/adapters/types";
import type {
  PlayingDateAvailabilityPayload,
  ResolvedPlayingSlot,
} from "@/features/discovery/playing-date";

const pushMock = vi.fn();
const refreshMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock, replace: vi.fn() }),
  usePathname: () => "/en/pitches/1",
  useSearchParams: () => new URLSearchParams("date=2027-01-03"),
}));

const quoteMock = vi.fn();
vi.mock("@/features/checkout/client/quote-api", () => ({
  fetchSlotQuoteClient: (...args: unknown[]) => quoteMock(...args),
}));

const checkoutActionMock = vi.fn();
vi.mock("@/actions/checkout/create-checkout-action", () => ({
  createCheckoutAction: (...args: unknown[]) => checkoutActionMock(...args),
}));

const fetchBookingMock = vi.fn();
const fetchBookingsPageMock = vi.fn();
vi.mock("@/features/checkout/client/booking-api", () => ({
  fetchPlayerBookingClient: (...args: unknown[]) => fetchBookingMock(...args),
  fetchPlayerBookingsPageClient: (...args: unknown[]) => fetchBookingsPageMock(...args),
}));

const PITCH_1: PlayerPitchDetail = {
  id: 1,
  name: "Stars 5-a-side",
  description: "Night pitch",
  sportType: "football",
  courtSize: "5x5",
  surfaceType: "Artificial Grass",
  isIndoor: false,
  onlineDayPrice: 220,
  onlineNightPrice: 260,
  nightStartAt: "17:00",
  openingTime: "22:00",
  closingTime: "02:00",
  slotDurationMinutes: 60,
  venueTimeZone: "Africa/Cairo",
  currency: "EGP",
  countryCode: "EG",
  amenities: ["lighting"],
  images: [],
  videos: [],
  distanceKm: null,
  venue: {
    id: 1,
    name: "Nasr City Arena",
    city: "Cairo",
    address: "Sports Street",
    phone: "01200000001",
    description: null,
    logoUrl: null,
    latitude: null,
    longitude: null,
  },
};

const SLOT_22: ResolvedPlayingSlot = {
  id: 3,
  operatingDate: "2027-01-03",
  actualDate: "2027-01-03",
  endActualDate: "2027-01-03",
  endsOnNextCalendarDay: false,
  isOvernightRollover: false,
  unresolvedDateReason: null,
  timeLabel: null,
  startTime: "22:00",
  endTime: "23:00",
  durationMinutes: 60,
  onlinePrice: 260,
  currency: "EGP",
  eligibility: "selectable",
};

const SLOT_23: ResolvedPlayingSlot = {
  id: 2,
  operatingDate: "2027-01-03",
  actualDate: "2027-01-03",
  endActualDate: "2027-01-04",
  endsOnNextCalendarDay: true,
  isOvernightRollover: false,
  unresolvedDateReason: null,
  timeLabel: null,
  startTime: "23:00",
  endTime: "00:00",
  durationMinutes: 60,
  onlinePrice: 260,
  currency: "EGP",
  eligibility: "selectable",
};

const AVAILABILITY: PlayingDateAvailabilityPayload = {
  playingDate: "2027-01-03",
  pitch: { id: 1, name: "Stars 5-a-side" },
  coverageStatus: "complete",
  partialReasons: [],
  requestedOperatingDates: ["2027-01-03"],
  failedOperatingDates: [],
  skippedOperatingDates: [],
  slots: [SLOT_22, SLOT_23],
};

const GROUPED_QUOTE = {
  slotId: 3,
  slotIds: [3, 2],
  periodCount: 2,
  durationMinutes: 120,
  hasGroupedBreakdown: true,
  currency: "EGP",
  precision: 2,
  totalPrice: "520.00",
  depositAmount: "100.00",
  remainingAmount: "420.00",
  totalMinorUnits: 52000,
  depositMinorUnits: 10000,
  remainingMinorUnits: 42000,
  isFullPaymentDue: false,
  cancellationDeadlineHours: 6,
  slots: [
    { id: 3, operatingDate: "2027-01-03", startTime: "22:00", endTime: "23:00", durationMinutes: 60, price: "260.00", priceMinorUnits: 26000 },
    { id: 2, operatingDate: "2027-01-03", startTime: "23:00", endTime: "00:00", durationMinutes: 60, price: "260.00", priceMinorUnits: 26000 },
  ],
};

const SAMPLE_BOOKING: PlayerBooking = {
  id: 42,
  bookingCode: "MLB-HOLD9999",
  bookingType: "online",
  status: "pending_payment",
  venue: { id: 1, name: "Nasr City Arena", city: "Cairo" },
  pitch: { id: 1, name: "Stars 5-a-side" },
  slot: { id: 2, operatingDate: "2027-01-03", startTime: "23:00", endTime: "01:00", timezone: "Africa/Cairo" },
  slotIds: [2, 1],
  periodCount: 2,
  durationMinutes: 120,
  slots: [
    { id: 2, operatingDate: "2027-01-03", startTime: "23:00", endTime: "00:00", durationMinutes: 60, price: "260.00", priceMinorUnits: 26000 },
    { id: 1, operatingDate: "2027-01-03", startTime: "00:00", endTime: "01:00", durationMinutes: 60, price: "260.00", priceMinorUnits: 26000 },
  ],
  currency: "EGP",
  precision: 2,
  totalPrice: "520.00",
  depositAmount: "100.00",
  paidAmount: "0.00",
  remainingAmount: "520.00",
  totalMinorUnits: 52000,
  depositMinorUnits: 10000,
  paidMinorUnits: 0,
  remainingMinorUnits: 52000,
  lockedUntil: "2027-01-01T18:05:00+00:00",
  createdAt: "2027-01-01T18:00:00+00:00",
  cancelledAt: null,
};

afterEach(() => {
  pushMock.mockReset();
  refreshMock.mockReset();
  quoteMock.mockReset();
  checkoutActionMock.mockReset();
  fetchBookingMock.mockReset();
  fetchBookingsPageMock.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Player 2 — Checkout action & BookingStatusClient UI", () => {
  it("prevents double-tap checkout, never starts automatically, and navigates to booking status on created", async () => {
    quoteMock.mockResolvedValueOnce({ ok: true, data: GROUPED_QUOTE });
    let resolveCheckout!: (v: unknown) => void;
    checkoutActionMock.mockImplementationOnce(
      () => new Promise((resolve) => { resolveCheckout = resolve; })
    );

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_1}
        initialDate="2027-01-03"
        todayIsoDate="2027-01-01"
        initialAvailability={AVAILABILITY}
        initialSlotsError={null}
        source="live"
        authRole="player"
      />
    );

    const slots = document.querySelectorAll("button[aria-pressed]:not([aria-label])");
    await user.click(slots[0]);
    await user.click(slots[1]);
    await user.click(screen.getByRole("button", { name: /^Review price$/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Start temporary booking/i })).toBeInTheDocument();
    });
    expect(checkoutActionMock).not.toHaveBeenCalled();

    const startBtn = screen.getByRole("button", { name: /Start temporary booking/i });
    await user.click(startBtn);
    await user.click(startBtn); // double tap ignored!
    expect(checkoutActionMock).toHaveBeenCalledTimes(1);

    resolveCheckout({
      status: "created",
      booking: SAMPLE_BOOKING,
      quoteMismatches: [],
      redirectPath: "/en/bookings/42",
    });

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/en/bookings/42");
    });
  });

  it("handles review_changed, ambiguous outcome (no blind retry), and 422 preserving full selection", async () => {
    quoteMock.mockResolvedValueOnce({ ok: true, data: GROUPED_QUOTE });
    checkoutActionMock
      .mockResolvedValueOnce({
        status: "review_changed",
        freshQuote: { ...GROUPED_QUOTE, totalPrice: "560.00", totalMinorUnits: 56000, remainingAmount: "460.00", remainingMinorUnits: 46000 },
      })
      .mockResolvedValueOnce({
        status: "error",
        code: "validation_error",
        statusCode: 422,
      })
      .mockResolvedValueOnce({
        status: "ambiguous",
        attemptStartedAtMs: Date.now(),
      });

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_1}
        initialDate="2027-01-03"
        todayIsoDate="2027-01-01"
        initialAvailability={AVAILABILITY}
        initialSlotsError={null}
        source="live"
        authRole="player"
      />
    );

    const slots = document.querySelectorAll("button[aria-pressed]:not([aria-label])");
    await user.click(slots[0]);
    await user.click(slots[1]);
    await user.click(screen.getByRole("button", { name: /^Review price$/i }));
    await user.click(await screen.findByRole("button", { name: /Start temporary booking/i }));

    await waitFor(() => {
      expect(screen.getByText(/Price or terms changed before creating the hold/i)).toBeInTheDocument();
      expect(document.getElementById("s04-price-review")?.textContent).toContain("560");
    });

    // Explicit retry after review -> 422 keeps both slots selected
    await user.click(screen.getByRole("button", { name: /Start temporary booking/i }));
    await waitFor(() => {
      expect(screen.getByText(/could not be held together/i)).toBeInTheDocument();
    });
    expect(slots[0]).toHaveAttribute("aria-pressed", "true");
    expect(slots[1]).toHaveAttribute("aria-pressed", "true");

    // Ambiguous outcome hides Start button so user never blindly double-submits
    await user.click(screen.getByRole("button", { name: /Start temporary booking/i }));
    await waitFor(() => {
      expect(screen.getByText(/Could not confirm booking outcome/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Start temporary booking/i })).not.toBeInTheDocument();
  });

  it("displays distinct 520 total / 100 deposit / 0 paid / 520 unpaid, projected 420 note, overnight dates, and silent countdown", async () => {
    vi.useFakeTimers();
    const baseMs = Date.parse("2027-01-01T18:00:00+00:00");
    vi.setSystemTime(baseMs);
    fetchBookingMock.mockResolvedValueOnce({
      ok: true,
      data: { ...SAMPLE_BOOKING, status: "cancelled" },
    });

    const { container } = render(
      <BookingStatusClient
        locale="en"
        initialBooking={SAMPLE_BOOKING}
        pitchSchedule={{ openingTime: "22:00", closingTime: "02:00" }}
        initialNowMs={baseMs}
        nowMs={() => Date.now()}
      />
    );

    const text = container.textContent ?? "";
    expect(text).toContain("Pending payment");
    expect(text).toContain("MLB-HOLD9999");
    expect(text).toContain("2 consecutive periods");
    expect(text).toContain("Jan 3");
    expect(text).toContain("Jan 4");
    expect(text).toMatch(/Sun, Jan 3, 2027 \(Ends Mon, Jan 4, 2027\)/);
    const listItems = container.querySelectorAll("li");
    expect(listItems[0]?.textContent).toContain("Sun, Jan 3 (Ends Mon, Jan 4)");
    expect(listItems[1]?.textContent).toContain("Mon, Jan 4");
    expect(text).toMatch(/Total booking priceEGP\s*520/);
    expect(text).toMatch(/Due at booking \(deposit\)EGP\s*100/);
    expect(text).toMatch(/Paid so farEGP\s*0/);
    expect(text).toMatch(/Unpaid remaining balanceEGP\s*520/);
    expect(text).toContain("After paying the EGP 100 deposit, the remaining balance would be EGP 420.");

    // Countdown ticks silently (aria-live="off")
    const timerEl = container.querySelector('[aria-live="off"]');
    expect(timerEl?.textContent).toBe("05:00");

    // Advance past expiry -> fetches authoritative booking status!
    await act(async () => {
      vi.advanceTimersByTime(5 * 60 * 1000 + 2000);
      await Promise.resolve();
    });
    expect(fetchBookingMock).toHaveBeenCalledWith(
      42,
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
    expect(container.textContent).toContain("Cancelled");
  });

  it("blocks payment progression on mismatch or missing deadline and clears private booking on cross-tab signed_out", async () => {
    let receive: ((e: MessageEvent) => void) | null = null;
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        set onmessage(fn: ((e: MessageEvent) => void) | null) { receive = fn; }
        postMessage() {}
        close() {}
      }
    );

    const { container } = render(
      <BookingStatusClient
        locale="ar"
        initialBooking={{ ...SAMPLE_BOOKING, lockedUntil: null }}
        priceMismatchNotice={true}
      />
    );

    expect(container.textContent).toContain("تختلف عن العرض السابق");
    expect(container.textContent).toContain("مهلة الحجز غير متوفّرة");
    expect(container.textContent).toContain("في انتظار الدفع");
    expect(container.textContent).not.toContain("Player 3");

    act(() => {
      const deliver = receive as unknown as (e: MessageEvent) => void;
      deliver(new MessageEvent("message", { data: { type: "signed_out" } }));
    });
    await waitFor(() => {
      expect(container.textContent).not.toContain("MLB-HOLD9999");
      expect(container.textContent).toContain("تغيّرت حالة تسجيل الدخول");
    });
  });

  it("P2-B keeps checkout locked with direct status link after created until navigation commits", async () => {
    quoteMock.mockResolvedValue({ ok: true, data: GROUPED_QUOTE });
    checkoutActionMock.mockResolvedValue({
      status: "created",
      booking: {
        ...SAMPLE_BOOKING,
        slotIds: [3, 2],
        slots: GROUPED_QUOTE.slots,
        slot: { ...SAMPLE_BOOKING.slot, id: 3, startTime: "22:00", endTime: "00:00" },
      },
      quoteMismatches: [],
      redirectPath: "/en/bookings/42",
    });

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_1}
        initialDate="2027-01-03"
        todayIsoDate="2027-01-01"
        initialAvailability={AVAILABILITY}
        initialSlotsError={null}
        source="live"
        authRole="player"
      />
    );
    const slots = document.querySelectorAll("button[aria-pressed]:not([aria-label])");
    await user.click(slots[0]);
    await user.click(slots[1]);
    await user.click(screen.getByRole("button", { name: /^Review price$/i }));
    await user.click(await screen.findByRole("button", { name: /Start temporary booking/i }));
    await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));

    const statusLink = screen.getByRole("link", { name: /Open booking status/i });
    expect(statusLink).toHaveAttribute("href", "/en/bookings/42");
    expect(screen.queryByRole("button", { name: /Start temporary booking/i })).not.toBeInTheDocument();
    expect(checkoutActionMock).toHaveBeenCalledTimes(1);
  });

  it("P2-C reconciles a missing hold deadline once with A48 without looping and shows retry on failure", async () => {
    const b = { ...SAMPLE_BOOKING, lockedUntil: null };
    fetchBookingMock.mockResolvedValueOnce({ ok: false, error: { code: "network_error", status: 0 } });
    render(<BookingStatusClient locale="en" initialBooking={b} />);
    await waitFor(() => expect(fetchBookingMock).toHaveBeenCalledTimes(1));
    await waitFor(() => {
      expect(screen.getByText(/Could not refresh the booking status/i)).toBeInTheDocument();
    });
    expect(fetchBookingMock).toHaveBeenCalledTimes(1);

    // Retry succeeds with same missing deadline -> never loops
    fetchBookingMock.mockResolvedValueOnce({ ok: true, data: b });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Refresh booking status/i }));
    await waitFor(() => expect(fetchBookingMock).toHaveBeenCalledTimes(2));
    expect(fetchBookingMock).toHaveBeenCalledTimes(2);
  });

  it("P2-D hydrates a status page crossing a one-second boundary with zero mismatch", async () => {
    const t = Date.parse("2027-01-01T18:00:00Z");
    const node = document.createElement("div");
    document.body.appendChild(node);
    const view = (now: number) => (
      <BookingStatusClient locale="en" initialBooking={SAMPLE_BOOKING} nowMs={() => now} />
    );
    node.innerHTML = renderToString(view(t));
    const errors: string[] = [];
    let root!: ReturnType<typeof hydrateRoot>;
    try {
      await act(async () => {
        root = hydrateRoot(node, view(t + 1200), {
          onRecoverableError: (e) => {
            errors.push(String(e).slice(0, 140));
          },
        });
      });
      expect(errors).toEqual([]);
    } finally {
      await act(async () => root?.unmount());
      node.remove();
    }
  });

  it("P2-E resolves standalone midnight slots under D29 (unverified without hours, Jan 4 for 22:00-02:00, Jan 3 for 00:00-06:00)", () => {
    const standalone = {
      ...SAMPLE_BOOKING,
      slot: { ...SAMPLE_BOOKING.slot, id: 1, startTime: "00:00", endTime: "01:00" },
      slotIds: [1],
      slots: [SAMPLE_BOOKING.slots[1]],
      periodCount: 1,
      durationMinutes: 60,
      totalPrice: "260.00",
      totalMinorUnits: 26000,
      remainingAmount: "260.00",
      remainingMinorUnits: 26000,
      depositAmount: "50.00",
      depositMinorUnits: 5000,
    };

    // 1. No pitch schedule -> never assume Sun, Jan 3!
    const noHours = render(
      <BookingStatusClient
        locale="en"
        initialBooking={standalone}
        nowMs={() => Date.parse("2027-01-01T18:00:00Z")}
      />
    );
    expect(noHours.container.querySelector("li")?.textContent).not.toContain("Sun, Jan 3");
    expect(noHours.container.textContent).toContain("Actual playing date unverified");
    noHours.unmount();

    // 2. Overnight 22:00-02:00 pitch -> Mon, Jan 4 + return link ?date=2027-01-04
    const overnight = render(
      <BookingStatusClient
        locale="en"
        initialBooking={standalone}
        pitchSchedule={{ openingTime: "22:00", closingTime: "02:00" }}
        nowMs={() => Date.parse("2027-01-01T18:00:00Z")}
      />
    );
    expect(overnight.container.querySelector("li")?.textContent).toContain("Mon, Jan 4");
    expect(overnight.getByRole("link", { name: /Back to pitch/i })).toHaveAttribute(
      "href",
      "/en/pitches/1?date=2027-01-04"
    );
    overnight.unmount();

    // 3. Regular 00:00-06:00 opening control -> Sun, Jan 3
    const regular = render(
      <BookingStatusClient
        locale="en"
        initialBooking={standalone}
        pitchSchedule={{ openingTime: "00:00", closingTime: "06:00" }}
        nowMs={() => Date.parse("2027-01-01T18:00:00Z")}
      />
    );
    expect(regular.container.querySelector("li")?.textContent).toContain("Sun, Jan 3");
  });

  it("P2-F keeps unresolved checkout locked across Refresh quote and supports read-only status check", async () => {
    quoteMock.mockResolvedValue({ ok: true, data: GROUPED_QUOTE });
    checkoutActionMock.mockRejectedValue(new Error("lost response"));
    fetchBookingsPageMock.mockResolvedValueOnce({
      ok: true,
      data: { items: [], currentPage: 1, perPage: 50, total: 0, lastPage: 1 },
    });

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_1}
        initialDate="2027-01-03"
        todayIsoDate="2027-01-01"
        initialAvailability={AVAILABILITY}
        initialSlotsError={null}
        source="live"
        authRole="player"
      />
    );
    const slots = document.querySelectorAll("button[aria-pressed]:not([aria-label])");
    await user.click(slots[0]);
    await user.click(slots[1]);
    await user.click(screen.getByRole("button", { name: /^Review price$/i }));
    await user.click(await screen.findByRole("button", { name: /Start temporary booking/i }));
    expect(await screen.findByText(/Could not confirm booking outcome/i)).toBeInTheDocument();

    const refresh = screen.getByRole("button", { name: /Refresh quote/i });
    await user.click(refresh);
    await waitFor(() => expect(quoteMock).toHaveBeenCalledTimes(2));

    expect(screen.queryByRole("button", { name: /Start temporary booking/i })).not.toBeInTheDocument();
    expect(checkoutActionMock).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: /Check booking status/i }));
    await waitFor(() => {
      expect(screen.getByText(/No matching pending hold was found/i)).toBeInTheDocument();
    });
    expect(fetchBookingsPageMock).toHaveBeenCalledTimes(1);
    expect(checkoutActionMock).toHaveBeenCalledTimes(1);
  });

  // ── P2-G / P2-H / P2-I follow-up regression tests ──────────────────────────

  async function startSingleReview(locale: "en" | "ar" = "en", deposit = 50) {
    const quote = {
      ...GROUPED_QUOTE,
      slotIds: [3],
      periodCount: 1,
      durationMinutes: 60,
      totalPrice: "260.00",
      totalMinorUnits: 26000,
      depositAmount: deposit.toFixed(2),
      depositMinorUnits: deposit * 100,
      remainingAmount: (260 - deposit).toFixed(2),
      remainingMinorUnits: (260 - deposit) * 100,
      slots: [GROUPED_QUOTE.slots[0]],
    };
    quoteMock.mockResolvedValue({ ok: true, data: quote });
    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale={locale}
        pitch={PITCH_1}
        initialDate="2027-01-03"
        todayIsoDate="2027-01-01"
        initialAvailability={AVAILABILITY}
        initialSlotsError={null}
        source="live"
        authRole="player"
      />
    );
    await user.click(document.querySelectorAll("button[aria-pressed]:not([aria-label])")[0]);
    const reviewLabel = locale === "ar" ? /^راجع السعر$/ : /^Review price$/i;
    const startLabel = locale === "ar" ? /ابدأ الحجز المؤقت/ : /Start temporary booking/i;
    await user.click(screen.getByRole("button", { name: reviewLabel }));
    await screen.findByRole("button", { name: startLabel });
    return { user, quote };
  }

  function makeFoundHold(deposit = 50, total = 260, overrides?: Partial<PlayerBooking>) {
    const b: PlayerBooking = {
      ...SAMPLE_BOOKING,
      slot: { ...SAMPLE_BOOKING.slot, id: 3, startTime: "22:00", endTime: "23:00" },
      slotIds: [3],
      slots: [{ ...GROUPED_QUOTE.slots[0], price: total.toFixed(2), priceMinorUnits: total * 100 }],
      periodCount: 1,
      durationMinutes: 60,
      totalPrice: total.toFixed(2),
      totalMinorUnits: total * 100,
      depositAmount: deposit.toFixed(2),
      depositMinorUnits: deposit * 100,
      remainingAmount: total.toFixed(2),
      remainingMinorUnits: total * 100,
      createdAt: new Date().toISOString(),
      lockedUntil: new Date(Date.now() + 300000).toISOString(),
      ...overrides,
    };
    return { ok: true, data: { items: [b], currentPage: 1, perPage: 50, total: 1, lastPage: 1 } };
  }

  it("P2-G never silently adopts a moved single period on the second click", async () => {
    const { user, quote } = await startSingleReview("en");
    const moved = {
      ...quote,
      slots: [{ ...quote.slots[0], startTime: "23:00", endTime: "00:00" }],
    };
    checkoutActionMock
      .mockResolvedValueOnce({ status: "review_changed", freshQuote: moved })
      .mockResolvedValueOnce({ status: "error", code: "validation_error", statusCode: 422 });

    await user.click(screen.getByRole("button", { name: /Start temporary booking/i }));
    await waitFor(() => {
      expect(screen.getByText(/Selected period schedule changed/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Start temporary booking/i })).not.toBeInTheDocument();
    const pricePanel = document.getElementById("s04-price-review");
    expect(pricePanel).not.toBeNull();
    expect(within(pricePanel!).getByRole("button", { name: /Refresh times/i })).toBeInTheDocument();
    expect(checkoutActionMock).toHaveBeenCalledTimes(1);
    expect(
      checkoutActionMock.mock.calls.map(([a]) => a.reviewedQuote.slots[0].startTime)
    ).toEqual(["22:00"]);
  });

  it("P2-G blocks grouped overnight drift in Arabic while keeping deposit/price-only changes reviewable", async () => {
    const slotMidnight: ResolvedPlayingSlot = {
      id: 1,
      operatingDate: "2027-01-03",
      actualDate: "2027-01-04",
      endActualDate: "2027-01-04",
      endsOnNextCalendarDay: false,
      isOvernightRollover: true,
      unresolvedDateReason: null,
      timeLabel: null,
      startTime: "00:00",
      endTime: "01:00",
      durationMinutes: 60,
      onlinePrice: 260,
      currency: "EGP",
      eligibility: "selectable",
    };
    const overnightQuote = {
      ...GROUPED_QUOTE,
      slotIds: [2, 1],
      slots: [
        { id: 2, operatingDate: "2027-01-03", startTime: "23:00", endTime: "00:00", durationMinutes: 60, price: "260.00", priceMinorUnits: 26000 },
        { id: 1, operatingDate: "2027-01-03", startTime: "00:00", endTime: "01:00", durationMinutes: 60, price: "260.00", priceMinorUnits: 26000 },
      ],
    };
    quoteMock.mockResolvedValue({ ok: true, data: overnightQuote });
    checkoutActionMock.mockResolvedValueOnce({
      status: "review_changed",
      freshQuote: {
        ...overnightQuote,
        slots: [
          overnightQuote.slots[0],
          { ...overnightQuote.slots[1], operatingDate: "2027-01-04" },
        ],
      },
    });

    const user = userEvent.setup();
    const { unmount } = render(
      <PitchDetailClient
        locale="ar"
        pitch={PITCH_1}
        initialDate="2027-01-03"
        todayIsoDate="2027-01-01"
        initialAvailability={{ ...AVAILABILITY, slots: [SLOT_23, slotMidnight] }}
        initialSlotsError={null}
        source="live"
        authRole="player"
      />
    );
    const arSlots = document.querySelectorAll("button[aria-pressed]:not([aria-label])");
    await user.click(arSlots[0]);
    await user.click(arSlots[1]);
    await user.click(screen.getByRole("button", { name: /^راجع السعر$/ }));
    await user.click(await screen.findByRole("button", { name: /ابدأ الحجز المؤقت/ }));

    await waitFor(() => {
      expect(screen.getByText(/تغيّر توقيت أو تفاصيل الفترة المختارة/)).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /ابدأ الحجز المؤقت/ })).not.toBeInTheDocument();
    expect(checkoutActionMock).toHaveBeenCalledTimes(1);
    unmount();

    // Control: deposit-only change keeps checkout reviewable and allows explicit confirmation
    checkoutActionMock.mockReset();
    const { quote: singleQuote } = await startSingleReview("en", 50);
    checkoutActionMock
      .mockResolvedValueOnce({
        status: "review_changed",
        freshQuote: {
          ...singleQuote,
          depositAmount: "70.00",
          depositMinorUnits: 7000,
          remainingAmount: "190.00",
          remainingMinorUnits: 19000,
        },
      })
      .mockResolvedValueOnce({
        status: "created",
        booking: { ...SAMPLE_BOOKING, slotIds: [3], periodCount: 1, durationMinutes: 60 },
        quoteMismatches: [],
        redirectPath: "/en/bookings/42",
      });

    await user.click(screen.getByRole("button", { name: /Start temporary booking/i }));
    await waitFor(() => {
      expect(screen.getByText(/Price or terms changed before creating the hold/i)).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /Start temporary booking/i }));
    await waitFor(() => {
      expect(checkoutActionMock).toHaveBeenCalledTimes(2);
      expect(checkoutActionMock.mock.calls[1][0].reviewedQuote.depositMinorUnits).toBe(7000);
    });
  });

  it("P2-H ignores a successful but late A47 after signed_out", async () => {
    let deliver: ((event: MessageEvent) => void) | undefined;
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        set onmessage(handler: (event: MessageEvent) => void) {
          deliver = handler;
        }
        close() {}
      }
    );
    const { user } = await startSingleReview("en");
    checkoutActionMock.mockRejectedValueOnce(new Error("lost response"));
    await user.click(screen.getByRole("button", { name: /Start temporary booking/i }));

    let complete!: (v: unknown) => void;
    fetchBookingsPageMock.mockImplementationOnce(
      () => new Promise((resolve) => { complete = resolve; })
    );
    await user.click(await screen.findByRole("button", { name: /Check booking status/i }));
    expect(fetchBookingsPageMock).toHaveBeenCalledOnce();
    const signal = fetchBookingsPageMock.mock.calls[0][0]?.signal as AbortSignal | undefined;

    await act(async () => deliver!(new MessageEvent("message", { data: { type: "signed_out" } })));
    expect(signal?.aborted).toBe(true);
    expect(screen.queryByRole("button", { name: /Check booking status/i })).toBeNull();

    await act(async () => complete(makeFoundHold()));
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("P2-H ignores late A47 on signed_in and aborts late page-2 pagination on sign-out", async () => {
    let deliver: ((event: MessageEvent) => void) | undefined;
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        set onmessage(handler: (event: MessageEvent) => void) {
          deliver = handler;
        }
        close() {}
      }
    );

    // 1. signed_in control
    const { user } = await startSingleReview("en");
    checkoutActionMock.mockRejectedValueOnce(new Error("lost response"));
    await user.click(screen.getByRole("button", { name: /Start temporary booking/i }));
    let completeSignIn!: (v: unknown) => void;
    fetchBookingsPageMock.mockImplementationOnce(
      () => new Promise((resolve) => { completeSignIn = resolve; })
    );
    await user.click(await screen.findByRole("button", { name: /Check booking status/i }));
    const sig1 = fetchBookingsPageMock.mock.calls[0][0]?.signal as AbortSignal | undefined;
    await act(async () => deliver!(new MessageEvent("message", { data: { type: "signed_in" } })));
    expect(sig1?.aborted).toBe(true);
    await act(async () => completeSignIn(makeFoundHold()));
    expect(pushMock).not.toHaveBeenCalled();

    // 2. late page-2 control
    fetchBookingsPageMock.mockReset();
    checkoutActionMock.mockReset();
    let completePage2!: (v: unknown) => void;
    fetchBookingsPageMock
      .mockResolvedValueOnce({
        ok: true,
        data: { items: [], currentPage: 1, perPage: 50, total: 51, lastPage: 2 },
      })
      .mockImplementationOnce(
        () => new Promise((resolve) => { completePage2 = resolve; })
      );
    await user.click(screen.getByRole("button", { name: /^Review price$/i }));
    await user.click(await screen.findByRole("button", { name: /Start temporary booking/i }));
    await user.click(await screen.findByRole("button", { name: /Check booking status/i }));
    await waitFor(() => expect(fetchBookingsPageMock).toHaveBeenCalledTimes(2));
    const sig2 = fetchBookingsPageMock.mock.calls[1][0]?.signal as AbortSignal | undefined;

    await act(async () => deliver!(new MessageEvent("message", { data: { type: "signed_out" } })));
    expect(sig2?.aborted).toBe(true);
    await act(async () => completePage2(makeFoundHold()));
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("P2-I preserves mismatch warning when deposit changes, resists Refresh quote, and omits warning when unchanged", async () => {
    // 1. English changed deposit (50 -> 70)
    const first = await startSingleReview("en", 50);
    checkoutActionMock.mockRejectedValueOnce(new Error("lost response"));
    await first.user.click(screen.getByRole("button", { name: /Start temporary booking/i }));
    fetchBookingsPageMock.mockResolvedValueOnce(makeFoundHold(70));
    await first.user.click(await screen.findByRole("button", { name: /Check booking status/i }));
    expect(pushMock).toHaveBeenCalledWith("/en/bookings/42?notice=price_mismatch");

    // 2. Unchanged control (50 -> 50)
    pushMock.mockReset();
    fetchBookingsPageMock.mockReset();
    checkoutActionMock.mockReset();
    quoteMock.mockReset();
    document.body.innerHTML = "";
    const second = await startSingleReview("en", 50);
    checkoutActionMock.mockRejectedValueOnce(new Error("lost response"));
    await second.user.click(screen.getByRole("button", { name: /Start temporary booking/i }));
    fetchBookingsPageMock.mockResolvedValueOnce(makeFoundHold(50));
    await second.user.click(await screen.findByRole("button", { name: /Check booking status/i }));
    expect(pushMock).toHaveBeenCalledWith("/en/bookings/42");

    // 3. Arabic + Refresh quote cannot erase mismatch warning against original baseline
    pushMock.mockReset();
    fetchBookingsPageMock.mockReset();
    checkoutActionMock.mockReset();
    quoteMock.mockReset();
    document.body.innerHTML = "";
    const third = await startSingleReview("ar", 50);
    checkoutActionMock.mockRejectedValueOnce(new Error("lost response"));
    await third.user.click(screen.getByRole("button", { name: /ابدأ الحجز المؤقت/ }));
    await screen.findByText(/تعذّر التأكّد من نتيجة طلب الحجز/);

    // Simulate Refresh quote returning the NEW deposit (70) before manual recovery
    quoteMock.mockResolvedValueOnce({
      ok: true,
      data: {
        ...third.quote,
        depositAmount: "70.00",
        depositMinorUnits: 7000,
        remainingAmount: "190.00",
        remainingMinorUnits: 19000,
      },
    });
    await third.user.click(screen.getByRole("button", { name: /تحديث السعر/ }));
    await waitFor(() => expect(quoteMock).toHaveBeenCalledTimes(2));

    fetchBookingsPageMock.mockResolvedValueOnce(makeFoundHold(70));
    await third.user.click(screen.getByRole("button", { name: /تحقّق من حالة الحجز/ }));
    expect(pushMock).toHaveBeenCalledWith("/bookings/42?notice=price_mismatch");
  });
});
