import { act, render, screen, waitFor } from "@testing-library/react";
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
vi.mock("@/features/checkout/client/booking-api", () => ({
  fetchPlayerBookingClient: (...args: unknown[]) => fetchBookingMock(...args),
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
    expect(container.textContent).not.toContain("Player 3 لم يبدأ بعد");

    act(() => {
      const deliver = receive as unknown as (e: MessageEvent) => void;
      deliver(new MessageEvent("message", { data: { type: "signed_out" } }));
    });
    await waitFor(() => {
      expect(container.textContent).not.toContain("MLB-HOLD9999");
      expect(container.textContent).toContain("تغيّرت حالة تسجيل الدخول");
    });
  });
});
