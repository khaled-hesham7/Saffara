import { act, render, screen, waitFor } from "@testing-library/react";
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
    expect(fetchBookingMock).toHaveBeenCalledWith(42);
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
});
