import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BookingStatusClient } from "@/features/checkout/components/BookingStatusClient";
import type { PlayerBooking } from "@/features/checkout/adapters/booking-adapter";

const refreshMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: refreshMock, replace: vi.fn() }),
  usePathname: () => "/bookings/88",
  useSearchParams: () => new URLSearchParams(),
}));

const fetchBookingMock = vi.fn();
vi.mock("@/features/checkout/client/booking-api", () => ({
  fetchPlayerBookingClient: (...args: unknown[]) => fetchBookingMock(...args),
}));

// Before 2027-01-03 23:00 Africa/Cairo (+02:00)
const NOW_BEFORE_MS = Date.parse("2027-01-02T12:00:00Z");
const NOW_AFTER_START_MS = Date.parse("2027-01-04T00:00:00Z");

const PITCH_HOURS = { openingTime: "22:00", closingTime: "02:00" };

const FUTURE_OVERNIGHT_BOOKING: PlayerBooking = {
  id: 88,
  bookingCode: "MLB-P4B88",
  bookingType: "online",
  status: "pending_payment",
  venue: { id: 1, name: "Synthetic Arena", city: "Cairo" },
  pitch: { id: 12, name: "Synthetic Pitch" },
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
  lockedUntil: "2027-01-02T12:30:00Z",
  payments: [],
  createdAt: "2027-01-02T11:55:00Z",
  cancelledAt: null,
};

const CANCELLED_WITH_REFUND: PlayerBooking = {
  ...FUTURE_OVERNIGHT_BOOKING,
  status: "cancelled",
  paidAmount: "100.00",
  paidMinorUnits: 10000,
  remainingAmount: "0.00",
  remainingMinorUnits: 0,
  lockedUntil: null,
  cancelledAt: "2027-01-02T12:01:00Z",
  payments: [
    {
      paymentCode: "WEB-P4B",
      paymentType: "deposit",
      paymentMethod: "instapay",
      amount: "100.00",
      amountMinorUnits: 10000,
      currency: "EGP",
      precision: 2,
      status: "completed",
      paidAt: "2027-01-02T11:57:00Z",
    },
    {
      paymentCode: "REF-P4B",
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
};

afterEach(() => {
  refreshMock.mockReset();
  fetchBookingMock.mockReset();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("Player 4b — BookingCancelSection & BookingStatusClient UI", () => {
  it("hides cancel button for cancelled, completed, no_show, and already-started bookings", () => {
    for (const status of ["cancelled", "completed", "no_show"] as const) {
      const view = render(
        <BookingStatusClient
          locale="en"
          initialBooking={{ ...FUTURE_OVERNIGHT_BOOKING, status, lockedUntil: null }}
          pitchSchedule={PITCH_HOURS}
          initialNowMs={NOW_BEFORE_MS}
          nowMs={() => NOW_BEFORE_MS}
        />
      );
      expect(view.queryByRole("button", { name: /Cancel booking/i })).toBeNull();
      view.unmount();
    }

    const started = render(
      <BookingStatusClient
        locale="en"
        initialBooking={FUTURE_OVERNIGHT_BOOKING}
        pitchSchedule={PITCH_HOURS}
        initialNowMs={NOW_AFTER_START_MS}
        nowMs={() => NOW_AFTER_START_MS}
      />
    );
    expect(started.queryByRole("button", { name: /Cancel booking/i })).toBeNull();
  });

  it("directs player to contact venue on completed cash payments and defers when timing is unknown", () => {
    const cashView = render(
      <BookingStatusClient
        locale="ar"
        initialBooking={{
          ...FUTURE_OVERNIGHT_BOOKING,
          status: "confirmed",
          lockedUntil: null,
          payments: [
            {
              paymentCode: "CASH-1",
              paymentType: "deposit",
              paymentMethod: "cash",
              amount: "100.00",
              amountMinorUnits: 10000,
              currency: "EGP",
              precision: 2,
              status: "completed",
              paidAt: "2027-01-02T11:57:00Z",
            },
          ],
        }}
        pitchSchedule={PITCH_HOURS}
        initialNowMs={NOW_BEFORE_MS}
        nowMs={() => NOW_BEFORE_MS}
      />
    );
    expect(cashView.getByText(/لا يمكن إلغاء هذا الحجز أونلاين/)).toBeInTheDocument();
    expect(cashView.queryByRole("button", { name: /إلغاء الحجز/ })).toBeNull();
    cashView.unmount();

    const unknownTime = render(
      <BookingStatusClient
        locale="en"
        initialBooking={{
          ...FUTURE_OVERNIGHT_BOOKING,
          slot: { ...FUTURE_OVERNIGHT_BOOKING.slot, timezone: null },
        }}
        pitchSchedule={PITCH_HOURS}
        initialNowMs={NOW_BEFORE_MS}
        nowMs={() => NOW_BEFORE_MS}
      />
    );
    expect(unknownTime.getByText(/Could not verify booking start time/i)).toBeInTheDocument();
    expect(unknownTime.queryByRole("button", { name: /Cancel booking/i })).toBeNull();
  });

  it("opens accessible dialog focused on Keep booking, warns on pending transfer, dismisses on Escape without calling action, and restores focus", async () => {
    const cancelMock = vi.fn();
    const user = userEvent.setup();
    render(
      <BookingStatusClient
        locale="ar"
        initialBooking={{
          ...FUTURE_OVERNIGHT_BOOKING,
          payments: [
            {
              paymentCode: "WEB-PEND",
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
        }}
        pitchSchedule={PITCH_HOURS}
        initialNowMs={NOW_BEFORE_MS}
        nowMs={() => NOW_BEFORE_MS}
        cancelBookingOverride={cancelMock}
      />
    );

    const trigger = screen.getByRole("button", { name: "إلغاء الحجز" });
    await user.click(trigger);

    const dialog = screen.getByRole("alertdialog");
    expect(dialog.textContent).toContain("الإلغاء يشمل كل فترات الحجز. استرداد أي مبلغ مدفوع بيخضع لسياسة الملعب، وممكن ما تستردش المبلغ لو ألغيت متأخر.");
    expect(dialog.textContent).toContain("توجد مطالبة تحويل قيد المراجعة");
    expect(dialog.textContent).toContain("MLB-P4B88");
    expect(screen.getByRole("button", { name: "احتفظ بالحجز" })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(cancelMock).not.toHaveBeenCalled();
    expect(trigger).toHaveFocus();
  });

  it("prevents double-submit, keeps reason out of storage/URL, shows cancelled + separate refund, and blocks late A48 from reverting cancellation", async () => {
    let resolveCancel!: (v: unknown) => void;
    let resolveOldRead!: (v: unknown) => void;
    const cancelMock = vi.fn(() => new Promise((resolve) => { resolveCancel = resolve; }));
    fetchBookingMock.mockImplementationOnce(() => new Promise((resolve) => { resolveOldRead = resolve; }));

    const user = userEvent.setup();
    const { container } = render(
      <BookingStatusClient
        locale="en"
        initialBooking={FUTURE_OVERNIGHT_BOOKING}
        pitchSchedule={PITCH_HOURS}
        initialNowMs={NOW_BEFORE_MS}
        nowMs={() => NOW_BEFORE_MS}
        cancelBookingOverride={cancelMock as never}
      />
    );

    // Start an older A48 refresh first
    await user.click(screen.getByRole("button", { name: /Refresh booking status/i }));
    await user.click(screen.getByRole("button", { name: "Cancel booking" }));
    await user.type(screen.getByLabelText(/Cancellation reason/i), "PRIVATE-TEST-REASON");

    const confirmBtn = screen.getByRole("button", { name: "Confirm cancellation" });
    await user.click(confirmBtn);
    await user.click(confirmBtn); // duplicate blocked!
    expect(cancelMock).toHaveBeenCalledTimes(1);

    // Privacy: reason never written to URL or browser storage
    expect(window.location.href).not.toContain("PRIVATE-TEST-REASON");
    expect(JSON.stringify({ ...localStorage })).not.toContain("PRIVATE-TEST-REASON");
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("PRIVATE-TEST-REASON");

    await act(async () => {
      resolveCancel({ status: "cancelled", booking: CANCELLED_WITH_REFUND });
    });

    await waitFor(() => {
      expect(screen.getByText("Booking cancelled")).toBeInTheDocument();
    });
    expect(container.textContent).toContain("REF-P4B");
    expect(container.textContent).toContain("Refund pending review");
    expect(container.textContent).toContain("no unpaid balance is due");

    // Late A48 read carrying old pending_payment MUST NOT overwrite cancelled booking
    await act(async () => {
      resolveOldRead({ ok: true, data: FUTURE_OVERNIGHT_BOOKING });
    });
    expect(container.textContent).toContain("Cancelled");
    expect(container.textContent).toContain("REF-P4B");
  });

  it("handles ambiguous cancel safely and clears warning once A48 confirms cancelled; wipes dialog on signed_out", async () => {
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

    const ambCancel = vi.fn().mockResolvedValueOnce({ status: "ambiguous", booking: null });
    fetchBookingMock.mockResolvedValueOnce({ ok: true, data: CANCELLED_WITH_REFUND });
    const user = userEvent.setup();
    const { unmount } = render(
      <BookingStatusClient
        locale="en"
        initialBooking={FUTURE_OVERNIGHT_BOOKING}
        pitchSchedule={PITCH_HOURS}
        initialNowMs={NOW_BEFORE_MS}
        nowMs={() => NOW_BEFORE_MS}
        cancelBookingOverride={ambCancel}
      />
    );

    await user.click(screen.getByRole("button", { name: "Cancel booking" }));
    await user.click(screen.getByRole("button", { name: "Confirm cancellation" }));

    expect(await screen.findByText(/Could not confirm cancellation outcome/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel booking" })).toBeNull();

    await user.click(screen.getByRole("button", { name: /Check booking status/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Could not confirm cancellation outcome/i)).toBeNull();
    });
    expect(screen.getByText("REF-P4B")).toBeInTheDocument();
    unmount();

    // Cross-tab signed_out closes open dialog and wipes private booking
    const second = render(
      <BookingStatusClient
        locale="en"
        initialBooking={FUTURE_OVERNIGHT_BOOKING}
        pitchSchedule={PITCH_HOURS}
        initialNowMs={NOW_BEFORE_MS}
        nowMs={() => NOW_BEFORE_MS}
        cancelBookingOverride={vi.fn()}
      />
    );
    await user.click(screen.getByRole("button", { name: "Cancel booking" }));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    act(() => {
      deliver?.(new MessageEvent("message", { data: { type: "signed_out" } }));
    });
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(second.container.textContent).not.toContain("MLB-P4B88");
    });
  });
});
