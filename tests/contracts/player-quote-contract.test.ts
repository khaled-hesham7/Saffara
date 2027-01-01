// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  fetchSlotQuote,
  parseSlotQuoteResponse,
  validateQuoteSlotSelection,
} from "@/features/checkout/adapters/quote-adapter";
import { getOperationSpec } from "@/server/operations";

const TEST_CONFIG = {
  apiOrigin: "https://api.suffara.test",
  timeoutMs: 2_000,
  maxSafeReadRetries: 0,
  allowInsecureLocalHttp: false,
} as const;

describe("Player 1 — A45 quote contract adapter & allowlist (1f2f1b3 + legacy 2eaaed5)", () => {
  it("registers A45 as a non-retryable, uncached, self-authenticated GET route", () => {
    const specRes = getOperationSpec<"A45">("A45");
    expect(specRes.ok).toBe(true);
    if (!specRes.ok) return;
    expect(specRes.data.method).toBe("GET");
    expect(specRes.data.access).toBe("self");
    expect(specRes.data.retryable).toBe(false);
    expect(specRes.data.cacheMode).toBe("no-store");
    expect(specRes.data.buildPath({ slot: 340 })).toEqual({
      ok: true,
      data: "/api/v1/player/slots/340/quote",
    });
    expect(specRes.data.buildPath({ slot: 0 }).ok).toBe(false);
    expect(specRes.data.buildPath({ slot: -5 }).ok).toBe(false);
    expect(specRes.data.buildPath({ slot: "1/admin" as unknown as number }).ok).toBe(false);
  });

  it("parses legacy single-period 2eaaed5 partial/full/KWD responses while stripping commission", () => {
    const partial = parseSlotQuoteResponse(
      {
        success: true,
        data: {
          slot_id: 340,
          currency: "EGP",
          total_price: "260.00",
          deposit_amount: "50.00",
          remaining_amount: "210.00",
          cancellation_deadline_hours: 6,
          commission_amount: "25.00", // MUST be stripped!
        },
      },
      340
    );
    expect(partial.ok).toBe(true);
    if (partial.ok) {
      expect(partial.data).toEqual({
        slotId: 340,
        slotIds: [340],
        periodCount: 1,
        durationMinutes: null,
        slots: null,
        hasGroupedBreakdown: false,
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
      });
      expect("commission_amount" in partial.data).toBe(false);
    }

    const full = parseSlotQuoteResponse(
      {
        success: true,
        data: {
          slot_id: 341,
          currency: "EGP",
          total_price: "260.00",
          deposit_amount: "260.00",
          remaining_amount: "0.00",
          cancellation_deadline_hours: 0,
        },
      },
      341
    );
    expect(full.ok).toBe(true);
    if (full.ok) {
      expect(full.data.isFullPaymentDue).toBe(true);
      expect(full.data.remainingMinorUnits).toBe(0);
      expect(full.data.cancellationDeadlineHours).toBe(0);
    }

    const kwd = parseSlotQuoteResponse(
      {
        success: true,
        data: {
          slot_id: 500,
          currency: "KWD",
          total_price: "12.500",
          deposit_amount: "2.250",
          remaining_amount: "10.250",
          cancellation_deadline_hours: 12,
        },
      },
      500
    );
    expect(kwd.ok).toBe(true);
    if (kwd.ok) {
      expect(kwd.data.precision).toBe(3);
      expect(kwd.data.totalMinorUnits).toBe(12500);
      expect(kwd.data.depositMinorUnits).toBe(2250);
      expect(kwd.data.remainingMinorUnits).toBe(10250);
    }
  });

  it("sends ONE grouped GET preserving operating order across midnight (non-sorted IDs [2, 1]) and validates every item", async () => {
    const fetchImpl = vi.fn(async (input: string) => {
      const url = new URL(input);
      expect(url.pathname).toBe("/api/v1/player/slots/2/quote");
      expect(url.searchParams.getAll("slot_ids[]")).toEqual(["2", "1"]);
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            slot_id: 2,
            slot_ids: [2, 1],
            period_count: 2,
            duration_minutes: 120,
            currency: "EGP",
            total_price: "520.00",
            deposit_amount: "100.00",
            remaining_amount: "420.00",
            commission_amount: "40.00",
            cancellation_deadline_hours: 6,
            slots: [
              {
                id: 2,
                date: "2027-01-03",
                start_time: "23:00",
                end_time: "00:00",
                duration_minutes: 60,
                price: "260.00",
              },
              {
                id: 1,
                date: "2027-01-03",
                start_time: "00:00",
                end_time: "01:00",
                duration_minutes: 60,
                price: "260.00",
              },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });

    const res = await fetchSlotQuote(2, "tok_test_123", {
      config: TEST_CONFIG,
      fetchImpl,
      expectedSlotIds: [2, 1],
      expectedSlots: [
        { id: 2, operatingDate: "2027-01-03", startTime: "23:00", endTime: "00:00", durationMinutes: 60 },
        { id: 1, operatingDate: "2027-01-03", startTime: "00:00", endTime: "01:00", durationMinutes: 60 },
      ],
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.slotId).toBe(2);
    expect(res.data.slotIds).toEqual([2, 1]);
    expect(res.data.periodCount).toBe(2);
    expect(res.data.durationMinutes).toBe(120);
    expect(res.data.hasGroupedBreakdown).toBe(true);
    expect(res.data.totalPrice).toBe("520.00");
    expect(res.data.depositAmount).toBe("100.00");
    expect(res.data.remainingAmount).toBe("420.00");
    expect("commission_amount" in res.data).toBe(false);
  });

  it("validates 3-decimal KWD grouped arithmetic accurately", () => {
    const res = parseSlotQuoteResponse(
      {
        success: true,
        data: {
          slot_id: 9,
          slot_ids: [9, 10],
          period_count: 2,
          duration_minutes: 120,
          currency: "KWD",
          total_price: "22.350",
          deposit_amount: "6.705",
          remaining_amount: "15.645",
          cancellation_deadline_hours: 4,
          slots: [
            { id: 9, date: "2027-01-03", start_time: "20:00", end_time: "21:00", duration_minutes: 60, price: "12.345" },
            { id: 10, date: "2027-01-03", start_time: "21:00", end_time: "22:00", duration_minutes: 60, price: "10.005" },
          ],
        },
      },
      9,
      { expectedSlotIds: [9, 10] }
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.totalPrice).toBe("22.350");
      expect(res.data.slots?.[0].price).toBe("12.345");
      expect(res.data.slots?.[1].price).toBe("10.005");
    }
  });

  it("rejects legacy single-period HTTP 200, missing/partial/duplicate/reordered items, and bad sums for grouped requests", () => {
    // Older 2eaaed5 backend silently ignoring slot_ids[]
    const legacyForMulti = parseSlotQuoteResponse(
      {
        success: true,
        data: {
          slot_id: 2,
          currency: "EGP",
          total_price: "260.00",
          deposit_amount: "50.00",
          remaining_amount: "210.00",
          cancellation_deadline_hours: 6,
        },
      },
      2,
      { expectedSlotIds: [2, 1] }
    );
    expect(legacyForMulti.ok).toBe(false);
    if (!legacyForMulti.ok) {
      expect(legacyForMulti.error.message.toLowerCase()).toContain("legacy single-period");
    }

    const groupedBase = {
      slot_id: 2,
      slot_ids: [2, 1],
      period_count: 2,
      duration_minutes: 120,
      currency: "EGP",
      total_price: "520.00",
      deposit_amount: "100.00",
      remaining_amount: "420.00",
      cancellation_deadline_hours: 6,
      slots: [
        { id: 2, date: "2027-01-03", start_time: "23:00", end_time: "00:00", duration_minutes: 60, price: "260.00" },
        { id: 1, date: "2027-01-03", start_time: "00:00", end_time: "01:00", duration_minutes: 60, price: "260.00" },
      ],
    };

    const badGroupedCases = [
      { ...groupedBase, slot_ids: [1, 2] }, // reordered
      { ...groupedBase, slot_ids: [2] }, // partial
      { ...groupedBase, slot_ids: [2, 2] }, // duplicate
      { ...groupedBase, period_count: 1 }, // count mismatch
      { ...groupedBase, duration_minutes: 60 }, // duration sum mismatch
      { ...groupedBase, slots: [groupedBase.slots[0]] }, // missing 2nd slot
      { ...groupedBase, slots: [groupedBase.slots[1], groupedBase.slots[0]] }, // reordered items
      { ...groupedBase, slots: [groupedBase.slots[0], { ...groupedBase.slots[1], price: "250.00" }] }, // price sum mismatch
      { ...groupedBase, slots: [groupedBase.slots[0], { ...groupedBase.slots[1], date: "2027-01-04" }] }, // different operating date
    ];

    for (const data of badGroupedCases) {
      const res = parseSlotQuoteResponse({ success: true, data }, 2, {
        expectedSlotIds: [2, 1],
      });
      expect(res.ok).toBe(false);
    }

    // Input validation blocks duplicate / missing anchor / non-anchor-first / >1440 before any fetch
    expect(validateQuoteSlotSelection(2, [2, 2]).ok).toBe(false);
    expect(validateQuoteSlotSelection(2, [1, 3]).ok).toBe(false);
    expect(validateQuoteSlotSelection(2, [1, 2]).ok).toBe(false);
    expect(validateQuoteSlotSelection(2, []).ok).toBe(false);
    expect(
      validateQuoteSlotSelection(1, Array.from({ length: 1441 }, (_, i) => i + 1)).ok
    ).toBe(false);
  });

  it("rejects mismatched slot ID, inconsistent sums, zero/negative total/due, excess precision, and bad deadline hours", () => {
    const base = {
      slot_id: 10,
      currency: "EGP",
      total_price: "200.00",
      deposit_amount: "50.00",
      remaining_amount: "150.00",
      cancellation_deadline_hours: 6,
    };

    const cases = [
      { ...base, slot_id: 999 },
      { ...base, total_price: "0.00", deposit_amount: "0.00", remaining_amount: "0.00" },
      { ...base, deposit_amount: "0.00", remaining_amount: "200.00" },
      { ...base, deposit_amount: "250.00", remaining_amount: "0.00" },
      { ...base, remaining_amount: "140.00" },
      { ...base, total_price: "200.123" },
      { ...base, total_price: "2e2" },
      { ...base, cancellation_deadline_hours: -1 },
      { ...base, cancellation_deadline_hours: 1.5 },
      { ...base, cancellation_deadline_hours: undefined },
    ];

    for (const data of cases) {
      const res = parseSlotQuoteResponse({ success: true, data }, 10);
      expect(res.ok).toBe(false);
    }
  });

  it("never retries A45 on 429/503 and normalizes 401, 403, 404, and 422 responses cleanly", async () => {
    const noToken = await fetchSlotQuote(340, "", { config: TEST_CONFIG });
    expect(noToken.ok).toBe(false);
    if (!noToken.ok) expect(noToken.error.code).toBe("unauthorized");

    for (const [status, expectedCode] of [
      [401, "unauthorized"],
      [403, "forbidden"],
      [404, "not_found"],
      [422, "validation_error"],
      [429, "rate_limited"],
      [503, "upstream_error"],
    ] as const) {
      const fetchImpl = vi.fn(async () =>
        new Response(JSON.stringify({ success: false, message: "Upstream detail" }), {
          status,
          headers: { "Content-Type": "application/json" },
        })
      );
      const res = await fetchSlotQuote(340, "tok_test_123", {
        config: TEST_CONFIG,
        fetchImpl,
      });
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe(expectedCode);
    }
  });
});
