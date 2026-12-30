import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PitchDetailClient } from "@/features/discovery/components/PitchDetailClient";
import { readGuestSelectionDraft } from "@/features/discovery/selection-draft";
import type { PlayerPitchDetail } from "@/features/discovery/adapters/types";
import type {
  PlayingDateAvailabilityPayload,
  ResolvedPlayingSlot,
} from "@/features/discovery/playing-date";

const quoteMock = vi.fn();
vi.mock("@/features/checkout/client/quote-api", () => ({
  fetchSlotQuoteClient: (...args: unknown[]) => quoteMock(...args),
}));

const fetchAvailabilityMock = vi.fn();
vi.mock("@/features/discovery/client/discovery-api", () => ({
  fetchPlayingDateAvailabilityClient: (...args: unknown[]) =>
    fetchAvailabilityMock(...args),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/en/pitches/1",
  useSearchParams: () => new URLSearchParams("date=2027-01-01"),
}));

const PITCH_1: PlayerPitchDetail = {
  id: 1,
  name: "Stars 5-a-side",
  description: "Night pitch",
  sportType: "football",
  courtSize: "5x5",
  surfaceType: "Artificial Grass",
  isIndoor: false,
  onlineDayPrice: 180,
  onlineNightPrice: 260,
  nightStartAt: "17:00",
  openingTime: "16:00",
  closingTime: "03:00",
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

function makeSlot(
  id: number,
  actualDate: string,
  startTime: string,
  endTime: string,
  onlinePrice = 260,
  operatingDate = "2027-01-01",
  endActualDate = actualDate
): ResolvedPlayingSlot {
  return {
    id,
    operatingDate,
    actualDate,
    endActualDate,
    endsOnNextCalendarDay: endActualDate !== actualDate,
    isOvernightRollover: operatingDate !== actualDate,
    unresolvedDateReason: null,
    timeLabel: null,
    startTime,
    endTime,
    durationMinutes: 60,
    onlinePrice,
    currency: "EGP",
    eligibility: "selectable",
  };
}

function makePayload(slots: ResolvedPlayingSlot[]): PlayingDateAvailabilityPayload {
  return {
    playingDate: "2027-01-01",
    pitch: { id: 1, name: "Stars 5-a-side" },
    coverageStatus: "complete",
    partialReasons: [],
    requestedOperatingDates: ["2027-01-01"],
    failedOperatingDates: [],
    skippedOperatingDates: [],
    slots,
  };
}

afterEach(() => {
  quoteMock.mockReset();
  fetchAvailabilityMock.mockReset();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("Player 1 — Price review UI integration on PitchDetailClient", () => {
  const slot23 = makeSlot(340, "2027-01-01", "23:00", "00:00", 260, "2027-01-01", "2027-01-02");
  const slot22 = makeSlot(339, "2027-01-01", "22:00", "23:00", 260, "2027-01-01", "2027-01-01");

  it("never auto-prefetches quote, loads partial/overnight breakdown on click, and states no hold/booking/payment", async () => {
    quoteMock.mockResolvedValueOnce({
      ok: true,
      data: {
        slotId: 340,
        currency: "EGP",
        precision: 2,
        totalPrice: "260.00",
        depositAmount: "50.00",
        remainingAmount: "210.00",
        totalMinorUnits: 26000,
        depositMinorUnits: 5000,
        remainingMinorUnits: 21000,
        isFullPaymentDue: false,
        cancellationDeadlineHours: 6,
      },
    });

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_1}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-30"
        initialAvailability={makePayload([slot23])}
        initialSlotsError={null}
        source="live"
        authRole="player"
      />
    );

    await user.click(document.querySelector("button[aria-pressed]:not([aria-label])")!);
    expect(quoteMock).not.toHaveBeenCalled();

    const reviewBtn = screen.getByRole("button", { name: /^Review price$/i });
    await user.click(reviewBtn);

    await waitFor(() => {
      const panel = document.getElementById("s04-price-review")!;
      expect(panel).toBeTruthy();
      expect(panel.textContent).toMatch(/260/);
      expect(panel.textContent).toMatch(/50/);
      expect(panel.textContent).toMatch(/210/);
      expect(panel.textContent).toMatch(/6 hours/i);
      expect(panel.textContent).toMatch(/does not hold/i);
      expect(panel.textContent).toMatch(/Jan 2/);
    });
  });

  it("shows full payment badge, 0 remaining, 0 cancellation hours, and flags price changes clearly", async () => {
    quoteMock.mockResolvedValueOnce({
      ok: true,
      data: {
        slotId: 340,
        currency: "EGP",
        precision: 2,
        totalPrice: "320.00",
        depositAmount: "320.00",
        remainingAmount: "0.00",
        totalMinorUnits: 32000,
        depositMinorUnits: 32000,
        remainingMinorUnits: 0,
        isFullPaymentDue: true,
        cancellationDeadlineHours: 0,
      },
    });

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_1}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-30"
        initialAvailability={makePayload([slot23])}
        initialSlotsError={null}
        source="live"
        authRole="player"
      />
    );

    await user.click(document.querySelector("button[aria-pressed]:not([aria-label])")!);
    await user.click(screen.getByRole("button", { name: /^Review price$/i }));

    await waitFor(() => {
      const panel = document.getElementById("s04-price-review")!;
      expect(panel.textContent).toMatch(/Price updated/i);
      expect(panel.textContent).toMatch(/260/);
      expect(panel.textContent).toMatch(/320/);
      expect(panel.textContent).toMatch(/Full payment due at booking/i);
      expect(panel.textContent).toMatch(/0 hours/i);
    });
  });

  it("for guests explains sign-in with M08 draft preservation, keeps phone open, and shows single-period fallback for 2+ slots", async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <PitchDetailClient
        locale="ar"
        pitch={PITCH_1}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-30"
        initialAvailability={makePayload([slot22, slot23])}
        initialSlotsError={null}
        source="live"
        authRole="guest"
      />
    );

    const slots = document.querySelectorAll("button[aria-pressed]:not([aria-label])");
    await user.click(slots[0]);
    expect(screen.getByText(/تسجيل الدخول مطلوب لمراجعة السعر الأونلاين|لمراجعة السعر الأونلاين وشروط العربون/)).toBeInTheDocument();
    const signInLink = screen.getByRole("link", { name: /سجّل دخولك لمراجعة السعر/ });
    fireEvent.click(signInLink);
    expect(readGuestSelectionDraft()?.orderedSlotIds).toEqual([339]);

    // Clean draft before rerendering as already-authenticated player testing multi-slot fallback
    window.sessionStorage.clear();
    rerender(
      <PitchDetailClient
        locale="ar"
        pitch={PITCH_1}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-30"
        initialAvailability={makePayload([slot22, slot23])}
        initialSlotsError={null}
        source="live"
        authRole="player"
      />
    );
    const updatedSlots = document.querySelectorAll("button[aria-pressed]:not([aria-label])");
    await user.click(updatedSlots[1]);
    await waitFor(() => {
      expect(screen.getByText(/مراجعة السعر الأونلاين متاحة حالياً لفترة واحدة فقط/)).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /راجع السعر/ })).not.toBeInTheDocument();
    expect(quoteMock).not.toHaveBeenCalled();
  });

  it("handles 422 honestly without claiming booked, supports retry, and discards quote on cross-tab signed_out", async () => {
    let receive: ((event: MessageEvent) => void) | null = null;
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        set onmessage(fn: ((event: MessageEvent) => void) | null) {
          receive = fn;
        }
        postMessage() {}
        close() {}
      }
    );

    quoteMock
      .mockResolvedValueOnce({
        ok: false,
        error: { code: "validation_error", status: 422, retryable: false, retryAfterMs: null },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          slotId: 340,
          currency: "EGP",
          precision: 2,
          totalPrice: "260.00",
          depositAmount: "50.00",
          remainingAmount: "210.00",
          totalMinorUnits: 26000,
          depositMinorUnits: 5000,
          remainingMinorUnits: 21000,
          isFullPaymentDue: false,
          cancellationDeadlineHours: 6,
        },
      });

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_1}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-30"
        initialAvailability={makePayload([slot23])}
        initialSlotsError={null}
        source="live"
        authRole="player"
      />
    );

    await user.click(document.querySelector("button[aria-pressed]:not([aria-label])")!);
    await user.click(screen.getByRole("button", { name: /^Review price$/i }));

    await waitFor(() => {
      const panel = document.getElementById("s04-price-review")!;
      expect(panel.textContent).toMatch(/pricing configuration/i);
      expect(panel.textContent).not.toMatch(/already booked/i);
    });

    // Change time clears error panel; select again and load quote cleanly
    await user.click(screen.getAllByRole("button", { name: /Change time/i })[0]);
    expect(document.getElementById("s04-price-review")).toBeNull();

    await user.click(document.querySelector("button[aria-pressed]:not([aria-label])")!);
    await user.click(screen.getByRole("button", { name: /^Review price$/i }));
    await waitFor(() => {
      expect(document.getElementById("s04-price-review")?.textContent).toMatch(/210/);
    });

    // Cross-tab signed_out immediately clears the open private quote!
    expect(receive).toBeTypeOf("function");
    const deliver = receive as unknown as (event: MessageEvent) => void;
    deliver(new MessageEvent("message", { data: { type: "signed_out" } }));
    await waitFor(() => {
      expect(document.getElementById("s04-price-review")).toBeNull();
    });
  });
});
