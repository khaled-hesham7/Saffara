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

    // Identity swap with role unchanged ("player" -> "player") must never reuse old quote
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
