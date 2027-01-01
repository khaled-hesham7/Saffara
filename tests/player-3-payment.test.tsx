import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BookingStatusClient } from "@/features/checkout/components/BookingStatusClient";
import { parseBookingResource, type PlayerBooking } from "@/features/checkout/adapters/booking-adapter";
import type { VerifiedTransferRecipient } from "@/features/checkout/payment-types";

const refreshMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: refreshMock, replace: vi.fn() }),
  usePathname: () => "/bookings/77",
  useSearchParams: () => new URLSearchParams(),
}));

const fetchBookingMock = vi.fn();
vi.mock("@/features/checkout/client/booking-api", () => ({
  fetchPlayerBookingClient: (...args: unknown[]) => fetchBookingMock(...args),
}));

const BASE_MS = Date.parse("2027-01-01T18:00:00+00:00");

const SYNTHETIC_RECIPIENTS: readonly VerifiedTransferRecipient[] = [
  {
    method: "instapay",
    currency: "EGP",
    recipientScope: "platform",
    accountLabel: "SYNTHETIC-PLATFORM-TEST",
    destinationValue: "synthetic-instapay@example.invalid",
  },
  {
    method: "vodafone_cash",
    currency: "EGP",
    recipientScope: "venue",
    accountLabel: "SYNTHETIC-VENUE-TEST",
    destinationValue: "00000000000",
  },
];

const OVERNIGHT_BOOKING: PlayerBooking = {
  id: 77,
  bookingCode: "MLB-P3UI77",
  bookingType: "online",
  status: "pending_payment",
  venue: { id: 1, name: "Synthetic Test Arena", city: "Cairo" },
  pitch: { id: 10, name: "Synthetic Pitch 1" },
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
  lockedUntil: "2027-01-01T18:05:00+00:00",
  payments: [],
  createdAt: "2027-01-01T18:00:00+00:00",
  cancelledAt: null,
};

afterEach(() => {
  refreshMock.mockReset();
  fetchBookingMock.mockReset();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("Player 3 — BookingPaymentSection & BookingStatusClient UI", () => {
  it("keeps submission disabled with honest Arabic/English notice when no verified recipients exist", () => {
    const ar = render(
      <BookingStatusClient
        locale="ar"
        initialBooking={OVERNIGHT_BOOKING}
        pitchSchedule={{ openingTime: "22:00", closingTime: "02:00" }}
        verifiedRecipients={[]}
        initialNowMs={BASE_MS}
        nowMs={() => BASE_MS}
      />
    );
    expect(ar.container.textContent).toContain("بيانات جهة التحويل الموثّقة غير متوفّرة حالياً");
    expect(ar.queryByRole("button", { name: /إرسال مرجع التحويل/ })).toBeNull();
    expect(ar.container.querySelector('input[name="transaction_id"]')).toBeNull();
    ar.unmount();

    const en = render(
      <BookingStatusClient
        locale="en"
        initialBooking={OVERNIGHT_BOOKING}
        pitchSchedule={{ openingTime: "22:00", closingTime: "02:00" }}
        verifiedRecipients={[]}
        initialNowMs={BASE_MS}
        nowMs={() => BASE_MS}
      />
    );
    expect(en.container.textContent).toContain("Verified transfer recipient details are unavailable");
    expect(en.queryByRole("button", { name: /Submit transfer reference/i })).toBeNull();
  });

  it("never assumes empty claims when payments list is omitted (null)", () => {
    render(
      <BookingStatusClient
        locale="en"
        initialBooking={{ ...OVERNIGHT_BOOKING, payments: null }}
        verifiedRecipients={SYNTHETIC_RECIPIENTS}
        initialNowMs={BASE_MS}
        nowMs={() => BASE_MS}
      />
    );
    expect(screen.getByText(/Could not verify prior payment claims/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Submit transfer reference/i })).toBeNull();
  });

  it("validates input, prevents double-submit, keeps reference out of storage/URL, shows Transfer under review, and keeps unpaid balance unchanged", async () => {
    const afterClaim: PlayerBooking = {
      ...OVERNIGHT_BOOKING,
      lockedUntil: "2027-01-01T18:30:00+00:00",
      payments: [
        {
          paymentCode: "WEB-SYNTH-99",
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
    };

    let resolveSubmit!: (v: unknown) => void;
    const submitMock = vi.fn(
      () => new Promise((resolve) => { resolveSubmit = resolve; })
    );
    const user = userEvent.setup();

    const { container } = render(
      <BookingStatusClient
        locale="en"
        initialBooking={OVERNIGHT_BOOKING}
        pitchSchedule={{ openingTime: "22:00", closingTime: "02:00" }}
        verifiedRecipients={SYNTHETIC_RECIPIENTS}
        initialNowMs={BASE_MS}
        nowMs={() => BASE_MS}
        submitPaymentOverride={submitMock as never}
      />
    );

    expect(container.textContent).toContain("synthetic-instapay@example.invalid");
    expect(container.textContent).toContain("Recipient: Platform");
    expect(container.textContent).toContain("MLB-P3UI77");
    expect(container.textContent).toContain("Sun, Jan 3");
    expect(container.textContent).toContain("Mon, Jan 4");

    // Empty submit fails validation locally
    await user.click(screen.getByRole("button", { name: /Submit transfer reference/i }));
    expect(screen.getByRole("alert").textContent).toContain("Enter the transfer reference");
    expect(submitMock).not.toHaveBeenCalled();

    const input = screen.getByLabelText(/Transfer reference/i);
    await user.type(input, "SYNTH-REF-777");
    const submitBtn = screen.getByRole("button", { name: /Submit transfer reference/i });
    await user.click(submitBtn);
    await user.click(submitBtn); // double-tap blocked
    expect(submitMock).toHaveBeenCalledTimes(1);

    // Privacy check: reference NEVER written to storage or URL
    expect(window.location.href).not.toContain("SYNTH-REF-777");
    expect(JSON.stringify({ ...localStorage })).not.toContain("SYNTH-REF-777");
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("SYNTH-REF-777");

    await act(async () => {
      resolveSubmit({
        status: "submitted",
        claim: {
          paymentCode: "WEB-SYNTH-99",
          amount: "100.00",
          currency: "EGP",
          status: "pending",
        },
        booking: afterClaim,
      });
    });

    await waitFor(() => {
      expect(screen.getByText("Transfer under review")).toBeInTheDocument();
    });
    expect(container.textContent).toContain("WEB-SYNTH-99");
    expect(container.textContent).toContain("Pending payment");
    expect(container.textContent).toMatch(/Paid so farEGP\s*0/);
    expect(container.textContent).toMatch(/Unpaid remaining balanceEGP\s*520/);
  });

  it("handles ambiguous response without prompting to transfer again and offers read-only status check", async () => {
    const submitMock = vi.fn().mockResolvedValueOnce({
      status: "ambiguous",
      booking: null,
    });
    const user = userEvent.setup();
    render(
      <BookingStatusClient
        locale="ar"
        initialBooking={OVERNIGHT_BOOKING}
        pitchSchedule={{ openingTime: "22:00", closingTime: "02:00" }}
        verifiedRecipients={SYNTHETIC_RECIPIENTS}
        initialNowMs={BASE_MS}
        nowMs={() => BASE_MS}
        submitPaymentOverride={submitMock}
      />
    );

    await user.type(screen.getByLabelText(/مرجع التحويل/), "SYNTH-LOST-1");
    await user.click(screen.getByRole("button", { name: /إرسال مرجع التحويل/ }));

    await waitFor(() => {
      expect(screen.getByText(/تعذّر التأكّد من استلام مرجع التحويل/)).toBeInTheDocument();
    });
    expect(screen.getByText(/لا تحوّل المبلغ مرة أخرى/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /إرسال مرجع التحويل/ })).toBeNull();
    expect(screen.getByRole("button", { name: /تحقّق من حالة الحجز/ })).toBeInTheDocument();
  });

  it("displays pending claim with expired deadline, failed claim, and distinct refund status block", () => {
    const expiredPending = render(
      <BookingStatusClient
        locale="ar"
        initialBooking={{
          ...OVERNIGHT_BOOKING,
          lockedUntil: "2027-01-01T17:59:00+00:00",
          payments: [
            {
              paymentCode: "WEB-EXP",
              paymentType: "deposit",
              paymentMethod: "instapay",
              amount: "100.00",
              amountMinorUnits: 10000,
              currency: "EGP",
              precision: 2,
              status: "pending",
              paidAt: null,
            },
            {
              paymentCode: "REF-EXP",
              paymentType: "refund",
              paymentMethod: "instapay",
              amount: "100.00",
              amountMinorUnits: 10000,
              currency: "EGP",
              precision: 2,
              status: "pending",
              paidAt: null,
            },
          ],
        }}
        verifiedRecipients={SYNTHETIC_RECIPIENTS}
        initialNowMs={BASE_MS}
        nowMs={() => BASE_MS}
      />
    );
    expect(expiredPending.container.textContent).toContain("التحويل قيد المراجعة (انتهت مهلة الحجز المؤقت)");
    expect(expiredPending.container.textContent).toContain("حالة الاسترداد");
    expect(expiredPending.container.textContent).toContain("منفصلة تماماً عن مدفوعات الحجز الواردة");
    expiredPending.unmount();

    const failed = render(
      <BookingStatusClient
        locale="en"
        initialBooking={{
          ...OVERNIGHT_BOOKING,
          payments: [
            {
              paymentCode: "WEB-FAIL",
              paymentType: "deposit",
              paymentMethod: "vodafone_cash",
              amount: "100.00",
              amountMinorUnits: 10000,
              currency: "EGP",
              precision: 2,
              status: "failed",
              paidAt: null,
            },
          ],
        }}
        verifiedRecipients={SYNTHETIC_RECIPIENTS}
        initialNowMs={BASE_MS}
        nowMs={() => BASE_MS}
      />
    );
    expect(failed.container.textContent).toContain("Transfer claim rejected");
  });

  it("requires explicit acknowledgment on price_mismatch before submitting and clears reference on signed_out", async () => {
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

    const submitMock = vi.fn();
    const user = userEvent.setup();
    const { container } = render(
      <BookingStatusClient
        locale="en"
        initialBooking={OVERNIGHT_BOOKING}
        priceMismatchNotice={true}
        verifiedRecipients={SYNTHETIC_RECIPIENTS}
        initialNowMs={BASE_MS}
        nowMs={() => BASE_MS}
        submitPaymentOverride={submitMock}
      />
    );

    await user.type(screen.getByLabelText(/Transfer reference/i), "SYNTH-ACK-1");
    await user.click(screen.getByRole("button", { name: /Submit transfer reference/i }));
    expect(screen.getByRole("alert").textContent).toContain("confirm you reviewed the updated figures");
    expect(submitMock).not.toHaveBeenCalled();

    // Cross-tab sign-out immediately wipes private booking and reference
    act(() => {
      deliver?.(new MessageEvent("message", { data: { type: "signed_out" } }));
    });
    await waitFor(() => {
      expect(container.textContent).not.toContain("MLB-P3UI77");
      expect(container.textContent).not.toContain("SYNTH-ACK-1");
    });
  });

  it("P3-A renders raw cancelled booking with deposit and pending refund parsed through parseBookingResource", () => {
    const raw = {
      id: 77,
      booking_code: "MLB-CANCEL77",
      booking_type: "online",
      status: "cancelled",
      venue: { id: 1, name: "Synthetic Test Arena", city: "Cairo" },
      pitch: { id: 10, name: "Synthetic Pitch 1" },
      slot: { id: 2, date: "2027-01-03", start_time: "23:00", end_time: "01:00", timezone: "Africa/Cairo" },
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
      paid_amount: 100,
      remaining_amount: 0,
      created_at: "2027-01-01T18:00:00Z",
      cancelled_at: "2027-01-01T18:10:00Z",
      payments: [
        { payment_code: "WEB-DONE", payment_type: "deposit", payment_method: "instapay", amount: "100.000", currency: "EGP", status: "completed", paid_at: "2027-01-01T18:02:00Z" },
        { payment_code: "REF-PEND", payment_type: "refund", payment_method: "instapay", amount: "100.000", currency: "EGP", status: "pending", paid_at: null },
      ],
    };
    const parsed = parseBookingResource(raw, "A48");
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const { container } = render(
      <BookingStatusClient
        locale="ar"
        initialBooking={parsed.data}
        pitchSchedule={{ openingTime: "22:00", closingTime: "02:00" }}
        verifiedRecipients={[]}
        initialNowMs={BASE_MS}
        nowMs={() => BASE_MS}
      />
    );
    expect(container.textContent).toContain("ملغى");
    expect(container.textContent).toContain("لا يوجد مبلغ متبقٍ مستحق");
    expect(container.textContent).toContain("REF-PEND");
    expect(container.textContent).toContain("استرداد قيد المراجعة");
  });

  it("P3-C clears the unknown outcome after an authoritative status check finds the claim", async () => {
    const pending: PlayerBooking = {
      ...OVERNIGHT_BOOKING,
      payments: [
        {
          paymentCode: "WEB-SYNTH",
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
    };
    const user = userEvent.setup();
    const submit = vi.fn().mockResolvedValueOnce({ status: "ambiguous", booking: null });
    fetchBookingMock.mockResolvedValueOnce({ ok: true, data: pending });
    render(
      <BookingStatusClient
        locale="en"
        initialBooking={OVERNIGHT_BOOKING}
        verifiedRecipients={SYNTHETIC_RECIPIENTS}
        initialNowMs={BASE_MS}
        nowMs={() => BASE_MS}
        submitPaymentOverride={submit}
      />
    );
    await user.type(screen.getByLabelText(/Transfer reference/i), "TEST-ONLY");
    await user.click(screen.getByRole("button", { name: /Submit transfer reference/i }));
    await user.click(await screen.findByRole("button", { name: /Check booking status/i }));
    expect(await screen.findByText(/^Transfer under review$/i)).toBeInTheDocument();
    expect(submit).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Could not confirm transfer submission/i)).toBeNull();
  });

  it("P3-D guards against late A48 success, late A48 error, and inverse ordering", async () => {
    const pending: PlayerBooking = {
      ...OVERNIGHT_BOOKING,
      payments: [
        {
          paymentCode: "WEB-SYNTH",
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
    };
    const user = userEvent.setup();
    let release!: (x: unknown) => void;
    fetchBookingMock.mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }));
    const submit = vi.fn().mockResolvedValueOnce({
      status: "submitted",
      booking: pending,
      claim: pending.payments![0],
    });
    const first = render(
      <BookingStatusClient
        locale="en"
        initialBooking={OVERNIGHT_BOOKING}
        verifiedRecipients={SYNTHETIC_RECIPIENTS}
        initialNowMs={BASE_MS}
        nowMs={() => BASE_MS}
        submitPaymentOverride={submit}
      />
    );
    await user.type(screen.getByLabelText(/Transfer reference/i), "TEST-ONLY");
    await user.click(screen.getByRole("button", { name: /Refresh booking status/i }));
    expect(fetchBookingMock).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: /Submit transfer reference/i }));
    expect(await screen.findByText("WEB-SYNTH")).toBeInTheDocument();

    // Late A48 success returning old empty payments MUST NOT erase WEB-SYNTH
    await act(async () => release({ ok: true, data: OVERNIGHT_BOOKING }));
    expect(screen.queryByText("WEB-SYNTH")).toBeInTheDocument();
    first.unmount();

    // Stale A48 error after newer submit MUST NOT show refresh error banner
    let rejectOld!: (e: unknown) => void;
    fetchBookingMock.mockImplementationOnce(() => new Promise((_r, rej) => { rejectOld = rej; }));
    const submit2 = vi.fn().mockResolvedValueOnce({
      status: "submitted",
      booking: pending,
      claim: pending.payments![0],
    });
    const second = render(
      <BookingStatusClient
        locale="en"
        initialBooking={OVERNIGHT_BOOKING}
        verifiedRecipients={SYNTHETIC_RECIPIENTS}
        initialNowMs={BASE_MS}
        nowMs={() => BASE_MS}
        submitPaymentOverride={submit2}
      />
    );
    await user.type(screen.getByLabelText(/Transfer reference/i), "TEST-ONLY");
    await user.click(screen.getByRole("button", { name: /Refresh booking status/i }));
    await user.click(screen.getByRole("button", { name: /Submit transfer reference/i }));
    expect(await screen.findByText("WEB-SYNTH")).toBeInTheDocument();
    await act(async () => rejectOld(new Error("late network fail")));
    expect(screen.queryByText(/Could not refresh the booking status/i)).toBeNull();
    expect(screen.queryByText("WEB-SYNTH")).toBeInTheDocument();
    second.unmount();

    // Inverse ordering: A48 finishes FIRST with pending claim while submit is still pending
    let releaseSubmit!: (v: unknown) => void;
    fetchBookingMock.mockResolvedValueOnce({ ok: true, data: pending });
    const submit3 = vi.fn(() => new Promise((resolve) => { releaseSubmit = resolve; }));
    render(
      <BookingStatusClient
        locale="en"
        initialBooking={OVERNIGHT_BOOKING}
        verifiedRecipients={SYNTHETIC_RECIPIENTS}
        initialNowMs={BASE_MS}
        nowMs={() => BASE_MS}
        submitPaymentOverride={submit3 as never}
      />
    );
    await user.type(screen.getByLabelText(/Transfer reference/i), "TEST-ONLY");
    await user.click(screen.getByRole("button", { name: /Submit transfer reference/i }));
    await user.click(screen.getByRole("button", { name: /Refresh booking status/i }));
    expect(await screen.findByText("WEB-SYNTH")).toBeInTheDocument();
    await act(async () => releaseSubmit({ status: "replayed", booking: pending, claim: pending.payments![0] }));
    expect(screen.queryByText("WEB-SYNTH")).toBeInTheDocument();
  });
});
