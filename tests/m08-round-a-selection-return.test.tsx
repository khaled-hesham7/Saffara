import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "@/features/identity/components/LoginForm";
import { RegisterPlayerForm } from "@/features/identity/components/RegisterPlayerForm";
import {
  buildAuthHref,
  sanitizeReturnTo,
} from "@/features/identity/routing";
import { buildPublicNavigation } from "@/features/public/config/navigation";
import { PitchDetailClient } from "@/features/discovery/components/PitchDetailClient";
import {
  GUEST_SELECTION_DRAFT_KEY,
  GUEST_SELECTION_DRAFT_VERSION,
  clearGuestSelectionDraft,
  persistActiveGuestSelection,
  readGuestSelectionDraft,
  saveGuestSelectionDraft,
} from "@/features/discovery/selection-draft";
import type { PlayerPitchDetail } from "@/features/discovery/adapters/types";
import type {
  PlayingDateAvailabilityPayload,
  ResolvedPlayingSlot,
} from "@/features/discovery/playing-date";

const fetchAvailabilityMock = vi.fn();
vi.mock("@/features/discovery/client/discovery-api", () => ({
  fetchPlayingDateAvailabilityClient: (...args: unknown[]) =>
    fetchAvailabilityMock(...args),
}));

const loginMock = vi.fn();
const registerMock = vi.fn();
const logoutMock = vi.fn();
const pushMock = vi.fn();
const refreshMock = vi.fn();

vi.mock("@/actions/auth/login-action", () => ({
  loginAction: (...args: unknown[]) => loginMock(...args),
}));
vi.mock("@/actions/auth/register-player-action", () => ({
  registerPlayerAction: (...args: unknown[]) => registerMock(...args),
}));
vi.mock("@/actions/auth/logout-action", () => ({
  logoutAction: (...args: unknown[]) => logoutMock(...args),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock, replace: vi.fn() }),
  usePathname: () => "/pitches/134",
  useSearchParams: () => new URLSearchParams("date=2026-12-29"),
}));

const PITCH_134: PlayerPitchDetail = {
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

const PITCH_1: PlayerPitchDetail = {
  ...PITCH_134,
  id: 1,
  name: "Cairo Night Arena",
  openingTime: "16:00",
  closingTime: "03:00",
  onlineNightPrice: 260,
  onlineDayPrice: 260,
};

function makeSlot(
  overrides: Partial<ResolvedPlayingSlot> & {
    id: number;
    actualDate: string;
    startTime: string;
    endTime: string;
    operatingDate?: string;
    onlinePrice?: number | null;
    currency?: string;
  }
): ResolvedPlayingSlot {
  const endActualDate =
    overrides.endActualDate ??
    (overrides.endTime <= overrides.startTime ? "2026-12-30" : overrides.actualDate);
  return {
    operatingDate: overrides.operatingDate ?? overrides.actualDate,
    endActualDate,
    endsOnNextCalendarDay: endActualDate !== overrides.actualDate,
    isOvernightRollover: (overrides.operatingDate ?? overrides.actualDate) !== overrides.actualDate,
    unresolvedDateReason: null,
    timeLabel: null,
    durationMinutes: 60,
    onlinePrice: overrides.onlinePrice === undefined ? 335 : overrides.onlinePrice,
    currency: overrides.currency ?? "EGP",
    eligibility: "selectable",
    ...overrides,
  };
}

function makeAvailability(
  pitchId: number,
  playingDate: string,
  slots: ResolvedPlayingSlot[],
  operatingDates?: string[]
): PlayingDateAvailabilityPayload {
  return {
    playingDate,
    pitch: {
      id: pitchId,
      name: pitchId === 1 ? "Cairo Night Arena" : "Champions 7-a-side",
    },
    coverageStatus: "complete",
    partialReasons: [],
    requestedOperatingDates: operatingDates ?? [playingDate],
    failedOperatingDates: [],
    skippedOperatingDates: [],
    slots,
  };
}

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/pitches/134?date=2026-12-28&return_to=%2Fexplore%3Fcity%3DAlexandria");
});

afterEach(() => {
  fetchAvailabilityMock.mockReset();
  loginMock.mockReset();
  registerMock.mockReset();
  logoutMock.mockReset();
  pushMock.mockReset();
  refreshMock.mockReset();
  window.sessionStorage.clear();
});

describe("M08 Round A — Return destination policy & auth links", () => {
  it("allows exact /about and /contact routes while still blocking subpaths and external origins", () => {
    expect(sanitizeReturnTo("/about", "ar")).toBe("/about");
    expect(sanitizeReturnTo("/about", "en")).toBe("/en/about");
    expect(sanitizeReturnTo("/en/contact", "ar")).toBe("/contact");
    expect(sanitizeReturnTo("/contact#help", "en")).toBe("/en/contact#help");
    expect(sanitizeReturnTo("/about/sub", "ar")).toBeNull();
    expect(sanitizeReturnTo("/contact/evil", "en")).toBeNull();
    expect(sanitizeReturnTo("https://evil.example/about", "ar")).toBeNull();
    expect(sanitizeReturnTo("//evil.example/contact", "en")).toBeNull();
  });

  it("buildAuthHref produces single-encoded localized return_to and avoids auth loops", () => {
    const arHref = buildAuthHref(
      "ar",
      "login",
      "/pitches/134?date=2026-12-29&return_to=%2Fexplore%3Fcity%3DCairo"
    );
    const parsed = new URL(arHref, "https://suffara.local");
    expect(parsed.pathname).toBe("/login");
    expect(parsed.searchParams.get("return_to")).toBe(
      "/pitches/134?date=2026-12-29&return_to=%2Fexplore%3Fcity%3DCairo"
    );
    expect(buildAuthHref("en", "register", "/login")).toBe("/en/register");
    expect(buildAuthHref("ar", "login", "https://evil.example")).toBe("/login");
  });

  it("buildPublicNavigation forwards player return_to without altering owner entry points or account link", () => {
    const target = "/pitches/134?date=2026-12-29";
    const guestNav = buildPublicNavigation("ar", false, target);
    expect(guestNav.signInItem.href).toBe(
      `/login?return_to=${encodeURIComponent(target)}`
    );
    expect(guestNav.registerItem.href).toBe(
      `/register?return_to=${encodeURIComponent(target)}`
    );
    const owners = guestNav.footerGroups.find((g) => g.id === "owners")!;
    expect(owners.items.find((i) => i.id === "for-venues")?.href).toBe("/for-venues");
    expect(owners.items.find((i) => i.id === "apply-venue")?.href).toBe("/for-venues/apply");
    expect(owners.items.find((i) => i.id === "owner-login")?.href).toBe("/login");
    expect(guestNav.accountItem.href).toBe("/login");
  });

  it("LoginForm and RegisterPlayerForm preserve return_to when switching between forms in AR and EN", () => {
    const arTarget = "/pitches/134?date=2026-12-29";
    const { unmount } = render(
      <LoginForm locale="ar" returnTo={arTarget} isReviewMode={false} />
    );
    const toReg = screen.getByRole("link", { name: /أنشئ حساب لاعب/i });
    expect(toReg.getAttribute("href")).toBe(
      `/register?return_to=${encodeURIComponent(arTarget)}`
    );
    unmount();

    const enTarget = "/en/pitches/134?date=2026-12-29";
    render(
      <RegisterPlayerForm locale="en" returnTo={enTarget} isReviewMode={false} />
    );
    const toLogin = screen.getByRole("link", { name: /Sign in/i });
    expect(toLogin.getAttribute("href")).toBe(
      `/en/login?return_to=${encodeURIComponent(enTarget)}`
    );
  });

  it("keeps guest draft on failed login and clears guest draft on non-player login success", async () => {
    saveGuestSelectionDraft({
      pitchId: 134,
      playingDate: "2026-12-29",
      orderedSlotIds: [11, 12],
      operatingDates: ["2026-12-29", "2026-12-29"],
      slotActualDates: ["2026-12-29", "2026-12-29"],
      slotEndActualDates: ["2026-12-29", "2026-12-29"],
      slotStartTimes: ["19:00", "20:00"],
      slotEndTimes: ["20:00", "21:00"],
      expectedPriceHints: [335, 335],
      expectedCurrencyHints: ["EGP", "EGP"],
    });

    loginMock.mockResolvedValueOnce({
      ok: false,
      outcome: "invalid_credentials",
      source: "live",
    });

    const user = userEvent.setup();
    render(
      <LoginForm
        locale="en"
        returnTo="/en/pitches/134?date=2026-12-29"
        isReviewMode={false}
      />
    );
    await user.type(screen.getByLabelText(/Phone number or email/i), "player@suffara.test");
    await user.type(screen.getByLabelText(/^Password/i), "WrongPass!");
    await user.click(screen.getByRole("button", { name: /Sign in/i }));

    await waitFor(() => {
      expect(screen.getByText(/Invalid phone\/email or password/i)).toBeInTheDocument();
    });
    expect(readGuestSelectionDraft()).not.toBeNull();

    // Now simulate successful owner login -> incompatible with player selection draft -> must clear
    loginMock.mockResolvedValueOnce({
      ok: true,
      outcome: "active",
      source: "live",
      identity: {
        id: 2,
        name: "Owner",
        role: "tenant_owner",
        tenantName: "Club",
        tenantStatus: "active",
        isBillingRestricted: false,
      },
      destination: {
        kind: "redirect",
        href: "/en/pitches/134?date=2026-12-29",
      },
    });
    await user.type(screen.getByLabelText(/^Password/i), "OwnerPass!");
    await user.click(screen.getByRole("button", { name: /Sign in/i }));
    await waitFor(() => {
      expect(pushMock).toHaveBeenCalled();
    });
    expect(readGuestSelectionDraft()).toBeNull();
  });

  it("redirects successful A02 registration back to the preserved pitch and date", async () => {
    registerMock.mockResolvedValueOnce({
      ok: true,
      outcome: "active",
      source: "live",
      identity: {
        id: 99,
        name: "New Player",
        role: "player",
        tenantName: null,
        tenantStatus: null,
        isBillingRestricted: false,
      },
      destination: {
        kind: "redirect",
        href: "/en/pitches/134?date=2026-12-29",
      },
    });
    const user = userEvent.setup();
    render(
      <RegisterPlayerForm
        locale="en"
        returnTo="/en/pitches/134?date=2026-12-29"
        isReviewMode={false}
      />
    );
    await user.type(screen.getByLabelText(/Full name/i), "New Player");
    await user.type(screen.getByLabelText(/Phone/i), "01012345678");
    await user.type(screen.getByLabelText(/Email/i), "new@suffara.test");
    await user.type(screen.getByLabelText(/^Password/i), "ValidPass!123");
    await user.click(screen.getByRole("button", { name: /Create account/i }));

    await waitFor(() => {
      expect(registerMock).toHaveBeenCalledWith(
        expect.objectContaining({ returnTo: "/en/pitches/134?date=2026-12-29" })
      );
      expect(pushMock).toHaveBeenCalledWith("/en/pitches/134?date=2026-12-29");
    });
  });
});

describe("M08 Round A — Selection draft storage safety", () => {
  it("stores minimal untrusted data, rejects expired/malformed entries, and tolerates blocked storage", () => {
    const saved = saveGuestSelectionDraft(
      {
        pitchId: 134,
        playingDate: "2026-12-29",
        orderedSlotIds: [101, 102],
        operatingDates: ["2026-12-29", "2026-12-29"],
        slotActualDates: ["2026-12-29", "2026-12-29"],
        slotEndActualDates: ["2026-12-29", "2026-12-29"],
        slotStartTimes: ["19:00", "20:00"],
        slotEndTimes: ["20:00", "21:00"],
        expectedPriceHints: [0, null],
        expectedCurrencyHints: ["EGP", "EGP"],
      },
      undefined,
      1_000_000
    );
    expect(saved).toBe(true);
    const raw = JSON.parse(window.sessionStorage.getItem(GUEST_SELECTION_DRAFT_KEY)!);
    expect(raw.v).toBe(GUEST_SELECTION_DRAFT_VERSION);
    expect(raw.expectedPriceHints).toEqual([0, null]);
    expect(raw.token).toBeUndefined();
    expect(raw.email).toBeUndefined();
    expect(raw.phone).toBeUndefined();
    expect(readGuestSelectionDraft(undefined, 1_000_000 + 31 * 60_000)).toBeNull();

    // Legacy v1 draft lacking time comparison fields is cleanly discarded
    window.sessionStorage.setItem(
      GUEST_SELECTION_DRAFT_KEY,
      JSON.stringify({
        v: 1,
        pitchId: 134,
        playingDate: "2026-12-29",
        orderedSlotIds: [101],
        operatingDates: ["2026-12-29"],
        slotActualDates: ["2026-12-29"],
        expectedPriceHints: [335],
        expectedCurrencyHints: ["EGP"],
        savedAtMs: Date.now(),
      })
    );
    expect(readGuestSelectionDraft()).toBeNull();
    expect(window.sessionStorage.getItem(GUEST_SELECTION_DRAFT_KEY)).toBeNull();

    // Malformed payload is discarded cleanly
    window.sessionStorage.setItem(GUEST_SELECTION_DRAFT_KEY, "{broken");
    expect(readGuestSelectionDraft()).toBeNull();
    expect(window.sessionStorage.getItem(GUEST_SELECTION_DRAFT_KEY)).toBeNull();

    // Blocked storage never throws
    const blocked: Storage = {
      length: 0,
      clear: () => { throw new Error("blocked"); },
      getItem: () => { throw new Error("blocked"); },
      key: () => null,
      removeItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
    };
    expect(
      saveGuestSelectionDraft(
        {
          pitchId: 1,
          playingDate: "2026-12-29",
          orderedSlotIds: [1],
          operatingDates: ["2026-12-29"],
          slotActualDates: ["2026-12-29"],
          slotEndActualDates: ["2026-12-29"],
          slotStartTimes: ["19:00"],
          slotEndTimes: ["20:00"],
          expectedPriceHints: [200],
          expectedCurrencyHints: ["EGP"],
        },
        blocked
      )
    ).toBe(false);
    expect(readGuestSelectionDraft(blocked)).toBeNull();
    expect(() => clearGuestSelectionDraft(blocked)).not.toThrow();
  });
});

describe("M08 Round A — PitchDetailClient URL sync & post-auth S04 recovery", () => {
  it("syncs playing date changes into the URL while preserving return_to and supports browser popstate", async () => {
    const day28 = makeAvailability(134, "2026-12-28", [
      makeSlot({ id: 1, actualDate: "2026-12-28", startTime: "19:00", endTime: "20:00" }),
    ]);
    const day29 = makeAvailability(134, "2026-12-29", [
      makeSlot({ id: 2, actualDate: "2026-12-29", startTime: "19:00", endTime: "20:00" }),
    ]);

    fetchAvailabilityMock
      .mockResolvedValueOnce({ ok: true, payload: { ok: true, data: day29 } })
      .mockResolvedValueOnce({ ok: true, payload: { ok: true, data: day28 } });

    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_134}
        initialDate="2026-12-28"
        todayIsoDate="2026-12-28"
        initialAvailability={day28}
        initialSlotsError={null}
        returnToHref="/en/explore?city=Alexandria"
        source="live"
        authRole="guest"
      />
    );

    const dateInput = screen.getByLabelText(/Actual playing date/i);
    fireEvent.change(dateInput, { target: { value: "2026-12-29" } });

    await waitFor(() => {
      const url = new URL(window.location.href);
      expect(url.searchParams.get("date")).toBe("2026-12-29");
      expect(url.searchParams.get("return_to")).toBe("/explore?city=Alexandria");
    });

    // Simulate browser Back to Dec 28
    window.history.replaceState(null, "", "/pitches/134?date=2026-12-28&return_to=%2Fexplore%3Fcity%3DAlexandria");
    window.dispatchEvent(new PopStateEvent("popstate"));

    await waitFor(() => {
      expect(dateInput).toHaveValue("2026-12-28");
    });
  });

  it("restores and revalidates a midnight-crossing selection for a returning player across BOTH actual dates", async () => {
    const slot23 = makeSlot({
      id: 901,
      operatingDate: "2026-12-29",
      actualDate: "2026-12-29",
      endActualDate: "2026-12-30",
      startTime: "23:00",
      endTime: "00:00",
      onlinePrice: 260,
    });
    const slot00 = makeSlot({
      id: 902,
      operatingDate: "2026-12-29",
      actualDate: "2026-12-30",
      endActualDate: "2026-12-30",
      isOvernightRollover: true,
      startTime: "00:00",
      endTime: "01:00",
      onlinePrice: 260,
    });

    saveGuestSelectionDraft({
      pitchId: 1,
      playingDate: "2026-12-29",
      orderedSlotIds: [901, 902],
      operatingDates: ["2026-12-29", "2026-12-29"],
      slotActualDates: ["2026-12-29", "2026-12-30"],
      slotEndActualDates: ["2026-12-30", "2026-12-30"],
      slotStartTimes: ["23:00", "00:00"],
      slotEndTimes: ["00:00", "01:00"],
      expectedPriceHints: [260, 260],
      expectedCurrencyHints: ["EGP", "EGP"],
    });

    const payload29 = makeAvailability(1, "2026-12-29", [slot23]);
    const payload30 = makeAvailability(1, "2026-12-30", [slot00], ["2026-12-29", "2026-12-30"]);

    fetchAvailabilityMock.mockImplementation(async ({ playingDate }: { playingDate: string }) => {
      if (playingDate === "2026-12-29") return { ok: true, payload: { ok: true, data: payload29 } };
      if (playingDate === "2026-12-30") return { ok: true, payload: { ok: true, data: payload30 } };
      return { ok: false, payload: { ok: false } };
    });

    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_1}
        initialDate="2026-12-29"
        todayIsoDate="2026-12-28"
        initialAvailability={payload29}
        initialSlotsError={null}
        source="live"
        authRole="player"
      />
    );

    await waitFor(() => {
      expect(fetchAvailabilityMock).toHaveBeenCalledWith(
        expect.objectContaining({ pitchId: 1, playingDate: "2026-12-29" })
      );
      expect(fetchAvailabilityMock).toHaveBeenCalledWith(
        expect.objectContaining({ pitchId: 1, playingDate: "2026-12-30" })
      );
    });

    await waitFor(() => {
      const contact = document.getElementById("s04-contact-section")!;
      expect(contact.textContent).toMatch(/120\s*min/i);
      expect(contact.textContent).toMatch(/520/);
    });
    // Consumed once -> must not remain in sessionStorage
    expect(readGuestSelectionDraft()).toBeNull();
  });

  it("requires explicit price review when returned slot price changed and keeps CTA general until confirmed", async () => {
    const oldSlot1 = makeSlot({ id: 201, actualDate: "2026-12-29", startTime: "19:00", endTime: "20:00", onlinePrice: 335 });
    const oldSlot2 = makeSlot({ id: 202, actualDate: "2026-12-29", startTime: "20:00", endTime: "21:00", onlinePrice: 335 });
    const freshSlot1 = makeSlot({ id: 201, actualDate: "2026-12-29", startTime: "19:00", endTime: "20:00", onlinePrice: 400 });
    const freshSlot2 = makeSlot({ id: 202, actualDate: "2026-12-29", startTime: "20:00", endTime: "21:00", onlinePrice: 335 });

    saveGuestSelectionDraft({
      pitchId: 134,
      playingDate: "2026-12-29",
      orderedSlotIds: [201, 202],
      operatingDates: ["2026-12-29", "2026-12-29"],
      slotActualDates: ["2026-12-29", "2026-12-29"],
      slotEndActualDates: ["2026-12-29", "2026-12-29"],
      slotStartTimes: ["19:00", "20:00"],
      slotEndTimes: ["20:00", "21:00"],
      expectedPriceHints: [335, 335],
      expectedCurrencyHints: ["EGP", "EGP"],
    });

    fetchAvailabilityMock.mockResolvedValueOnce({
      ok: true,
      payload: { ok: true, data: makeAvailability(134, "2026-12-29", [freshSlot1, freshSlot2]) },
    });

    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_134}
        initialDate="2026-12-29"
        todayIsoDate="2026-12-28"
        initialAvailability={makeAvailability(134, "2026-12-29", [oldSlot1, oldSlot2])}
        initialSlotsError={null}
        source="live"
        authRole="player"
      />
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Confirm updated price|Accept updated price/i })).toBeInTheDocument();
    });
    expect(screen.getByRole("link", { name: /Call for general/i })).toBeInTheDocument();
  });

  it("keeps range clearly unconfirmed on removed slot or failed second-day read without silently shortening", async () => {
    const slot23 = makeSlot({
      id: 911,
      operatingDate: "2026-12-29",
      actualDate: "2026-12-29",
      endActualDate: "2026-12-30",
      startTime: "23:00",
      endTime: "00:00",
      onlinePrice: 260,
    });
    saveGuestSelectionDraft({
      pitchId: 1,
      playingDate: "2026-12-29",
      orderedSlotIds: [911, 912],
      operatingDates: ["2026-12-29", "2026-12-29"],
      slotActualDates: ["2026-12-29", "2026-12-30"],
      slotEndActualDates: ["2026-12-30", "2026-12-30"],
      slotStartTimes: ["23:00", "00:00"],
      slotEndTimes: ["00:00", "01:00"],
      expectedPriceHints: [260, 260],
      expectedCurrencyHints: ["EGP", "EGP"],
    });

    fetchAvailabilityMock.mockImplementation(async ({ playingDate }: { playingDate: string }) => {
      if (playingDate === "2026-12-29") {
        return { ok: true, payload: { ok: true, data: makeAvailability(1, "2026-12-29", [slot23]) } };
      }
      return { ok: false, payload: { ok: false, error: { message: "Network error" } } };
    });

    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_1}
        initialDate="2026-12-29"
        todayIsoDate="2026-12-28"
        initialAvailability={makeAvailability(1, "2026-12-29", [slot23])}
        initialSlotsError={null}
        source="live"
        authRole="player"
      />
    );

    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Call for general/i })).toBeInTheDocument();
      expect(screen.getByText(/couldn't re-verify|could not be re-verified|not confirmed/i)).toBeInTheDocument();
    });
  });

  it("discards a late draft recovery response if the player clears the selection before it finishes", async () => {
    const slot1 = makeSlot({ id: 301, actualDate: "2026-12-29", startTime: "19:00", endTime: "20:00" });
    saveGuestSelectionDraft({
      pitchId: 134,
      playingDate: "2026-12-29",
      orderedSlotIds: [301],
      operatingDates: ["2026-12-29"],
      slotActualDates: ["2026-12-29"],
      slotEndActualDates: ["2026-12-29"],
      slotStartTimes: ["19:00"],
      slotEndTimes: ["20:00"],
      expectedPriceHints: [335],
      expectedCurrencyHints: ["EGP"],
    });

    let resolveLate!: (val: unknown) => void;
    fetchAvailabilityMock.mockImplementationOnce(
      () => new Promise((resolve) => { resolveLate = resolve; })
    );

    render(
      <PitchDetailClient
        locale="en"
        pitch={PITCH_134}
        initialDate="2026-12-29"
        todayIsoDate="2026-12-28"
        initialAvailability={makeAvailability(134, "2026-12-29", [slot1])}
        initialSlotsError={null}
        source="live"
        authRole="player"
      />
    );

    // Player changes date while draft revalidation is still in-flight
    const dateInput = screen.getByLabelText(/Actual playing date/i);
    fetchAvailabilityMock.mockResolvedValueOnce({
      ok: true,
      payload: { ok: true, data: makeAvailability(134, "2026-12-30", []) },
    });
    fireEvent.change(dateInput, { target: { value: "2026-12-30" } });

    resolveLate({
      ok: true,
      payload: { ok: true, data: makeAvailability(134, "2026-12-29", [slot1]) },
    });

    await waitFor(() => {
      expect(dateInput).toHaveValue("2026-12-30");
    });
    const contact = document.getElementById("s04-contact-section")!;
    expect(contact.textContent).not.toMatch(/60\s*min/i);
  });
});

describe("Independent Round A review", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/en/pitches/134?date=2026-12-29");
  });
  const date = "2026-12-29";
  const op = date;
  const slot = makeSlot({ id: 201, actualDate: date, startTime: "19:00", endTime: "20:00", onlinePrice: 335 });
  const later = makeSlot({ id: 202, actualDate: date, startTime: "20:00", endTime: "21:00", onlinePrice: 335 });
  const show = (role: "guest" | "player", items = [slot, later], pitch = PITCH_134) =>
    render(
      <PitchDetailClient
        locale="en"
        pitch={pitch}
        initialDate={date}
        todayIsoDate="2026-12-28"
        initialAvailability={makeAvailability(pitch.id, date, items)}
        initialSlotsError={null}
        source="live"
        authRole={role}
      />
    );
  const fresh = (items: ResolvedPlayingSlot[]) =>
    fetchAvailabilityMock.mockResolvedValueOnce({
      ok: true,
      payload: { ok: true, data: makeAvailability(134, date, items) },
    });
  const pick = () => fireEvent.click(document.querySelector("button[aria-pressed]:not([aria-label])")!);
  const ready = () => !!screen.queryByRole("link", { name: /Call to confirm time and price/i });
  const review = () => !!screen.queryByRole("button", { name: /Confirm updated price|Accept updated price/i });
  function start() {
    const guest = show("guest");
    pick();
    expect(ready()).toBe(true);
    return guest;
  }
  function saveAndLeave(guest: ReturnType<typeof render>) {
    expect(persistActiveGuestSelection()).toBe(true);
    guest.unmount();
    expect(readGuestSelectionDraft()?.orderedSlotIds).toEqual([201]);
  }

  it("A1 retains an unaccepted price review after authentication", async () => {
    const guest = start();
    const updated = { ...slot, onlinePrice: 400 };
    fresh([updated, later]);
    fireEvent.click(screen.getByRole("button", { name: /Refresh times/i }));
    await waitFor(() => expect(review()).toBe(true));
    expect(ready()).toBe(false);
    saveAndLeave(guest);
    fresh([updated, later]);
    show("player", [updated, later]);
    await waitFor(() => expect(readGuestSelectionDraft()).toBeNull());
    expect({ review: review(), ready: ready() }).toEqual({ review: true, ready: false });
  });

  it("A1b avoids a redundant price prompt when updated price was explicitly accepted before auth", async () => {
    const guest = start();
    const updated = { ...slot, onlinePrice: 400 };
    fresh([updated, later]);
    fireEvent.click(screen.getByRole("button", { name: /Refresh times/i }));
    await waitFor(() => expect(review()).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: /Confirm updated price|Accept updated price/i }));
    expect(ready()).toBe(true);
    saveAndLeave(guest);
    fresh([updated, later]);
    show("player", [updated, later]);
    await waitFor(() => expect(readGuestSelectionDraft()).toBeNull());
    expect({ review: review(), ready: ready() }).toEqual({ review: false, ready: true });
  });

  it("A2 does not restore a different time for the same ID and price", async () => {
    saveAndLeave(start());
    const moved = { ...slot, startTime: "17:00", endTime: "18:00" };
    fresh([moved, later]);
    show("player", [moved, later]);
    await waitFor(() => expect(readGuestSelectionDraft()).toBeNull());
    expect(ready()).toBe(false);
  });

  it("A3 supports an explicit fresh selection when the original slot disappeared", async () => {
    saveAndLeave(start());
    fresh([later]);
    show("player", [later]);
    await screen.findByText(/Availability or details changed/i);
    expect(ready()).toBe(false);
    pick();
    expect(document.querySelector("button[aria-pressed=true]:not([aria-label])")).toBeTruthy();
    expect(ready()).toBe(true);
  });

  it("A4 discards a guest draft for another pitch and never replays it on revisit", async () => {
    saveAndLeave(start());
    window.history.replaceState(null, "", "/en/pitches/1?date=2026-12-29");
    const other = show("player", [later], PITCH_1);
    expect(fetchAvailabilityMock).not.toHaveBeenCalled();
    expect(readGuestSelectionDraft()).toBeNull();
    other.unmount();

    window.history.replaceState(null, "", "/en/pitches/134?date=2026-12-29");
    show("player", [slot, later], PITCH_134);
    expect(fetchAvailabilityMock).not.toHaveBeenCalled();
    expect(ready()).toBe(false);
  });

  it("A5 allows explicit reselection on day one and retry continuation after a day two read error", async () => {
    window.history.replaceState(null, "", "/en/pitches/1?date=2026-12-29");
    const night = makeSlot({
      id: 911,
      operatingDate: op,
      actualDate: date,
      endActualDate: "2026-12-30",
      startTime: "23:00",
      endTime: "00:00",
      onlinePrice: 260,
    });
    saveGuestSelectionDraft({
      pitchId: 1,
      playingDate: date,
      orderedSlotIds: [911, 912],
      operatingDates: [op, op],
      slotActualDates: [date, "2026-12-30"],
      slotEndActualDates: ["2026-12-30", "2026-12-30"],
      slotStartTimes: ["23:00", "00:00"],
      slotEndTimes: ["00:00", "01:00"],
      expectedPriceHints: [260, 260],
      expectedCurrencyHints: ["EGP", "EGP"],
    });
    fetchAvailabilityMock.mockImplementation(async ({ playingDate }: { playingDate: string }) =>
      playingDate === date
        ? { ok: true, payload: { ok: true, data: makeAvailability(1, date, [night]) } }
        : { ok: false, payload: { ok: false, error: { message: "Network error" } } }
    );
    show("player", [night], PITCH_1);
    await screen.findByText(/couldn't re-verify/i);
    expect(screen.queryByText(/No slot starts right at midnight/i)).not.toBeInTheDocument();
    expect(ready()).toBe(false);
    pick();
    expect(document.querySelector("button[aria-pressed=true]:not([aria-label])")).toBeTruthy();
    expect(ready()).toBe(true);
    expect(screen.getByRole("button", { name: /Load times after midnight/i })).toBeInTheDocument();
  });

  it.each(["offline", "no-message"] as const)("A6 prevents stale primary selection after %s", async (mode) => {
    saveAndLeave(start());
    if (mode === "offline") fetchAvailabilityMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    else fetchAvailabilityMock.mockResolvedValueOnce({ ok: false, status: 503, payload: { ok: false } });
    show("player");
    await screen.findByText(/couldn't re-verify/i);
    expect(ready()).toBe(false);
    const old = document.querySelector<HTMLButtonElement>("button[aria-pressed]:not([aria-label])");
    if (old && !old.disabled) fireEvent.click(old);
    expect(ready()).toBe(false);
    fresh([later]);
    fireEvent.click(screen.getByRole("button", { name: /Refresh times/i }));
    await waitFor(() => expect(fetchAvailabilityMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(document.querySelector("button[aria-pressed=false]:not([aria-label])")).toBeTruthy());
    pick();
    expect(ready()).toBe(true);
  });

  it("does not report midnight as unavailable without an active range", async () => {
    const day2 = "2026-12-30";
    const late = makeSlot({
      id: 901,
      actualDate: date,
      startTime: "23:00",
      endTime: "00:00",
      endActualDate: day2,
    });
    const midnight = makeSlot({
      id: 902,
      actualDate: day2,
      operatingDate: date,
      startTime: "00:00",
      endTime: "01:00",
    });
    saveGuestSelectionDraft({
      pitchId: 1,
      playingDate: date,
      orderedSlotIds: [901, 902],
      operatingDates: [date, date],
      slotActualDates: [date, day2],
      slotEndActualDates: [day2, day2],
      slotStartTimes: ["23:00", "00:00"],
      slotEndTimes: ["00:00", "01:00"],
      expectedPriceHints: [335, 335],
      expectedCurrencyHints: ["EGP", "EGP"],
    });
    let offline = true;
    fetchAvailabilityMock.mockImplementation(async ({ playingDate }: { playingDate: string }) => {
      if (offline && playingDate === date) throw new TypeError("Failed to fetch");
      return {
        ok: true,
        payload: {
          ok: true,
          data: makeAvailability(1, playingDate, playingDate === date ? [late] : [midnight]),
        },
      };
    });
    show("player", [late], PITCH_1);
    const retry = await screen.findByRole("button", { name: /^Retry$/i });
    const unavailable = () => !!screen.queryByText(/No slot starts right at midnight/i);
    const duringFailure = unavailable();
    offline = false;
    fireEvent.click(retry);
    const buttons = () =>
      document.querySelectorAll<HTMLButtonElement>("button[aria-pressed]:not([aria-label])");
    await waitFor(() => expect(buttons().length).toBe(1));
    const afterRetry = unavailable();
    pick();
    await waitFor(() => expect(buttons().length).toBe(2));
    fireEvent.click(buttons()[1]);
    expect(document.getElementById("s04-contact-section")?.textContent).toMatch(/120\s*min/);
    expect({ duringFailure, afterRetry }).toEqual({ duringFailure: false, afterRetry: false });
  });
});
