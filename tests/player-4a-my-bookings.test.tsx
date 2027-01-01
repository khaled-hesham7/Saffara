import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildBookingDetailHref,
  buildBookingsListHref,
  parseBookingsPageParam,
} from "@/features/checkout/booking-dates";
import { BookingStatusClient } from "@/features/checkout/components/BookingStatusClient";
import { MyBookingsClient } from "@/features/checkout/components/MyBookingsClient";
import type { PlayerBooking } from "@/features/checkout/adapters/booking-adapter";
import { sanitizeReturnTo } from "@/features/identity/routing";
import { buildPublicNavigation } from "@/features/public/config/navigation";

const refreshMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: refreshMock, replace: vi.fn() }),
  usePathname: () => "/bookings",
  useSearchParams: () => new URLSearchParams(),
}));

const fetchBookingsPageMock = vi.fn();
const fetchBookingMock = vi.fn();
vi.mock("@/features/checkout/client/booking-api", () => ({
  fetchPlayerBookingsPageClient: (...args: unknown[]) => fetchBookingsPageMock(...args),
  fetchPlayerBookingClient: (...args: unknown[]) => fetchBookingMock(...args),
}));

const BASE_BOOKING: PlayerBooking = {
  id: 1,
  bookingCode: "MLB-OVERNIGHT1",
  bookingType: "online",
  status: "pending_payment",
  venue: { id: 1, name: "ستاد النيل الرياضي", city: "القاهرة" },
  pitch: { id: 10, name: "ملعب النجوم الخماسي" },
  slot: {
    id: 2,
    operatingDate: "2027-01-03",
    startTime: "23:00",
    endTime: "01:00",
    timezone: "Africa/Cairo",
  },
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
  lockedUntil: "2027-01-01T18:30:00+00:00",
  payments: [
    {
      paymentCode: "WEB-PEND1",
      paymentType: "deposit",
      paymentMethod: "instapay",
      amount: "100.00",
      amountMinorUnits: 10000,
      currency: "EGP",
      precision: 2,
      status: "pending",
      paidAt: null,
    },
  ],
  createdAt: "2027-01-01T18:00:00+00:00",
  cancelledAt: null,
};

afterEach(() => {
  refreshMock.mockReset();
  fetchBookingsPageMock.mockReset();
  fetchBookingMock.mockReset();
  vi.unstubAllGlobals();
});

describe("Player 4a — Navigation policy, safe return & page params", () => {
  it("exposes My bookings strictly for active players and excludes guests or non-players", () => {
    const guest = buildPublicNavigation("ar", false, null, false);
    expect(guest.myBookingsItem).toBeUndefined();
    expect(guest.footerGroups.find((g) => g.id === "players")?.items.map((i) => i.id)).toEqual([
      "register",
      "login",
    ]);

    const nonPlayer = buildPublicNavigation("en", true, null, false);
    expect(nonPlayer.myBookingsItem).toBeUndefined();

    const activePlayer = buildPublicNavigation("ar", true, null, true);
    expect(activePlayer.myBookingsItem?.label).toBe("حجوزاتي");
    expect(activePlayer.myBookingsItem?.href).toBe("/bookings");
    expect(
      activePlayer.footerGroups.find((g) => g.id === "players")?.items.map((i) => i.id)
    ).toEqual(["my-bookings", "account"]);
  });

  it("allows exact /bookings and /bookings/{id} in sanitizeReturnTo without widening unrelated paths", () => {
    expect(sanitizeReturnTo("/bookings", "ar")).toBe("/bookings");
    expect(sanitizeReturnTo("/en/bookings?page=2", "en")).toBe("/en/bookings?page=2");
    expect(sanitizeReturnTo("/bookings/42?from_page=2", "ar")).toBe("/bookings/42?from_page=2");
    expect(sanitizeReturnTo("/bookings-evil", "ar")).toBeNull();
    expect(sanitizeReturnTo("/partner", "ar")).toBeNull();
    expect(sanitizeReturnTo("/account", "ar")).toBeNull();
  });

  it("validates page query parameters strictly", () => {
    expect(parseBookingsPageParam(undefined)).toEqual({ page: 1, valid: true });
    expect(parseBookingsPageParam("2")).toEqual({ page: 2, valid: true });
    expect(parseBookingsPageParam("0")).toEqual({ page: 1, valid: false });
    expect(parseBookingsPageParam("-3")).toEqual({ page: 1, valid: false });
    expect(parseBookingsPageParam("abc")).toEqual({ page: 1, valid: false });
    expect(parseBookingsPageParam("2.5")).toEqual({ page: 1, valid: false });
    expect(buildBookingsListHref("en", 1)).toBe("/en/bookings");
    expect(buildBookingsListHref("en", 2)).toBe("/en/bookings?page=2");
    expect(buildBookingDetailHref("ar", 77, 2)).toBe("/bookings/77?from_page=2");
  });
});

describe("Player 4a — MyBookingsClient UI & recovery", () => {
  it("renders mixed statuses in API order, separates refunds, labels historical deposit on cancelled, marks unknown payments, and keeps overnight grouped periods together", () => {
    const confirmed: PlayerBooking = {
      ...BASE_BOOKING,
      id: 2,
      bookingCode: "MLB-CONF2",
      status: "confirmed",
      pitch: { id: 11, name: "Pitch B" },
      slotIds: [5],
      periodCount: 1,
      durationMinutes: 60,
      slots: [{ id: 5, operatingDate: "2027-01-04", startTime: "00:00", endTime: "01:00", durationMinutes: 60, price: "200.00", priceMinorUnits: 20000 }],
      slot: { id: 5, operatingDate: "2027-01-04", startTime: "00:00", endTime: "01:00", timezone: "Africa/Cairo" },
      totalPrice: "200.00",
      totalMinorUnits: 20000,
      depositAmount: "50.00",
      depositMinorUnits: 5000,
      paidAmount: "50.00",
      paidMinorUnits: 5000,
      remainingAmount: "150.00",
      remainingMinorUnits: 15000,
      lockedUntil: null,
      payments: null, // omitted -> unknown!
    };
    const cancelledRefund: PlayerBooking = {
      ...BASE_BOOKING,
      id: 3,
      bookingCode: "MLB-CANC-LONG-CODE-1234567890",
      status: "cancelled",
      totalPrice: "300.00",
      totalMinorUnits: 30000,
      depositAmount: "60.00",
      depositMinorUnits: 6000,
      paidAmount: "60.00",
      paidMinorUnits: 6000,
      remainingAmount: "0.00",
      remainingMinorUnits: 0,
      lockedUntil: null,
      payments: [
        { paymentCode: "WEB-C", paymentType: "deposit", paymentMethod: "instapay", amount: "60.00", amountMinorUnits: 6000, currency: "EGP", precision: 2, status: "completed", paidAt: "2027-01-01T18:05:00Z" },
        { paymentCode: "REF-C", paymentType: "refund", paymentMethod: "instapay", amount: "60.00", amountMinorUnits: 6000, currency: "EGP", precision: 2, status: "pending", paidAt: null },
      ],
    };

    const { container } = render(
      <MyBookingsClient
        locale="en"
        requestedPage={2}
        initialPage={{ items: [BASE_BOOKING, confirmed, cancelledRefund], currentPage: 2, perPage: 15, total: 18, lastPage: 2 }}
        pitchSchedules={{ "10": { openingTime: "22:00", closingTime: "02:00" } }} // Pitch 11 intentionally omitted!
      />
    );

    const cards = container.querySelectorAll("ul > li");
    expect(cards).toHaveLength(3);
    // Card 1: overnight grouped pending hold + Transfer under review
    expect(cards[0].textContent).toContain("Sun, Jan 3 (Ends Mon, Jan 4)");
    expect(cards[0].textContent).toContain("2 consecutive periods");
    expect(cards[0].textContent).toContain("Transfer under review");
    // Card 2: standalone post-midnight without pitch hours -> explicit operating date + unverified notice + unknown payments
    expect(cards[1].textContent).toContain("Venue operating date");
    expect(cards[1].textContent).toContain("Actual date unverified");
    expect(cards[1].textContent).toContain("Payment status unknown");
    // Card 3: cancelled -> historical deposit, No balance due, Refund pending review
    expect(cards[2].textContent).toContain("Deposit (historical)");
    expect(cards[2].textContent).toContain("No balance due");
    expect(cards[2].textContent).toContain("Refund pending review");
    // Detail link preserves page=2
    expect(cards[0].querySelector("a")?.getAttribute("href")).toBe("/en/bookings/1?from_page=2");
  });

  it("handles first-page empty state and out-of-range page recovery distinctly", () => {
    const empty = render(
      <MyBookingsClient
        locale="ar"
        requestedPage={1}
        initialPage={{ items: [], currentPage: 1, perPage: 15, total: 0, lastPage: 1 }}
        pitchSchedules={{}}
      />
    );
    expect(empty.getByText("لا توجد حجوزات حتى الآن")).toBeInTheDocument();
    expect(empty.getByRole("link", { name: "تصفّح الملاعب" })).toHaveAttribute("href", "/explore");
    empty.unmount();

    const oor = render(
      <MyBookingsClient
        locale="ar"
        requestedPage={5}
        initialPage={{ items: [], currentPage: 5, perPage: 15, total: 18, lastPage: 2 }}
        pitchSchedules={{}}
      />
    );
    expect(oor.getByText("هذه الصفحة خارج النطاق المتاح")).toBeInTheDocument();
    expect(oor.getByRole("link", { name: "الانتقال إلى الصفحة 2" })).toHaveAttribute("href", "/bookings?page=2");
  });

  it("ignores late refresh reads and wipes private data immediately on cross-tab signed_out", async () => {
    let deliver: ((e: MessageEvent) => void) | undefined;
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        set onmessage(fn: ((e: MessageEvent) => void) | null) {
          deliver = fn ?? undefined;
        }
        close() {}
      }
    );

    let resolveRead!: (v: unknown) => void;
    fetchBookingsPageMock.mockImplementationOnce(
      () => new Promise((resolve) => { resolveRead = resolve; })
    );

    const user = userEvent.setup();
    const { container } = render(
      <MyBookingsClient
        locale="en"
        requestedPage={1}
        initialPage={{ items: [BASE_BOOKING], currentPage: 1, perPage: 15, total: 1, lastPage: 1 }}
        pitchSchedules={{}}
      />
    );
    await user.click(screen.getByRole("button", { name: /Refresh list/i }));
    const signal = fetchBookingsPageMock.mock.calls[0][0]?.signal as AbortSignal | undefined;

    await act(async () => {
      deliver?.(new MessageEvent("message", { data: { type: "signed_out" } }));
    });
    expect(signal?.aborted).toBe(true);
    await waitFor(() => {
      expect(container.textContent).not.toContain("MLB-OVERNIGHT1");
      expect(container.textContent).toContain("Session state changed");
    });

    await act(async () => {
      resolveRead({ ok: true, data: { items: [BASE_BOOKING], currentPage: 1, perPage: 15, total: 1, lastPage: 1 } });
    });
    expect(container.textContent).not.toContain("MLB-OVERNIGHT1");
  });

  it("preserves return page link on BookingStatusClient", () => {
    render(
      <BookingStatusClient
        locale="en"
        initialBooking={BASE_BOOKING}
        backToListHref="/en/bookings?page=2"
        initialNowMs={Date.parse("2027-01-01T18:05:00+00:00")}
        nowMs={() => Date.parse("2027-01-01T18:05:00+00:00")}
      />
    );
    expect(screen.getByRole("link", { name: "Back to my bookings" })).toHaveAttribute(
      "href",
      "/en/bookings?page=2"
    );
  });

  it("P4a-A adopts a fresh server result for the same page after signed_in (never stuck on Session state changed)", async () => {
    let deliver: ((e: MessageEvent) => void) | undefined;
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        set onmessage(fn: ((e: MessageEvent) => void) | null) {
          deliver = fn ?? undefined;
        }
        close() {}
      }
    );
    const view = (items: PlayerBooking[]) => (
      <MyBookingsClient
        key="en-1"
        locale="en"
        requestedPage={1}
        initialPage={{ items, currentPage: 1, perPage: 15, total: items.length, lastPage: 1 }}
        pitchSchedules={{}}
      />
    );
    const screenState = render(view([BASE_BOOKING]));
    expect(screenState.container.textContent).toContain(BASE_BOOKING.bookingCode);

    await act(async () => deliver!(new MessageEvent("message", { data: { type: "signed_in" } })));
    expect(screenState.container.textContent).not.toContain(BASE_BOOKING.bookingCode);
    expect(refreshMock).toHaveBeenCalled();

    // Fresh server snapshot replaces cleared state immediately even with identical key="en-1"
    screenState.rerender(view([]));
    await waitFor(() => expect(screenState.container.textContent).toContain("No bookings yet"));
    expect(screenState.container.textContent).not.toContain("Session state changed");
  });

  it("P4a-B replaces stale rows on a fresh server render without broadcast and aborts superseded client reads", async () => {
    let resolveClient!: (v: unknown) => void;
    fetchBookingsPageMock.mockImplementationOnce(
      () => new Promise((resolve) => { resolveClient = resolve; })
    );
    const view = (
      items: PlayerBooking[],
      pitchSchedules: Record<string, { openingTime: string; closingTime: string }> = {}
    ) => (
      <MyBookingsClient
        key="en-1"
        locale="en"
        requestedPage={1}
        initialPage={{ items, currentPage: 1, perPage: 15, total: items.length, lastPage: 1 }}
        pitchSchedules={pitchSchedules}
      />
    );

    const user = userEvent.setup();
    const screenState = render(view([BASE_BOOKING]));
    expect(screenState.container.textContent).toContain(BASE_BOOKING.bookingCode);

    // Start client refresh, then deliver a fresh server snapshot before it finishes
    await user.click(screen.getByRole("button", { name: /Refresh list/i }));
    const sig = fetchBookingsPageMock.mock.calls[0][0]?.signal as AbortSignal | undefined;

    screenState.rerender(view([]));
    expect(sig?.aborted).toBe(true);
    await waitFor(() => expect(screenState.container.textContent).not.toContain(BASE_BOOKING.bookingCode));
    expect(screenState.container.textContent).toContain("No bookings yet");

    // Late client reply carrying old booking must NOT overwrite the fresh server snapshot
    await act(async () =>
      resolveClient({ ok: true, data: { items: [BASE_BOOKING], currentPage: 1, perPage: 15, total: 1, lastPage: 1 } })
    );
    expect(screenState.container.textContent).not.toContain(BASE_BOOKING.bookingCode);
    expect(screenState.container.textContent).toContain("No bookings yet");
  });
});
