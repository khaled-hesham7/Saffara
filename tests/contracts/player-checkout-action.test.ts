// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCheckoutAction } from "@/actions/checkout/create-checkout-action";

const { write, read, listBookings } = vi.hoisted(() => ({
  write: vi.fn(),
  read: vi.fn(),
  listBookings: vi.fn(),
}));

vi.mock("@/server/csrf", () => ({ verifyServerActionOrigin: async () => true }));
vi.mock("@/data/identity/get-current-user", () => ({
  getCurrentUser: async () => ({
    status: "authenticated",
    identity: { role: "player", status: "active" },
  }),
}));
vi.mock("@/server/session", () => ({
  readServerSession: async () => ({ m: "live", k: "account", t: "synthetic" }),
}));
vi.mock("@/server/env", () => ({ resolveServerApiConfig: () => ({ ok: true, data: {} }) }));
vi.mock("@/data/checkout/list-player-bookings", () => ({
  listPlayerBookings: (...args: unknown[]) => listBookings(...args),
}));
vi.mock("@/revalidate/discovery", () => ({ revalidatePitchAfterCheckout: vi.fn() }));
vi.mock("@/features/checkout/adapters/quote-adapter", async (orig) => ({
  ...(await orig<object>()),
  fetchSlotQuote: read,
}));
vi.mock("@/features/checkout/adapters/booking-adapter", async (orig) => ({
  ...(await orig<object>()),
  fetchCreateCheckout: write,
}));

afterEach(() => {
  write.mockReset();
  read.mockReset();
  listBookings.mockReset();
});

describe("Player 2 — createCheckoutAction safety regressions", () => {
  const operatingDate = "2027-01-03";
  const reviewedSlots = [
    { id: 3, startTime: "22:00", endTime: "23:00" },
    { id: 2, startTime: "23:00", endTime: "00:00" },
  ].map((s) => ({
    ...s,
    operatingDate,
    durationMinutes: 60,
    priceMinorUnits: 26000,
    price: "260.00",
  }));
  const reviewedQuote = {
    currency: "EGP",
    precision: 2,
    totalMinorUnits: 52000,
    depositMinorUnits: 10000,
    remainingMinorUnits: 42000,
    cancellationDeadlineHours: 6,
    slotPricesMinorUnits: [26000, 26000],
    slots: reviewedSlots,
  };

  it("P2-A stops before A46 if same IDs move one hour with identical prices", async () => {
    read.mockResolvedValueOnce({
      ok: true,
      data: {
        ...reviewedQuote,
        slotId: 3,
        slotIds: [3, 2],
        periodCount: 2,
        durationMinutes: 120,
        hasGroupedBreakdown: true,
        totalPrice: "520.00",
        depositAmount: "100.00",
        remainingAmount: "420.00",
        isFullPaymentDue: false,
        slots: [
          { ...reviewedSlots[0], startTime: "21:00", endTime: "22:00" },
          { ...reviewedSlots[1], startTime: "22:00", endTime: "23:00" },
        ],
      },
    });
    write.mockResolvedValueOnce({
      ok: false,
      error: { code: "validation_error", status: 422 },
    });

    const res = await createCheckoutAction({
      locale: "en",
      pitchId: 1,
      operatingDate,
      orderedSlotIds: [3, 2],
      reviewedQuote,
    });
    expect(res.status).toBe("review_changed");
    expect(read).toHaveBeenCalledOnce();
    expect(write).not.toHaveBeenCalled();
  });

  it("P2-F reconciles across multiple A47 pages on dropped A46 response without retrying POST", async () => {
    read.mockResolvedValueOnce({
      ok: true,
      data: {
        ...reviewedQuote,
        slotId: 3,
        slotIds: [3, 2],
        periodCount: 2,
        durationMinutes: 120,
        hasGroupedBreakdown: true,
        totalPrice: "520.00",
        depositAmount: "100.00",
        remainingAmount: "420.00",
        isFullPaymentDue: false,
        slots: reviewedSlots,
      },
    });
    write.mockResolvedValueOnce({
      ok: false,
      error: { code: "timeout", status: 504 },
    });

    const createdNow = new Date().toISOString();
    listBookings
      .mockResolvedValueOnce({
        ok: true,
        data: { items: [], currentPage: 1, perPage: 50, total: 51, lastPage: 2 },
      })
      .mockResolvedValueOnce({
        ok: true,
        data: {
          items: [
            {
              id: 77,
              bookingCode: "MLB-RECOV77",
              bookingType: "online",
              status: "pending_payment",
              venue: { id: 1, name: "Arena", city: "Cairo" },
              pitch: { id: 1, name: "Pitch" },
              slot: { id: 3, operatingDate, startTime: "22:00", endTime: "00:00", timezone: "Africa/Cairo" },
              slotIds: [3, 2],
              periodCount: 2,
              durationMinutes: 120,
              slots: reviewedSlots,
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
              lockedUntil: new Date(Date.now() + 300_000).toISOString(),
              createdAt: createdNow,
              cancelledAt: null,
            },
          ],
          currentPage: 2,
          perPage: 50,
          total: 51,
          lastPage: 2,
        },
      });

    const res = await createCheckoutAction({
      locale: "en",
      pitchId: 1,
      operatingDate,
      orderedSlotIds: [3, 2],
      reviewedQuote,
    });
    expect(write).toHaveBeenCalledTimes(1);
    expect(listBookings).toHaveBeenCalledTimes(2);
    expect(res.status).toBe("recovered");
    if (res.status === "recovered") {
      expect(res.booking.id).toBe(77);
      expect(res.redirectPath).toBe("/en/bookings/77");
    }
  });
});
