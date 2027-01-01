// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  classifyBookingPayments,
  parseBookingResource,
  parseBookingsListEnvelope,
  type PlayerBooking,
} from "@/features/checkout/adapters/booking-adapter";
import {
  fetchSubmitPaymentReference,
  parsePaymentClaimEnvelope,
} from "@/features/checkout/adapters/payment-adapter";
import {
  normalizeTransactionReference,
  type VerifiedTransferRecipient,
} from "@/features/checkout/payment-types";
import {
  defaultSubmitPaymentDeps,
  runSubmitPaymentReference,
  type SubmitPaymentActionDeps,
} from "@/features/checkout/server/submit-payment-core";
import { getVerifiedTransferRecipientsForBooking } from "@/features/checkout/transfer-recipients";
import { err, ok, createApiError } from "@/lib/results";
import { getOperationSpec } from "@/server/operations";

const BASE_BOOKING_RAW = {
  id: 77,
  booking_code: "MLB-P3TEST",
  booking_type: "online",
  status: "pending_payment",
  venue: { id: 1, name: "Test Arena", city: "Cairo" },
  pitch: { id: 10, name: "Test Pitch" },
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
  commission_amount: 52,
  locked_until: "2027-01-01T18:10:00+00:00",
  created_at: "2027-01-01T18:00:00+00:00",
  cancelled_at: null,
};

const SYNTHETIC_RECIPIENT: VerifiedTransferRecipient = {
  method: "instapay",
  currency: "EGP",
  recipientScope: "platform",
  accountLabel: "SYNTHETIC-TEST-ONLY",
  destinationValue: "synthetic-test@example.invalid",
};

function makeParsedBooking(overrides?: Partial<PlayerBooking>): PlayerBooking {
  const res = parseBookingResource({ ...BASE_BOOKING_RAW, payments: [] }, "A48");
  if (!res.ok) throw new Error(res.error.message);
  return { ...res.data, ...overrides };
}

function makeSnapshot(booking: PlayerBooking) {
  return {
    currency: booking.currency,
    totalMinorUnits: booking.totalMinorUnits,
    depositMinorUnits: booking.depositMinorUnits,
    slotIds: booking.slotIds,
    operatingDate: booking.slot.operatingDate ?? booking.slots[0].operatingDate,
    periods: booking.slots.map((s) => ({
      id: s.id,
      operatingDate: s.operatingDate,
      startTime: s.startTime,
      endTime: s.endTime,
      durationMinutes: s.durationMinutes,
      priceMinorUnits: s.priceMinorUnits,
    })),
  };
}

function makeDeps(overrides?: Partial<SubmitPaymentActionDeps>): SubmitPaymentActionDeps {
  const b = makeParsedBooking();
  return {
    verifyOrigin: vi.fn().mockResolvedValue(true),
    readActivePlayerToken: vi.fn().mockResolvedValue({ status: "ok", token: "tok-test" }),
    isApiConfigured: () => true,
    getBooking: vi.fn().mockResolvedValue(ok(b)),
    getVerifiedRecipients: () => [SYNTHETIC_RECIPIENT],
    submitPayment: vi.fn().mockResolvedValue(
      ok({
        paymentCode: "WEB-SYNTH-1",
        amount: "100.00",
        amountMinorUnits: 10000,
        currency: "EGP",
        precision: 2,
        status: "pending" as const,
        booking: b,
        wasCreated: true,
      })
    ),
    revalidatePublicPitch: vi.fn(),
    nowMs: () => Date.parse("2027-01-01T18:01:00+00:00"),
    ...overrides,
  };
}

describe("Player 3 — A49 allowlist, payment summary parsing & recipient gate", () => {
  it("registers A49 as non-retryable POST with strict positive integer booking ID validation", () => {
    const spec = getOperationSpec("A49");
    expect(spec.ok).toBe(true);
    if (!spec.ok) return;
    expect(spec.data.method).toBe("POST");
    expect(spec.data.access).toBe("self");
    expect(spec.data.retryable).toBe(false);
    expect(spec.data.cacheMode).toBe("no-store");
    expect(spec.data.buildPath({ booking: 77 })).toEqual(ok("/api/v1/player/bookings/77/payment"));
    expect(spec.data.buildPath({ booking: "77/../admin" as unknown as number }).ok).toBe(false);
    expect(spec.data.buildPath({ booking: 0 }).ok).toBe(false);
  });

  it("keeps payments=null when omitted, strips sensitive fields, and separates refunds from incoming claims", () => {
    const omitted = parseBookingResource(BASE_BOOKING_RAW, "A48");
    expect(omitted.ok).toBe(true);
    if (!omitted.ok) return;
    expect(omitted.data.payments).toBeNull();
    expect(classifyBookingPayments(omitted.data.payments).loaded).toBe(false);

    const withPayments = parseBookingResource(
      {
        ...BASE_BOOKING_RAW,
        payments: [
          {
            payment_code: "WEB-1",
            payment_type: "deposit",
            payment_method: "instapay",
            amount: "100.000",
            currency: "EGP",
            status: "pending",
            paid_at: null,
            payload: { submitted_reference: "SECRET-REF-999" },
            notes: "internal note",
          },
          {
            payment_code: "REF-1",
            payment_type: "refund",
            payment_method: "instapay",
            amount: "100.000",
            currency: "EGP",
            status: "pending",
            paid_at: null,
          },
        ],
      },
      "A48"
    );
    expect(withPayments.ok).toBe(true);
    if (!withPayments.ok) return;
    expect(JSON.stringify(withPayments.data)).not.toContain("SECRET-REF-999");
    expect(JSON.stringify(withPayments.data)).not.toContain("internal note");
    expect(JSON.stringify(withPayments.data)).not.toContain("commission_amount");

    const classified = classifyBookingPayments(withPayments.data.payments);
    expect(classified.loaded).toBe(true);
    expect(classified.incoming).toHaveLength(1);
    expect(classified.refunds).toHaveLength(1);
    expect(classified.activeNonCashClaim?.paymentCode).toBe("WEB-1");
  });

  it("returns empty verified recipients unconditionally at Laravel 1f2f1b3 (never infers venue phone)", () => {
    const list = getVerifiedTransferRecipientsForBooking({
      id: 77,
      currency: "EGP",
      venue: { id: 1, name: "Test Arena", city: "Cairo" },
    });
    expect(list).toEqual([]);
  });

  it("validates transfer references strictly (1..100 chars, no control characters)", () => {
    expect(normalizeTransactionReference("  REF-123  ")).toEqual({ ok: true, value: "REF-123" });
    expect(normalizeTransactionReference("   ")).toEqual({ ok: false, reason: "required" });
    expect(normalizeTransactionReference("A".repeat(101))).toEqual({ ok: false, reason: "too_long" });
    expect(normalizeTransactionReference("BAD\nREF")).toEqual({ ok: false, reason: "invalid_chars" });
  });

  it("parses 201 created vs 200 replayed claim envelopes and rejects mismatched booking or currency", () => {
    const raw = {
      success: true,
      data: {
        payment_code: "WEB-100",
        amount: "100.000",
        currency: "EGP",
        status: "pending",
        booking: BASE_BOOKING_RAW,
      },
    };
    const created = parsePaymentClaimEnvelope(raw, 77, 201);
    expect(created.ok && created.data.wasCreated).toBe(true);
    expect(created.ok && created.data.booking.payments).toBeNull();

    const replayed = parsePaymentClaimEnvelope(raw, 77, 200);
    expect(replayed.ok && replayed.data.wasCreated).toBe(false);

    expect(parsePaymentClaimEnvelope(raw, 999, 201).ok).toBe(false);
    expect(
      parsePaymentClaimEnvelope(
        { ...raw, data: { ...raw.data, currency: "USD" } },
        77,
        201
      ).ok
    ).toBe(false);
    // Sub-unit non-zero digit on 2-decimal EGP must be rejected
    expect(
      parsePaymentClaimEnvelope(
        { ...raw, data: { ...raw.data, amount: "100.005" } },
        77,
        201
      ).ok
    ).toBe(false);
  });

  it("sends strictly payment_method + transaction_id without logging reference or auto-retrying", async () => {
    const secretRef = "SECRET-TXN-REF-42";
    const logs: string[] = [];
    let fetchCalls = 0;
    let sentBody = "";
    const fetchImpl: typeof fetch = async (_url, init) => {
      fetchCalls += 1;
      sentBody = String(init?.body ?? "");
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            payment_code: "WEB-100",
            amount: "100.000",
            currency: "EGP",
            status: "pending",
            booking: BASE_BOOKING_RAW,
          },
        }),
        { status: 201, headers: { "content-type": "application/json" } }
      );
    };

    const res = await fetchSubmitPaymentReference(
      { bookingId: 77, paymentMethod: "vodafone_cash", transactionId: secretRef },
      "tok-123",
      {
        fetchImpl,
        logger: (entry) => logs.push(JSON.stringify(entry)),
        config: {
          apiOrigin: "http://127.0.0.1:8012",
          timeoutMs: 2000,
          maxSafeReadRetries: 1,
        },
      }
    );

    expect(res.ok).toBe(true);
    expect(fetchCalls).toBe(1);
    expect(JSON.parse(sentBody)).toEqual({
      payment_method: "vodafone_cash",
      transaction_id: secretRef,
    });
    expect(logs.join(" ")).not.toContain(secretRef);
    expect(logs.join(" ")).not.toContain("tok-123");
  });
});

describe("Player 3 — runSubmitPaymentReference server guardrails", () => {
  it("blocks A49 when verified recipient is missing (default Laravel 1f2f1b3)", async () => {
    const b = makeParsedBooking();
    const deps = makeDeps({ getVerifiedRecipients: () => [] });
    const res = await runSubmitPaymentReference(
      {
        locale: "ar",
        bookingId: 77,
        paymentMethod: "instapay",
        transactionId: "SYNTH-001",
        reviewedSnapshot: makeSnapshot(b),
      },
      deps
    );
    expect(res.status).toBe("recipient_unavailable");
    expect(deps.submitPayment).not.toHaveBeenCalled();
  });

  it("blocks A49 when origin invalid, payments unloaded, hold expired, claim exists, terms changed, or mismatch unacknowledged", async () => {
    const b = makeParsedBooking();
    const baseInput = {
      locale: "en" as const,
      bookingId: 77,
      paymentMethod: "instapay" as const,
      transactionId: "SYNTH-001",
      reviewedSnapshot: makeSnapshot(b),
    };

    const badOrigin = makeDeps({ verifyOrigin: vi.fn().mockResolvedValue(false) });
    expect((await runSubmitPaymentReference(baseInput, badOrigin)).status).toBe("error");
    expect(badOrigin.submitPayment).not.toHaveBeenCalled();

    const unloaded = makeDeps({ getBooking: vi.fn().mockResolvedValue(ok(makeParsedBooking({ payments: null }))) });
    expect((await runSubmitPaymentReference(baseInput, unloaded)).status).toBe("payments_unloaded");
    expect(unloaded.submitPayment).not.toHaveBeenCalled();

    const expired = makeDeps({ nowMs: () => Date.parse("2027-01-01T18:20:00+00:00") });
    expect((await runSubmitPaymentReference(baseInput, expired)).status).toBe("hold_expired");
    expect(expired.submitPayment).not.toHaveBeenCalled();

    const existing = makeParsedBooking({
      payments: [
        {
          paymentCode: "WEB-EXIST",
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
    const dupDeps = makeDeps({ getBooking: vi.fn().mockResolvedValue(ok(existing)) });
    expect((await runSubmitPaymentReference(baseInput, dupDeps)).status).toBe("already_submitted");
    expect(dupDeps.submitPayment).not.toHaveBeenCalled();

    const drifted = makeDeps();
    expect(
      (
        await runSubmitPaymentReference(
          { ...baseInput, reviewedSnapshot: { ...makeSnapshot(b), depositMinorUnits: 9000 } },
          drifted
        )
      ).status
    ).toBe("review_changed");
    expect(drifted.submitPayment).not.toHaveBeenCalled();

    const unacked = makeDeps();
    const unackedRes = await runSubmitPaymentReference(
      { ...baseInput, hadPriceMismatchHint: true, priceMismatchAcknowledged: false },
      unacked
    );
    expect(unackedRes).toEqual({
      status: "error",
      code: "mismatch_ack_required",
      statusCode: 409,
    });
    expect(unacked.submitPayment).not.toHaveBeenCalled();
  });

  it("re-reads A48 after 201 submit, revalidates public pitch tag, and reconciles timeouts read-only without retry", async () => {
    const initial = makeParsedBooking();
    const afterClaim = makeParsedBooking({
      lockedUntil: "2027-01-01T18:31:00+00:00",
      payments: [
        {
          paymentCode: "WEB-SYNTH-1",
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

    const getBooking = vi
      .fn()
      .mockResolvedValueOnce(ok(initial))
      .mockResolvedValueOnce(ok(afterClaim));
    const deps = makeDeps({ getBooking });
    const res = await runSubmitPaymentReference(
      {
        locale: "en",
        bookingId: 77,
        paymentMethod: "instapay",
        transactionId: "SYNTH-001",
        reviewedSnapshot: makeSnapshot(initial),
      },
      deps
    );
    expect(res.status).toBe("submitted");
    expect(getBooking).toHaveBeenCalledTimes(2);
    expect(deps.submitPayment).toHaveBeenCalledTimes(1);
    expect(deps.revalidatePublicPitch).toHaveBeenCalledWith(10);
    if (res.status === "submitted") {
      expect(res.booking.lockedUntil).toBe("2027-01-01T18:31:00+00:00");
      expect(res.booking.payments).toHaveLength(1);
    }

    // Timeout reconciles via GET A48 (zero POST retry!)
    const timeoutSubmit = vi.fn().mockResolvedValue(
      err(createApiError({ code: "timeout", message: "timeout", operationId: "A49" }))
    );
    const timeoutGet = vi
      .fn()
      .mockResolvedValueOnce(ok(initial))
      .mockResolvedValueOnce(ok(initial));
    const timeoutRes = await runSubmitPaymentReference(
      {
        locale: "en",
        bookingId: 77,
        paymentMethod: "instapay",
        transactionId: "SYNTH-002",
        reviewedSnapshot: makeSnapshot(initial),
      },
      makeDeps({ getBooking: timeoutGet, submitPayment: timeoutSubmit })
    );
    expect(timeoutRes.status).toBe("ambiguous");
    expect(timeoutSubmit).toHaveBeenCalledTimes(1);
    expect(timeoutGet).toHaveBeenCalledTimes(2);
  });
});

describe("Independent P3 review regressions — contract & recovery", () => {
  const claim = {
    payment_code: "WEB-SYNTH",
    payment_type: "deposit",
    payment_method: "instapay",
    amount: "100.000",
    currency: "EGP",
    status: "completed",
    paid_at: "2027-01-01T18:02:00Z",
  };
  const cancelled = {
    ...BASE_BOOKING_RAW,
    status: "cancelled",
    cancelled_at: "2027-01-01T18:10:00Z",
    remaining_amount: 0,
    locked_until: undefined,
    payments: [],
  };
  const refunded = {
    ...cancelled,
    paid_amount: 100,
    payments: [
      claim,
      {
        ...claim,
        payment_code: "REF-SYNTH",
        payment_type: "refund",
        status: "pending",
        paid_at: null,
      },
    ],
  };

  it("P3-A1 reads expired or rejected holds with a released balance", () => {
    const r = parseBookingResource(
      { ...cancelled, payments: [{ ...claim, status: "failed", paid_at: null }] },
      "A48"
    );
    expect(r.ok && r.data.remainingMinorUnits).toBe(0);
  });

  it("P3-A2 reads cancelled deposit bookings with pending refunds", () => {
    const r = parseBookingResource(refunded, "A48");
    expect(r.ok && classifyBookingPayments(r.data.payments).refunds.length).toBe(1);
  });

  it("P3-A3 keeps cancelled and pending records on the same A47 page", () => {
    const r = parseBookingsListEnvelope({
      success: true,
      data: [cancelled, { ...BASE_BOOKING_RAW, id: 78, booking_code: "MLB-OTHER", payments: [] }],
      meta: { current_page: 1, last_page: 1, per_page: 15, total: 2 },
    });
    expect(r.ok && r.data.items.map((b) => b.id)).toEqual([77, 78]);
  });

  it("P3-A control still rejects a pending hold with a broken balance and cancelled with non-zero remaining", () => {
    expect(parseBookingResource({ ...BASE_BOOKING_RAW, remaining_amount: 0 }, "A48").ok).toBe(false);
    expect(parseBookingResource({ ...cancelled, remaining_amount: 520 }, "A48").ok).toBe(false);
  });

  it("P3-B1 rejects numeric fractional subunits in both A49 and A48 while allowing 3-decimal KWD", () => {
    const amount = 100.005;
    const a49 = parsePaymentClaimEnvelope(
      { success: true, data: { payment_code: "WEB-SYNTH", amount, currency: "EGP", status: "pending", booking: BASE_BOOKING_RAW } },
      77,
      201
    );
    const a48 = parseBookingResource(
      { ...BASE_BOOKING_RAW, payments: [{ ...claim, amount, status: "pending", paid_at: null }] },
      "A48"
    );
    expect([a49.ok, a48.ok]).toEqual([false, false]);

    const kwdBooking = {
      ...BASE_BOOKING_RAW,
      currency: "KWD",
      unit_price: "10.000",
      total_price: "20.000",
      deposit_amount: "12.345",
      paid_amount: "0.000",
      remaining_amount: "20.000",
      slots: [
        { ...BASE_BOOKING_RAW.slots[0], price: "10.000" },
        { ...BASE_BOOKING_RAW.slots[1], price: "10.000" },
      ],
      payments: [{ ...claim, currency: "KWD", amount: "12.345", status: "pending", paid_at: null }],
    };
    const kwdA48 = parseBookingResource(kwdBooking, "A48");
    const kwdA49 = parsePaymentClaimEnvelope(
      { success: true, data: { payment_code: "WEB-KWD", amount: "12.345", currency: "KWD", status: "pending", booking: kwdBooking } },
      77,
      201
    );
    expect([kwdA48.ok, kwdA49.ok]).toEqual([true, true]);
  });

  it("P3-B2 refuses mismatched A49 claims and reconciles invalid_response via read-only A48 without retrying POST", async () => {
    const data = { payment_code: "WEB-SYNTH", amount: "70.000", currency: "EGP", status: "pending", booking: BASE_BOOKING_RAW };
    expect(parsePaymentClaimEnvelope({ success: true, data }, 77, 201).ok).toBe(false);

    const initial = makeParsedBooking();
    const matched = makeParsedBooking({
      payments: [
        {
          paymentCode: "WEB-REC",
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
    const badSubmit = vi.fn().mockResolvedValue(
      err(createApiError({ code: "invalid_response", message: "bad amount", operationId: "A49" }))
    );
    const getOk = vi.fn().mockResolvedValueOnce(ok(initial)).mockResolvedValueOnce(ok(matched));
    const recRes = await runSubmitPaymentReference(
      { locale: "en", bookingId: 77, paymentMethod: "instapay", transactionId: "SYNTH-REC", reviewedSnapshot: makeSnapshot(initial) },
      makeDeps({ getBooking: getOk, submitPayment: badSubmit })
    );
    expect(recRes.status).toBe("replayed");
    expect(badSubmit).toHaveBeenCalledTimes(1);

    // Mismatched recovered claim stays ambiguous (no false success claim)
    const mismatched = makeParsedBooking({
      payments: [{ ...matched.payments![0], amount: "70.00", amountMinorUnits: 7000 }],
    });
    const getMismatch = vi.fn().mockResolvedValueOnce(ok(initial)).mockResolvedValueOnce(ok(mismatched));
    const misRes = await runSubmitPaymentReference(
      { locale: "en", bookingId: 77, paymentMethod: "instapay", transactionId: "SYNTH-REC2", reviewedSnapshot: makeSnapshot(initial) },
      makeDeps({ getBooking: getMismatch, submitPayment: badSubmit })
    );
    expect(misRes.status).toBe("ambiguous");
  });

  it("P3 control uses the real production recipient provider and never writes", async () => {
    const b = makeParsedBooking();
    const deps = makeDeps({ getVerifiedRecipients: defaultSubmitPaymentDeps.getVerifiedRecipients });
    const result = await runSubmitPaymentReference(
      { locale: "en", bookingId: 77, paymentMethod: "instapay", transactionId: "TEST-ONLY", reviewedSnapshot: makeSnapshot(b) },
      deps
    );
    expect(result.status).toBe("recipient_unavailable");
    expect(deps.submitPayment).not.toHaveBeenCalled();
  });
});
