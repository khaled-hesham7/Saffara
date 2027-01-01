// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  compareBookingToReviewedQuote,
  fetchCreateCheckout,
  fetchPlayerBookingDetail,
  findUniqueMatchingHold,
  parseBookingEnvelope,
} from "@/features/checkout/adapters/booking-adapter";
import { getOperationSpec } from "@/server/operations";

const TEST_CONFIG = {
  apiOrigin: "https://api.suffara.test",
  timeoutMs: 2_000,
  maxSafeReadRetries: 0,
  allowInsecureLocalHttp: false,
} as const;

const SAMPLE_BOOKING_DATA = {
  id: 42,
  booking_code: "MLB-TEST1234",
  booking_type: "online",
  status: "pending_payment",
  venue: { id: 1, name: "Nasr City Arena", city: "Cairo" },
  pitch: { id: 1, name: "Stars 5-a-side" },
  slot: {
    id: 2,
    date: "2027-01-03",
    start_time: "23:00",
    end_time: "01:00",
    timezone: "Africa/Cairo",
  },
  currency: "EGP",
  unit_price: 260,
  total_price: 520,
  deposit_amount: 100,
  paid_amount: 0,
  remaining_amount: 520,
  commission_amount: 40,
  locked_until: "2027-01-01T18:05:00+00:00",
  created_at: "2027-01-01T18:00:00+00:00",
  cancelled_at: null,
  slot_ids: [2, 1],
  period_count: 2,
  duration_minutes: 120,
  slots: [
    { id: 2, date: "2027-01-03", start_time: "23:00", end_time: "00:00", duration_minutes: 60, price: "260.00" },
    { id: 1, date: "2027-01-03", start_time: "00:00", end_time: "01:00", duration_minutes: 60, price: "260.00" },
  ],
};

describe("Player 2 — A46/A47/A48 booking contract & adapters", () => {
  it("registers A46, A47, A48 as non-retryable, uncached self-auth operations", () => {
    const a46 = getOperationSpec<"A46">("A46");
    const a47 = getOperationSpec<"A47">("A47");
    const a48 = getOperationSpec<"A48">("A48");
    expect(a46.ok && a46.data.method === "POST" && !a46.data.retryable && a46.data.access === "self").toBe(true);
    expect(a47.ok && a47.data.method === "GET" && !a47.data.retryable && a47.data.access === "self").toBe(true);
    expect(a48.ok && a48.data.method === "GET" && !a48.data.retryable && a48.data.access === "self").toBe(true);
    if (a46.ok) {
      expect(a46.data.buildPath({ slot: 2 })).toEqual({ ok: true, data: "/api/v1/player/slots/2/checkout" });
      expect(a46.data.buildPath({ slot: 0 }).ok).toBe(false);
    }
    if (a48.ok) {
      expect(a48.data.buildPath({ booking: 42 })).toEqual({ ok: true, data: "/api/v1/player/bookings/42" });
      expect(a48.data.buildPath({ booking: -1 }).ok).toBe(false);
    }
  });

  it("parses numeric BookingHistoryResource preserving paid=0, remaining=520 (no double subtraction) and strips commission", () => {
    const parsed = parseBookingEnvelope({ success: true, data: SAMPLE_BOOKING_DATA }, "A46");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.data.bookingCode).toBe("MLB-TEST1234");
    expect(parsed.data.totalPrice).toBe("520.00");
    expect(parsed.data.depositAmount).toBe("100.00");
    expect(parsed.data.paidAmount).toBe("0.00");
    expect(parsed.data.remainingAmount).toBe("520.00");
    expect(parsed.data.paidMinorUnits).toBe(0);
    expect(parsed.data.remainingMinorUnits).toBe(52000);
    expect(parsed.data.slotIds).toEqual([2, 1]);
    expect(parsed.data.periodCount).toBe(2);
    expect(parsed.data.durationMinutes).toBe(120);
    expect(parsed.data.lockedUntil).toBe("2027-01-01T18:05:00+00:00");
    expect("commission_amount" in parsed.data).toBe(false);

    // 3-decimal KWD numbers
    const kwd = parseBookingEnvelope(
      {
        success: true,
        data: {
          ...SAMPLE_BOOKING_DATA,
          currency: "KWD",
          total_price: 22.35,
          deposit_amount: 6.705,
          paid_amount: 0,
          remaining_amount: 22.35,
          slots: [
            { id: 2, date: "2027-01-03", start_time: "23:00", end_time: "00:00", duration_minutes: 60, price: 12.345 },
            { id: 1, date: "2027-01-03", start_time: "00:00", end_time: "01:00", duration_minutes: 60, price: 10.005 },
          ],
        },
      },
      "A48"
    );
    expect(kwd.ok).toBe(true);
    if (kwd.ok) {
      expect(kwd.data.precision).toBe(3);
      expect(kwd.data.totalPrice).toBe("22.350");
      expect(kwd.data.depositAmount).toBe("6.705");
      expect(kwd.data.remainingAmount).toBe("22.350");
    }
  });

  it("rejects inconsistent balances, mismatched period sums, invalid status, and non-matching detail ID", async () => {
    expect(
      parseBookingEnvelope(
        { success: true, data: { ...SAMPLE_BOOKING_DATA, remaining_amount: 420 } },
        "A46"
      ).ok
    ).toBe(false);
    expect(
      parseBookingEnvelope(
        { success: true, data: { ...SAMPLE_BOOKING_DATA, duration_minutes: 60 } },
        "A46"
      ).ok
    ).toBe(false);
    expect(
      parseBookingEnvelope(
        { success: true, data: { ...SAMPLE_BOOKING_DATA, status: "mystery_state" } },
        "A46"
      ).ok
    ).toBe(false);

    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ success: true, data: SAMPLE_BOOKING_DATA }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    const wrongId = await fetchPlayerBookingDetail(999, "tok_abc", {
      config: TEST_CONFIG,
      fetchImpl,
    });
    expect(wrongId.ok).toBe(false);
  });

  it("sends strictly {slot_ids:[2,1]} with zero forbidden fields and zero retries on 429/503", async () => {
    let sentBody = "";
    const fetchImpl = vi.fn(async (input: string, init: RequestInit) => {
      expect(new URL(input).pathname).toBe("/api/v1/player/slots/2/checkout");
      expect(init.method).toBe("POST");
      sentBody = String(init.body ?? "");
      return new Response(JSON.stringify({ success: true, data: SAMPLE_BOOKING_DATA }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      });
    });

    const res = await fetchCreateCheckout([2, 1], "tok_abc", {
      config: TEST_CONFIG,
      fetchImpl,
    });
    expect(res.ok).toBe(true);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const parsedBody = JSON.parse(sentBody);
    expect(parsedBody).toEqual({ slot_ids: [2, 1] });
    expect("deposit_amount" in parsedBody).toBe(false);
    expect("is_recurring" in parsedBody).toBe(false);

    // Zero automatic retries on 429 / 503
    for (const status of [429, 503]) {
      const failFetch = vi.fn(async () =>
        new Response(JSON.stringify({ success: false }), {
          status,
          headers: { "Content-Type": "application/json" },
        })
      );
      const failRes = await fetchCreateCheckout([2, 1], "tok_abc", {
        config: TEST_CONFIG,
        fetchImpl: failFetch,
      });
      expect(failRes.ok).toBe(false);
      expect(failFetch).toHaveBeenCalledTimes(1);
    }
  });

  it("detects post-write mismatches and reconciles unique vs ambiguous holds safely", () => {
    const parsed = parseBookingEnvelope({ success: true, data: SAMPLE_BOOKING_DATA }, "A46");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const mismatches = compareBookingToReviewedQuote(
      parsed.data,
      {
        slotIds: [2, 1],
        periodCount: 2,
        durationMinutes: 120,
        currency: "EGP",
        totalMinorUnits: 50000, // differs from 52000
        depositMinorUnits: 10000,
        slots: [
          { id: 2, operatingDate: "2027-01-03", startTime: "23:00", endTime: "00:00", durationMinutes: 60, price: "250.00", priceMinorUnits: 25000 },
          { id: 1, operatingDate: "2027-01-03", startTime: "00:00", endTime: "01:00", durationMinutes: 60, price: "250.00", priceMinorUnits: 25000 },
        ],
      },
      1
    );
    expect(mismatches).toContain("total_price");
    expect(mismatches).toContain("slot_prices");

    const attemptMs = Date.parse("2027-01-01T18:00:00+00:00");
    expect(
      findUniqueMatchingHold([parsed.data], { pitchId: 1, orderedSlotIds: [2, 1], attemptStartedAtMs: attemptMs })
    ).toEqual({ status: "unique", booking: parsed.data });

    expect(
      findUniqueMatchingHold(
        [parsed.data, { ...parsed.data, id: 43, bookingCode: "MLB-DUP" }],
        { pitchId: 1, orderedSlotIds: [2, 1], attemptStartedAtMs: attemptMs }
      )
    ).toEqual({ status: "ambiguous" });

    expect(
      findUniqueMatchingHold(
        [{ ...parsed.data, createdAt: "2026-12-01T18:00:00+00:00" }],
        { pitchId: 1, orderedSlotIds: [2, 1], attemptStartedAtMs: attemptMs }
      )
    ).toEqual({ status: "not_found" });
  });
});
