// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  parseBookingResource,
  type PlayerBooking,
} from "@/features/checkout/adapters/booking-adapter";
import {
  fetchCancelPlayerBooking,
  parseCancelBookingEnvelope,
} from "@/features/checkout/adapters/cancel-adapter";
import {
  buildCancelBookingSnapshot,
  doesCancelSnapshotMatchBooking,
  normalizeCancelReason,
} from "@/features/checkout/cancel-types";
import {
  runCancelBooking,
  type CancelBookingActionDeps,
} from "@/features/checkout/server/cancel-booking-core";
import { createApiError, err, ok } from "@/lib/results";
import { getOperationSpec } from "@/server/operations";

const BASE_BOOKING_RAW = {
  id: 88,
  booking_code: "MLB-CANCEL88",
  booking_type: "online",
  status: "pending_payment",
  venue: { id: 1, name: "Test Arena", city: "Cairo" },
  pitch: { id: 12, name: "Test Pitch" },
  slot: {
    id: 2,
    date: "2027-01-03",
    start_time: "23:00",
    end_time: "01:00",
    timezone: "Africa/Cairo",
  },
  slot_ids: [2, 1],
  period_count: 2,
  duration_minutes: 120,
  slots: [
    { id: 2, date: "2027-01-03", start_time: "23:00", end_time: "00:00", duration_minutes: 60, price: 260 },
    { id: 1, date: "2027-01-03", start_time: "00:00", end_time: "01:00", duration_minutes: 60, price: 260 },
  ],
  currency: "EGP",
  unit_price: 260,
  total_price: 520,
  deposit_amount: 100,
  paid_amount: 0,
  remaining_amount: 520,
  locked_until: "2027-01-02T12:00:00+00:00",
  created_at: "2027-01-02T11:55:00+00:00",
  cancelled_at: null,
  payments: [],
};

function makeBooking(overrides?: Partial<PlayerBooking>): PlayerBooking {
  const res = parseBookingResource(BASE_BOOKING_RAW, "A48");
  if (!res.ok) throw new Error(res.error.message);
  return { ...res.data, ...overrides };
}

function makeCancelled(overrides?: Partial<PlayerBooking>): PlayerBooking {
  const res = parseBookingResource(
    {
      ...BASE_BOOKING_RAW,
      status: "cancelled",
      remaining_amount: 0,
      locked_until: undefined,
      cancelled_at: "2027-01-02T11:58:00Z",
    },
    "A48"
  );
  if (!res.ok) throw new Error(res.error.message);
  return { ...res.data, ...overrides };
}

function makeDeps(overrides?: Partial<CancelBookingActionDeps>): CancelBookingActionDeps {
  const b = makeBooking();
  return {
    verifyOrigin: vi.fn().mockResolvedValue(true),
    readActivePlayerToken: vi.fn().mockResolvedValue({ status: "ok", token: "tok-test" }),
    isApiConfigured: () => true,
    getBooking: vi.fn().mockResolvedValue(ok(b)),
    cancelBooking: vi.fn().mockResolvedValue(ok(makeCancelled())),
    revalidatePublicPitch: vi.fn(),
    ...overrides,
  };
}

describe("Player 4b — A50 allowlist, reason validation & payload safety", () => {
  it("registers A50 as non-retryable POST with strict positive integer booking ID validation", () => {
    const spec = getOperationSpec("A50");
    expect(spec.ok).toBe(true);
    if (!spec.ok) return;
    expect(spec.data.method).toBe("POST");
    expect(spec.data.access).toBe("self");
    expect(spec.data.retryable).toBe(false);
    expect(spec.data.cacheMode).toBe("no-store");
    expect(spec.data.buildPath({ booking: 88 })).toEqual(ok("/api/v1/player/bookings/88/cancel"));
    expect(spec.data.buildPath({ booking: "88/../other" as unknown as number }).ok).toBe(false);
    expect(spec.data.buildPath({ booking: 0 }).ok).toBe(false);
  });

  it("normalizes blank reasons to null, trims valid text, and rejects overlong or control chars", () => {
    expect(normalizeCancelReason("")).toEqual({ ok: true, value: null });
    expect(normalizeCancelReason("   ")).toEqual({ ok: true, value: null });
    expect(normalizeCancelReason("  Changed plans  ")).toEqual({ ok: true, value: "Changed plans" });
    expect(normalizeCancelReason("a".repeat(255)).ok).toBe(true);
    expect(normalizeCancelReason("a".repeat(256))).toEqual({ ok: false, reason: "too_long" });
    expect(normalizeCancelReason("bad\u0007reason")).toEqual({ ok: false, reason: "invalid_chars" });
  });

  it("sends strictly {} for blank reason or { reason } only, rejects non-cancelled reply, and never logs reason", async () => {
    const sentBodies: string[] = [];
    const logs: string[] = [];
    const cancelledRaw = {
      ...BASE_BOOKING_RAW,
      status: "cancelled",
      remaining_amount: 0,
      locked_until: undefined,
      cancelled_at: "2027-01-02T11:58:00Z",
    };

    const fetchImpl: typeof fetch = async (_url, init) => {
      sentBodies.push(String(init?.body ?? ""));
      return new Response(JSON.stringify({ success: true, data: cancelledRaw }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    const opts = {
      fetchImpl,
      logger: (entry: unknown) => logs.push(JSON.stringify(entry)),
      config: { apiOrigin: "http://127.0.0.1:8012", timeoutMs: 2000, maxSafeReadRetries: 1 },
    };

    const blankRes = await fetchCancelPlayerBooking({ bookingId: 88, reason: "   " }, "tok-1", opts);
    expect(blankRes.ok).toBe(true);
    expect(JSON.parse(sentBodies[0])).toEqual({});

    const secretReason = "PRIVATE-REASON-TEXT-99";
    const withReason = await fetchCancelPlayerBooking({ bookingId: 88, reason: secretReason }, "tok-1", opts);
    expect(withReason.ok).toBe(true);
    expect(JSON.parse(sentBodies[1])).toEqual({ reason: secretReason });
    expect(logs.join(" ")).not.toContain(secretReason);

    // Reject wrong booking ID or non-cancelled status
    expect(parseCancelBookingEnvelope({ success: true, data: cancelledRaw }, 999).ok).toBe(false);
    expect(parseCancelBookingEnvelope({ success: true, data: BASE_BOOKING_RAW }, 88).ok).toBe(false);
  });
});

describe("Player 4b — runCancelBooking server guardrails", () => {
  it("blocks A50 on invalid origin, auth failure, missing confirmation, cash payment, ineligible status, or stale snapshot", async () => {
    const b = makeBooking();
    const baseInput = {
      locale: "en" as const,
      bookingId: 88,
      confirmed: true as const,
      reviewedSnapshot: buildCancelBookingSnapshot(b),
    };

    const badOrigin = makeDeps({ verifyOrigin: vi.fn().mockResolvedValue(false) });
    expect((await runCancelBooking(baseInput, badOrigin)).status).toBe("error");
    expect(badOrigin.cancelBooking).not.toHaveBeenCalled();

    const unauth = makeDeps({ readActivePlayerToken: vi.fn().mockResolvedValue({ status: "unauthorized" }) });
    expect((await runCancelBooking(baseInput, unauth)).status).toBe("error");
    expect(unauth.cancelBooking).not.toHaveBeenCalled();

    const notConfirmed = makeDeps();
    expect(
      (await runCancelBooking({ ...baseInput, confirmed: false as unknown as true }, notConfirmed)).status
    ).toBe("error");
    expect(notConfirmed.cancelBooking).not.toHaveBeenCalled();

    const cashBooking = makeBooking({
      status: "confirmed",
      paidMinorUnits: 5000,
      paidAmount: "50.00",
      remainingMinorUnits: 47000,
      remainingAmount: "470.00",
      payments: [
        {
          paymentCode: "CASH-1",
          paymentType: "deposit",
          paymentMethod: "cash",
          amount: "50.00",
          amountMinorUnits: 5000,
          currency: "EGP",
          precision: 2,
          status: "completed",
          paidAt: "2027-01-02T11:50:00Z",
        },
      ],
    });
    const cashDeps = makeDeps({ getBooking: vi.fn().mockResolvedValue(ok(cashBooking)) });
    expect((await runCancelBooking(baseInput, cashDeps)).status).toBe("cash_restricted");
    expect(cashDeps.cancelBooking).not.toHaveBeenCalled();

    const completed = makeBooking({ status: "completed", paidMinorUnits: 52000, remainingMinorUnits: 0 });
    const compDeps = makeDeps({ getBooking: vi.fn().mockResolvedValue(ok(completed)) });
    expect((await runCancelBooking(baseInput, compDeps)).status).toBe("not_eligible");
    expect(compDeps.cancelBooking).not.toHaveBeenCalled();

    const stale = makeDeps();
    expect(
      (
        await runCancelBooking(
          { ...baseInput, reviewedSnapshot: { ...buildCancelBookingSnapshot(b), totalMinorUnits: 99900 } },
          stale
        )
      ).status
    ).toBe("review_changed");
    expect(stale.cancelBooking).not.toHaveBeenCalled();
  });

  it("revalidates public pitch tag on cancel, reconciles timeout via A48 without retrying POST, and distinguishes cash 409", async () => {
    const b = makeBooking();
    const deps = makeDeps();
    const okRes = await runCancelBooking(
      { locale: "ar", bookingId: 88, confirmed: true, reviewedSnapshot: buildCancelBookingSnapshot(b) },
      deps
    );
    expect(okRes.status).toBe("cancelled");
    expect(deps.cancelBooking).toHaveBeenCalledTimes(1);
    expect(deps.revalidatePublicPitch).toHaveBeenCalledWith(12);

    // Timeout reconciles read-only via A48 (confirms cancelled) with zero POST retry
    const cancelTimeout = vi.fn().mockResolvedValue(
      err(createApiError({ code: "timeout", message: "timeout", operationId: "A50" }))
    );
    const getSeq = vi.fn().mockResolvedValueOnce(ok(b)).mockResolvedValueOnce(ok(makeCancelled()));
    const recDeps = makeDeps({ getBooking: getSeq, cancelBooking: cancelTimeout });
    const recRes = await runCancelBooking(
      { locale: "en", bookingId: 88, confirmed: true, reviewedSnapshot: buildCancelBookingSnapshot(b) },
      recDeps
    );
    expect(recRes.status).toBe("cancelled");
    expect(cancelTimeout).toHaveBeenCalledTimes(1);
    expect(getSeq).toHaveBeenCalledTimes(2);
    expect(recDeps.revalidatePublicPitch).toHaveBeenCalledWith(12);

    // Timeout where A48 still pending -> ambiguous
    const getStillPending = vi.fn().mockResolvedValueOnce(ok(b)).mockResolvedValueOnce(ok(b));
    const ambRes = await runCancelBooking(
      { locale: "en", bookingId: 88, confirmed: true, reviewedSnapshot: buildCancelBookingSnapshot(b) },
      makeDeps({ getBooking: getStillPending, cancelBooking: cancelTimeout })
    );
    expect(ambRes.status).toBe("ambiguous");

    // 409 with verified completed cash on re-read -> cash_restricted
    const cashAfter409 = makeBooking({
      payments: [
        {
          paymentCode: "CASH-2",
          paymentType: "deposit",
          paymentMethod: "cash",
          amount: "50.00",
          amountMinorUnits: 5000,
          currency: "EGP",
          precision: 2,
          status: "completed",
          paidAt: "2027-01-02T11:50:00Z",
        },
      ],
    });
    const conflictCancel = vi.fn().mockResolvedValue(
      err(createApiError({ code: "upstream_error", status: 409, message: "cash", operationId: "A50" }))
    );
    const c409Deps = makeDeps({
      getBooking: vi.fn().mockResolvedValueOnce(ok(b)).mockResolvedValueOnce(ok(cashAfter409)),
      cancelBooking: conflictCancel,
    });
    expect(
      (
        await runCancelBooking(
          { locale: "en", bookingId: 88, confirmed: true, reviewedSnapshot: buildCancelBookingSnapshot(b) },
          c409Deps
        )
      ).status
    ).toBe("cash_restricted");
  });

  it("P4b-A asks for a new decision when a transfer appeared after review, distinguishes null vs empty payments, and accepts unchanged reviewed transfer", async () => {
    const before = makeBooking({ payments: [] });
    const withClaim = makeBooking({
      payments: [
        {
          paymentCode: "WEB-NEW",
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
    });

    // 1. New pending transfer with unchanged totals -> review_changed, 0 writes
    const claimDeps = makeDeps({ getBooking: vi.fn().mockResolvedValue(ok(withClaim)) });
    const claimResult = await runCancelBooking(
      {
        locale: "en",
        bookingId: before.id,
        confirmed: true,
        reviewedSnapshot: buildCancelBookingSnapshot(before),
      },
      claimDeps
    );
    expect({ result: claimResult.status, writes: vi.mocked(claimDeps.cancelBooking).mock.calls.length }).toEqual({
      result: "review_changed",
      writes: 0,
    });

    // 2. Unloaded payments (null) vs empty array ([]) -> review_changed, 0 writes
    const unloaded = makeBooking({ payments: null });
    const unloadedDeps = makeDeps({ getBooking: vi.fn().mockResolvedValue(ok(before)) });
    const nullVsEmpty = await runCancelBooking(
      {
        locale: "en",
        bookingId: unloaded.id,
        confirmed: true,
        reviewedSnapshot: buildCancelBookingSnapshot(unloaded),
      },
      unloadedDeps
    );
    expect({ result: nullVsEmpty.status, writes: vi.mocked(unloadedDeps.cancelBooking).mock.calls.length }).toEqual({
      result: "review_changed",
      writes: 0,
    });

    // 3. Already-reviewed unchanged pending transfer succeeds cleanly
    const sameClaimDeps = makeDeps({
      getBooking: vi.fn().mockResolvedValue(ok(withClaim)),
      cancelBooking: vi.fn().mockResolvedValue(ok(makeCancelled({ payments: withClaim.payments }))),
    });
    const sameRes = await runCancelBooking(
      {
        locale: "en",
        bookingId: withClaim.id,
        confirmed: true,
        reviewedSnapshot: buildCancelBookingSnapshot(withClaim),
      },
      sameClaimDeps
    );
    expect({ result: sameRes.status, writes: vi.mocked(sameClaimDeps.cancelBooking).mock.calls.length }).toEqual({
      result: "cancelled",
      writes: 1,
    });

    // 4. Snapshot without payment state fields is rejected
    const legacySnapshot = { ...buildCancelBookingSnapshot(before) } as Record<string, unknown>;
    delete legacySnapshot.paymentsLoaded;
    delete legacySnapshot.payments;
    expect(doesCancelSnapshotMatchBooking(legacySnapshot, before)).toBe(false);
  });
});
