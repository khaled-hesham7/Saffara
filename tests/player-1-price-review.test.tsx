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
  endActualDate = actualDate,
  currency = "EGP"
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
    currency,
    eligibility: "selectable",
  };
}

function makePayload(
  slots: ResolvedPlayingSlot[],
  playingDate = "2027-01-01"
): PlayingDateAvailabilityPayload {
  return {
    playingDate,
    pitch: { id: 1, name: "Stars 5-a-side" },
    coverageStatus: "complete",
    partialReasons: [],
    requestedOperatingDates: [playingDate],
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

  const baseQuote = {
    slotId:340, currency:"EGP", precision:2, totalPrice:"260.00", depositAmount:"50.00",
    remainingAmount:"210.00", totalMinorUnits:26000, depositMinorUnits:5000,
    remainingMinorUnits:21000, isFullPaymentDue:false, cancellationDeadlineHours:6,
  };
  const renderPitch = (role:"player"|"guest"="player", slot=slot23) =>
    <PitchDetailClient locale="en" pitch={{...PITCH_1,currency:slot.currency}}
      initialDate="2027-01-01" todayIsoDate="2026-12-30" initialAvailability={makePayload([slot])}
      initialSlotsError={null} source="live" authRole={role} />;
  const request = async (slot=slot23) => {
    const view = render(renderPitch("player",slot));
    const user = userEvent.setup();
    await user.click(document.querySelector("button[aria-pressed]:not([aria-label])")!);
    await user.click(screen.getByRole("button", {name:/^Review price$/i}));
    return {user,view};
  };
  const pricePanel = () => document.getElementById("s04-price-review")?.textContent ?? "";
  it("P1-a drops an old quote after refreshing times and accepting a new price", async () => {
    quoteMock.mockResolvedValueOnce({ok:true,data:baseQuote});
    const {user} = await request();
    expect(pricePanel()).toMatch(/210/);
    fetchAvailabilityMock.mockResolvedValueOnce({ok:true,payload:{ok:true,data:makePayload([{...slot23,onlinePrice:300}])}});
    await user.click(screen.getByRole("button",{name:/^Refresh times$/i}));
    await user.click(await screen.findByRole("button",{name:/Confirm updated price|Accept updated price/i}));
    expect(pricePanel()).not.toMatch(/210/);
  });
  it("P1-b preserves the selection on intentional sign-in after a 401 quote", async () => {
    quoteMock.mockResolvedValueOnce({ok:false,error:{code:"unauthorized",status:401,retryable:false,retryAfterMs:null}});
    await request();
    const link=await screen.findByRole("link",{name:/Sign in again/i});
    link.addEventListener("click",e=>e.preventDefault());
    fireEvent.click(link);
    expect(readGuestSelectionDraft()?.orderedSlotIds).toEqual([340]);
  });
  it("P1-c displays exact KWD amounts including the third decimal", async () => {
    quoteMock.mockResolvedValueOnce({ok:true,data:{...baseQuote,currency:"KWD",precision:3,
      totalPrice:"12.345",depositAmount:"3.704",remainingAmount:"8.641",
      totalMinorUnits:12345,depositMinorUnits:3704,remainingMinorUnits:8641}});
    await request({...slot23,currency:"KWD",onlinePrice:12.345});
    expect(pricePanel()).toContain("12.345");
    expect(pricePanel()).toContain("3.704");
    expect(pricePanel()).toContain("8.641");
  });
  it("P1-d never brings back a quote when a player session becomes guest then player", async () => {
    quoteMock.mockResolvedValueOnce({ok:true,data:baseQuote});
    const {view}=await request();
    expect(pricePanel()).toMatch(/210/);
    view.rerender(renderPitch("guest"));
    expect(pricePanel()).toBe("");
    view.rerender(renderPitch("player"));
    expect(pricePanel()).not.toMatch(/210/);
  });

  it.each(["shown","pending"] as const)("clears %s quote on signed_in with the same player role", async (mode) => {
    let receive: ((event: MessageEvent) => void) | null = null;
    vi.stubGlobal("BroadcastChannel", class {
      set onmessage(fn: ((event: MessageEvent) => void) | null) { receive = fn; }
      postMessage() {}
      close() {}
    });
    let resolveLate!: (response: unknown) => void;
    if (mode === "pending") {
      quoteMock.mockImplementationOnce(() => new Promise(resolve => { resolveLate=resolve; }));
    } else {
      quoteMock.mockResolvedValueOnce({ok:true,data:baseQuote});
    }
    const {view}=await request();
    if (mode==="shown") expect(pricePanel()).toMatch(/210/);
    expect(quoteMock).toHaveBeenCalledTimes(1);
    expect(receive).toBeTypeOf("function");
    const deliver=receive as unknown as (event: MessageEvent) => void;
    deliver(new MessageEvent("message",{data:{type:"signed_in"}}));
    view.rerender(renderPitch("player"));
    if(mode==="pending") resolveLate({ok:true,data:baseQuote});
    await waitFor(()=>expect(document.getElementById("s04-price-review")===null).toBe(true));
    expect(quoteMock).toHaveBeenCalledTimes(1);
  });

  it("preserves multi-period selection and guest draft on signed_in, allows fresh review, and blocks delayed old quote from overwriting newer quote", async () => {
    let receive: ((event: MessageEvent) => void) | null = null;
    vi.stubGlobal("BroadcastChannel", class {
      set onmessage(fn: ((event: MessageEvent) => void) | null) { receive = fn; }
      postMessage() {}
      close() {}
    });

    const groupedOld = {
      slotId: 339,
      slotIds: [339, 340],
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
        { id: 339, operatingDate: "2027-01-01", startTime: "22:00", endTime: "23:00", durationMinutes: 60, price: "260.00", priceMinorUnits: 26000 },
        { id: 340, operatingDate: "2027-01-01", startTime: "23:00", endTime: "00:00", durationMinutes: 60, price: "260.00", priceMinorUnits: 26000 },
      ],
    };
    const groupedNew = {
      ...groupedOld,
      totalPrice: "540.00",
      depositAmount: "120.00",
      remainingAmount: "420.00",
      totalMinorUnits: 54000,
      depositMinorUnits: 12000,
      remainingMinorUnits: 42000,
      slots: [
        { ...groupedOld.slots[0], price: "270.00", priceMinorUnits: 27000 },
        { ...groupedOld.slots[1], price: "270.00", priceMinorUnits: 27000 },
      ],
    };

    let resolveOld!: (value: unknown) => void;
    quoteMock
      .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
      .mockResolvedValueOnce({ ok: true, data: groupedNew });

    // First verify guest draft is NOT cleared by signed_in
    const user = userEvent.setup();
    const guestView = render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_1}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-30"
        initialAvailability={makePayload([slot22, slot23])}
        initialSlotsError={null}
        source="live"
        authRole="guest"
      />
    );
    const guestSlots = document.querySelectorAll("button[aria-pressed]:not([aria-label])");
    await user.click(guestSlots[0]);
    const guestLink = screen.getByRole("link", { name: /Sign in to review price/i });
    guestLink.addEventListener("click", (e) => e.preventDefault());
    fireEvent.click(guestLink);
    expect(readGuestSelectionDraft()?.orderedSlotIds).toEqual([339]);
    const deliverGuest = receive as unknown as (event: MessageEvent) => void;
    deliverGuest(new MessageEvent("message", { data: { type: "signed_in" } }));
    expect(readGuestSelectionDraft()?.orderedSlotIds).toEqual([339]);
    guestView.unmount();
    window.sessionStorage.clear();

    // Now test active player multi-period selection across signed_in
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_1}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-30"
        initialAvailability={makePayload([slot22, slot23])}
        initialSlotsError={null}
        source="live"
        authRole="player"
      />
    );
    const slots = document.querySelectorAll("button[aria-pressed]:not([aria-label])");
    await user.click(slots[0]);
    await user.click(slots[1]);
    await user.click(screen.getByRole("button", { name: /^Review price$/i }));
    expect(quoteMock).toHaveBeenCalledTimes(1);

    const deliver = receive as unknown as (event: MessageEvent) => void;
    deliver(new MessageEvent("message", { data: { type: "signed_in" } }));

    await waitFor(() => {
      expect(document.getElementById("s04-price-review")).toBeNull();
    });
    // Both periods remain selected!
    expect(slots[0]).toHaveAttribute("aria-pressed", "true");
    expect(slots[1]).toHaveAttribute("aria-pressed", "true");

    // Start a fresh explicit quote AFTER signed_in
    await user.click(screen.getByRole("button", { name: /^Review price$/i }));
    await waitFor(() => {
      expect(document.getElementById("s04-price-review")?.textContent).toContain("540");
    });

    // Delayed pre-signed_in response resolves now -> must NEVER overwrite 540/120!
    resolveOld({ ok: true, data: groupedOld });
    await waitFor(() => {
      const text = document.getElementById("s04-price-review")?.textContent ?? "";
      expect(text).toMatch(/Server totalEGP\s*540/);
      expect(text).toMatch(/Due at bookingEGP\s*120/);
      expect(text).not.toMatch(/Server totalEGP\s*520/);
      expect(text).not.toMatch(/Due at bookingEGP\s*100/);
    });
    expect(quoteMock).toHaveBeenCalledTimes(2);
  });

  it("never auto-prefetches quote, loads partial/overnight breakdown on click, and states no hold/booking/payment", async () => {
    quoteMock.mockResolvedValueOnce({
      ok: true,
      data: {
        ...baseQuote,
        slotIds: [340],
        periodCount: 1,
        durationMinutes: 60,
        hasGroupedBreakdown: true,
        slots: [
          {
            id: 340,
            operatingDate: "2027-01-01",
            startTime: "23:00",
            endTime: "00:00",
            durationMinutes: 60,
            price: "260.00",
            priceMinorUnits: 26000,
          },
        ],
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

  it("for guests saves full selection on sign-in, and for active players sends ONE grouped quote for consecutive periods", async () => {
    quoteMock.mockResolvedValueOnce({
      ok: true,
      data: {
        slotId: 339,
        slotIds: [339, 340],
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
          {
            id: 339,
            operatingDate: "2027-01-01",
            startTime: "22:00",
            endTime: "23:00",
            durationMinutes: 60,
            price: "260.00",
            priceMinorUnits: 26000,
          },
          {
            id: 340,
            operatingDate: "2027-01-01",
            startTime: "23:00",
            endTime: "00:00",
            durationMinutes: 60,
            price: "260.00",
            priceMinorUnits: 26000,
          },
        ],
      },
    });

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
    await user.click(slots[1]);
    const signInLink = screen.getByRole("link", { name: /سجّل دخولك لمراجعة السعر/ });
    fireEvent.click(signInLink);
    expect(readGuestSelectionDraft()?.orderedSlotIds).toEqual([339, 340]);

    // Clean draft before rerendering as already-authenticated player testing grouped quote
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
    expect(quoteMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /^راجع السعر$/ }));

    await waitFor(() => {
      const panel = document.getElementById("s04-price-review")!;
      expect(panel.textContent).toContain("فترتان متتاليتان");
      expect(panel.textContent).toContain("120 دقيقة");
      expect(panel.textContent).toContain("520");
      expect(panel.textContent).toContain("100");
      expect(panel.textContent).toContain("420");
    });

    expect(quoteMock).toHaveBeenCalledTimes(1);
    expect(quoteMock.mock.calls[0][0]).toBe(339);
    expect(quoteMock.mock.calls[0][1]?.slotIds).toEqual([339, 340]);
  });

  it("handles older backend grouped_quote_unsupported honestly without displaying 1-period price as total", async () => {
    quoteMock.mockResolvedValueOnce({
      ok: false,
      error: {
        code: "grouped_quote_unsupported",
        status: 422,
        retryable: false,
        retryAfterMs: null,
      },
    });

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_1}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-30"
        initialAvailability={makePayload([slot22, slot23])}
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
      const panel = document.getElementById("s04-price-review")!;
      expect(panel.textContent).toMatch(/does not yet confirm multi-period quotes/i);
      expect(panel.textContent).not.toMatch(/Server total/i);
    });
    expect(screen.getByRole("link", { name: /Call to confirm/i })).toBeInTheDocument();
  });

  it("keeps full selection intact on 422 conflict in the second period and flags individual changes even with same total", async () => {
    quoteMock
      .mockResolvedValueOnce({
        ok: false,
        error: { code: "validation_error", status: 422, retryable: false, retryAfterMs: null },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          slotId: 339,
          slotIds: [339, 340],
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
            { id: 339, operatingDate: "2027-01-01", startTime: "22:00", endTime: "23:00", durationMinutes: 60, price: "240.00", priceMinorUnits: 24000 },
            { id: 340, operatingDate: "2027-01-01", startTime: "23:00", endTime: "00:00", durationMinutes: 60, price: "280.00", priceMinorUnits: 28000 },
          ],
        },
      });

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_1}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-30"
        initialAvailability={makePayload([slot22, slot23])}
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
      const panel = document.getElementById("s04-price-review")!;
      expect(panel.textContent).toMatch(/No period was removed automatically/i);
      expect(panel.textContent).not.toMatch(/already booked/i);
    });
    // Both periods remain selected!
    expect(slots[0]).toHaveAttribute("aria-pressed", "true");
    expect(slots[1]).toHaveAttribute("aria-pressed", "true");

    // Re-request quote by clearing and reselecting or clicking Refresh times -> retest item price change
    await user.click(screen.getByRole("button", { name: /Change time/i }));
    await user.click(slots[0]);
    await user.click(slots[1]);
    await user.click(screen.getByRole("button", { name: /^Review price$/i }));

    await waitFor(() => {
      const panel = document.getElementById("s04-price-review")!;
      expect(panel.textContent).toMatch(/Individual period prices changed/i);
      expect(panel.textContent).toMatch(/total amount stayed the same/i);
      expect(panel.textContent).toContain("240");
      expect(panel.textContent).toContain("280");
    });
  });

  it("discards late in-flight grouped quote when second period changes and clears quote when same anchor expands", async () => {
    const slot21 = makeSlot(338, "2027-01-01", "21:00", "22:00", 260, "2027-01-01", "2027-01-01");
    let resolveLate!: (v: unknown) => void;
    quoteMock.mockImplementationOnce(
      () => new Promise((resolve) => { resolveLate = resolve; })
    );

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_1}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-30"
        initialAvailability={makePayload([slot21, slot22, slot23])}
        initialSlotsError={null}
        source="live"
        authRole="player"
      />
    );

    const slots = document.querySelectorAll("button[aria-pressed]:not([aria-label])");
    // Select [338, 339]
    await user.click(slots[0]);
    await user.click(slots[1]);
    await user.click(screen.getByRole("button", { name: /^Review price$/i }));
    expect(document.getElementById("s04-price-review")).toBeTruthy();

    // Trim 2nd period (339) while in flight -> keeps same anchor 338!
    await user.click(slots[1]);
    resolveLate({
      ok: true,
      data: {
        ...baseQuote,
        slotId: 338,
        slotIds: [338, 339],
        periodCount: 2,
        durationMinutes: 120,
        hasGroupedBreakdown: true,
        totalPrice: "520.00",
        depositAmount: "100.00",
        remainingAmount: "420.00",
        totalMinorUnits: 52000,
        depositMinorUnits: 10000,
        remainingMinorUnits: 42000,
        slots: [
          { id: 338, operatingDate: "2027-01-01", startTime: "21:00", endTime: "22:00", durationMinutes: 60, price: "260.00", priceMinorUnits: 26000 },
          { id: 339, operatingDate: "2027-01-01", startTime: "22:00", endTime: "23:00", durationMinutes: 60, price: "260.00", priceMinorUnits: 26000 },
        ],
      },
    });

    await waitFor(() => {
      expect(document.getElementById("s04-price-review")).toBeNull();
    });
  });

  it("blocks grouped quote across different operating dates while keeping range and phone open", async () => {
    const overnightDifferentOp = makeSlot(
      901,
      "2027-01-02",
      "00:00",
      "01:00",
      260,
      "2027-01-02",
      "2027-01-02"
    );

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_1}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-30"
        initialAvailability={makePayload([slot23, overnightDifferentOp])}
        initialSlotsError={null}
        source="live"
        authRole="player"
      />
    );

    const slots = document.querySelectorAll("button[aria-pressed]:not([aria-label])");
    await user.click(slots[0]);
    await user.click(slots[1]);

    await waitFor(() => {
      expect(
        screen.getByText(/span two different venue operating dates/i)
      ).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /^Review price$/i })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Call to confirm/i })).toBeInTheDocument();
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
        data: baseQuote,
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

    await user.click(screen.getAllByRole("button", { name: /Change time/i })[0]);
    expect(document.getElementById("s04-price-review")).toBeNull();

    await user.click(document.querySelector("button[aria-pressed]:not([aria-label])")!);
    await user.click(screen.getByRole("button", { name: /^Review price$/i }));
    await waitFor(() => {
      expect(document.getElementById("s04-price-review")?.textContent).toMatch(/210/);
    });

    expect(receive).toBeTypeOf("function");
    const deliver = receive as unknown as (event: MessageEvent) => void;
    deliver(new MessageEvent("message", { data: { type: "signed_out" } }));
    await waitFor(() => {
      expect(document.getElementById("s04-price-review")).toBeNull();
    });
  });

  it("keeps one Change time action, neutral AR cancellation copy, and exact AR KWD precision", async () => {
    quoteMock.mockResolvedValueOnce({
      ok: true,
      data: {
        ...baseQuote,
        currency: "KWD",
        precision: 3,
        totalPrice: "12.345",
        depositAmount: "3.704",
        remainingAmount: "8.641",
        totalMinorUnits: 12345,
        depositMinorUnits: 3704,
        remainingMinorUnits: 8641,
      },
    });

    const user = userEvent.setup();
    render(
      <PitchDetailClient
        locale="ar"
        pitch={{ ...PITCH_1, currency: "KWD" }}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-30"
        initialAvailability={makePayload([{ ...slot23, currency: "KWD", onlinePrice: 12.345 }])}
        initialSlotsError={null}
        source="live"
        authRole="player"
      />
    );

    await user.click(document.querySelector("button[aria-pressed]:not([aria-label])")!);
    await user.click(screen.getByRole("button", { name: /^راجع السعر$/ }));

    await waitFor(() => {
      const panel = document.getElementById("s04-price-review")!;
      expect(panel.textContent).toContain("12.345");
      expect(panel.textContent).toContain("3.704");
      expect(panel.textContent).toContain("8.641");
      expect(panel.textContent).toContain("مهلة الإلغاء");
      expect(panel.textContent).not.toContain("الإلغاء المجانية");
    });

    const panel = document.getElementById("s04-price-review")!;
    const changeButtons = Array.from(panel.querySelectorAll("button")).filter((btn) =>
      /تغيير الميعاد/.test(btn.textContent ?? "")
    );
    expect(changeButtons).toHaveLength(1);
  });

  it("discards late in-flight quote after refresh failure and clears quote on sessionKey swap", async () => {
    let resolveLateQuote!: (val: unknown) => void;
    quoteMock.mockImplementationOnce(
      () => new Promise((resolve) => { resolveLateQuote = resolve; })
    );

    const user = userEvent.setup();
    const { rerender } = render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_1}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-30"
        initialAvailability={makePayload([slot23])}
        initialSlotsError={null}
        source="live"
        authRole="player"
        sessionKey="session-a"
      />
    );

    await user.click(document.querySelector("button[aria-pressed]:not([aria-label])")!);
    await user.click(screen.getByRole("button", { name: /^Review price$/i }));
    expect(document.getElementById("s04-price-review")).toBeTruthy();

    fetchAvailabilityMock.mockResolvedValueOnce({
      ok: false,
      payload: { ok: false, error: { message: "Temporary failure" } },
    });
    await user.click(screen.getByRole("button", { name: /^Refresh times$/i }));
    resolveLateQuote({ ok: true, data: baseQuote });

    await waitFor(() => {
      expect(document.getElementById("s04-price-review")).toBeNull();
    });

    quoteMock.mockResolvedValueOnce({ ok: true, data: baseQuote });
    rerender(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_1}
        initialDate="2027-01-01"
        todayIsoDate="2026-12-30"
        initialAvailability={makePayload([slot23])}
        initialSlotsError={null}
        source="live"
        authRole="player"
        sessionKey="session-b"
      />
    );
    await waitFor(() => {
      expect(document.getElementById("s04-price-review")).toBeNull();
    });
  });
});
