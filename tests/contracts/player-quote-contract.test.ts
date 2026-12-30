// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  fetchSlotQuote,
  parseSlotQuoteResponse,
} from "@/features/checkout/adapters/quote-adapter";
import { getOperationSpec } from "@/server/operations";

const TEST_CONFIG = {
  apiOrigin: "https://api.suffara.test",
  timeoutMs: 2_000,
  maxSafeReadRetries: 0,
  allowInsecureLocalHttp: false,
} as const;

describe("Player 1 — A45 quote contract adapter & allowlist", () => {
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

  it("parses exact partial payment, full payment (0 remaining / 0 hours), and 3-decimal KWD while stripping commission", () => {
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
      { ...base, slot_id: 999 }, // mismatched slot ID
      { ...base, total_price: "0.00", deposit_amount: "0.00", remaining_amount: "0.00" },
      { ...base, deposit_amount: "0.00", remaining_amount: "200.00" },
      { ...base, deposit_amount: "250.00", remaining_amount: "0.00" },
      { ...base, remaining_amount: "140.00" }, // inconsistent sum
      { ...base, total_price: "200.123" }, // unsupported precision for EGP
      { ...base, total_price: "2e2" }, // scientific notation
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
