import { Profiler } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BookingStatusClient } from "@/features/checkout/components/BookingStatusClient";
import type { PlayerBooking } from "@/features/checkout/adapters/booking-adapter";

const refreshMock = vi.fn();
const stableRouter = { push: vi.fn(), refresh: refreshMock, replace: vi.fn() };
vi.mock("next/navigation", () => ({
  useRouter: () => stableRouter,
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

describe("P4b independent review", () => {
  const confirmed: PlayerBooking = {
    ...FUTURE_OVERNIGHT_BOOKING,
    status: "confirmed",
    lockedUntil: null,
    paidAmount: "100.00",
    paidMinorUnits: 10000,
    remainingAmount: "420.00",
    remainingMinorUnits: 42000,
    payments: CANCELLED_WITH_REFUND.payments!.slice(0, 1),
  };

  it("P4b-B cannot confirm after the first period starts in an open tab or at the exact starting instant", async () => {
    vi.useFakeTimers();
    try {
      const start = Date.parse("2027-01-03T21:00:00Z");
      const cancel = vi.fn().mockResolvedValue({ status: "not_eligible", booking: confirmed });
      vi.setSystemTime(start - 2000);
      const { unmount } = render(
        <BookingStatusClient
          locale="en"
          initialBooking={confirmed}
          pitchSchedule={PITCH_HOURS}
          initialNowMs={start - 2000}
          nowMs={() => Date.now()}
          cancelBookingOverride={cancel}
        />
      );
      await act(async () => {
        screen.getByRole("button", { name: "Cancel booking" }).click();
      });
      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
      // Advance to the exact starting instant (2000ms) -> dialog must retire immediately
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
      });
      expect(screen.queryByRole("alertdialog")).toBeNull();
      // Advance another 2000ms and dispatch visibilitychange -> still 0 writes
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2000);
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await act(async () => {
        screen.queryByRole("button", { name: "Confirm cancellation" })?.click();
      });
      expect(cancel).toHaveBeenCalledTimes(0);
      expect(screen.getByText(/This booking has already started/i)).toBeInTheDocument();
      unmount();

      // Exact start instant on initial render must hide Cancel button
      vi.setSystemTime(start);
      render(
        <BookingStatusClient
          locale="en"
          initialBooking={confirmed}
          pitchSchedule={PITCH_HOURS}
          initialNowMs={start}
          nowMs={() => Date.now()}
          cancelBookingOverride={cancel}
        />
      );
      expect(screen.queryByRole("button", { name: "Cancel booking" })).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("P4b-C retires the original confirmation if A48 changes the paid amount while open, and keeps dialog open on unchanged refresh", async () => {
    let finishChanged!: (v: unknown) => void;
    fetchBookingMock.mockReturnValueOnce(new Promise((resolve) => { finishChanged = resolve; }));
    const user = userEvent.setup();
    const cancel = vi.fn().mockResolvedValue({ status: "cancelled", booking: CANCELLED_WITH_REFUND });
    const first = render(
      <BookingStatusClient
        locale="en"
        initialBooking={FUTURE_OVERNIGHT_BOOKING}
        pitchSchedule={PITCH_HOURS}
        initialNowMs={NOW_BEFORE_MS}
        nowMs={() => NOW_BEFORE_MS}
        cancelBookingOverride={cancel}
      />
    );
    await user.click(screen.getByRole("button", { name: "Refresh booking status" }));
    const open = screen.queryByRole("button", { name: "Cancel booking" });
    if (!open || open.matches(":disabled,[aria-disabled=true]")) {
      await act(async () => { finishChanged({ ok: true, data: confirmed }); });
      expect(cancel).not.toHaveBeenCalled();
      return;
    }
    await user.click(open);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await act(async () => { finishChanged({ ok: true, data: confirmed }); });
    const oldConfirm = screen.queryByRole("button", { name: "Confirm cancellation" });
    if (oldConfirm) await user.click(oldConfirm);
    expect(cancel.mock.calls.map(([input]) => input.reviewedSnapshot.paidMinorUnits)).toEqual([]);
    await waitFor(() => {
      expect(screen.getByText(/Booking status or details changed/i)).toBeInTheDocument();
    });
    first.unmount();

    // Unchanged A48 refresh keeps dialog open cleanly
    let finishSame!: (v: unknown) => void;
    fetchBookingMock.mockReturnValueOnce(new Promise((resolve) => { finishSame = resolve; }));
    render(
      <BookingStatusClient
        locale="en"
        initialBooking={FUTURE_OVERNIGHT_BOOKING}
        pitchSchedule={PITCH_HOURS}
        initialNowMs={NOW_BEFORE_MS}
        nowMs={() => NOW_BEFORE_MS}
        cancelBookingOverride={cancel}
      />
    );
    await user.click(screen.getByRole("button", { name: "Refresh booking status" }));
    await user.click(screen.getByRole("button", { name: "Cancel booking" }));
    await act(async () => { finishSame({ ok: true, data: { ...FUTURE_OVERNIGHT_BOOKING } }); });
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("P4b-D uses a fresh same-ID server cancellation on router refresh and renders neutral non-pending header and direction-free cancel copy", async () => {
    const props = {
      locale: "en" as const,
      pitchSchedule: PITCH_HOURS,
      initialNowMs: NOW_BEFORE_MS,
      nowMs: () => NOW_BEFORE_MS,
    };
    const view = render(<BookingStatusClient {...props} initialBooking={confirmed} />);
    expect(screen.getByText("Booking status")).toBeInTheDocument();
    expect(screen.queryByText("Temporary booking status")).toBeNull();
    expect(screen.getByRole("button", { name: "Cancel booking" })).toBeInTheDocument();

    view.rerender(<BookingStatusClient {...props} initialBooking={CANCELLED_WITH_REFUND} />);
    expect({
      canCancel: !!screen.queryByRole("button", { name: "Cancel booking" }),
      showsRefund: view.container.textContent?.includes("REF-P4B"),
    }).toEqual({ canCancel: false, showsRefund: true });
    expect(screen.getByText("Booking status")).toBeInTheDocument();
    view.unmount();

    // Pending booking keeps temporary eyebrow in Arabic and success copy avoids "أدناه"/"below"
    const arPending = render(
      <BookingStatusClient
        locale="ar"
        initialBooking={FUTURE_OVERNIGHT_BOOKING}
        pitchSchedule={PITCH_HOURS}
        initialNowMs={NOW_BEFORE_MS}
        nowMs={() => NOW_BEFORE_MS}
        cancelBookingOverride={vi.fn().mockResolvedValue({
          status: "cancelled",
          booking: { ...CANCELLED_WITH_REFUND, payments: [] },
        })}
      />
    );
    expect(screen.getByText("حالة الحجز المؤقت")).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "إلغاء الحجز" }));
    await user.click(screen.getByRole("button", { name: "أكّد إلغاء الحجز" }));
    const successBody = await screen.findByText(/تم تسجيل الإلغاء من الخادم/);
    expect(successBody.textContent).not.toContain("أدناه");
    expect(screen.getByText("حالة الحجز")).toBeInTheDocument();
    arPending.unmount();

    const enCopyTest = render(
      <BookingStatusClient
        locale="en"
        initialBooking={FUTURE_OVERNIGHT_BOOKING}
        pitchSchedule={PITCH_HOURS}
        initialNowMs={NOW_BEFORE_MS}
        nowMs={() => NOW_BEFORE_MS}
        cancelBookingOverride={vi.fn().mockResolvedValue({
          status: "cancelled",
          booking: { ...CANCELLED_WITH_REFUND, payments: [] },
        })}
      />
    );
    await user.click(screen.getByRole("button", { name: "Cancel booking" }));
    await user.click(screen.getByRole("button", { name: "Confirm cancellation" }));
    const enSuccess = await screen.findByText(/The server recorded the cancellation/i);
    expect(enSuccess.textContent?.toLowerCase()).not.toContain("below");
    enCopyTest.unmount();
  });
});

describe("P4b-E production clock", () => {
  for (const status of ["confirmed", "pending_payment"] as const) {
    it("does not render continuously between timer boundaries for " + status, async () => {
      vi.useFakeTimers();
      try {
        vi.setSystemTime(NOW_BEFORE_MS);
        const commits = vi.fn();
        const booking = {
          ...FUTURE_OVERNIGHT_BOOKING,
          status,
          lockedUntil: status === "confirmed" ? null : FUTURE_OVERNIGHT_BOOKING.lockedUntil,
        };
        const view = render(
          <Profiler id="booking" onRender={commits}>
            <BookingStatusClient
              locale="en"
              initialBooking={booking}
              pitchSchedule={PITCH_HOURS}
              initialNowMs={NOW_BEFORE_MS}
            />
          </Profiler>
        );
        await act(async () => {
          await vi.advanceTimersByTimeAsync(10);
        });
        await act(async () => {
          document.dispatchEvent(new Event("visibilitychange"));
        });
        commits.mockClear();
        for (let i = 0; i < 20; i++) {
          await act(async () => {
            await vi.advanceTimersByTimeAsync(10);
          });
        }
        const renders = commits.mock.calls.length;
        expect(renders).toBeLessThanOrEqual(2);

        // Verify pending countdown still visibly advances on 1-second boundaries
        if (status === "pending_payment") {
          const beforeText = view.container.textContent ?? "";
          await act(async () => {
            await vi.advanceTimersByTimeAsync(1000);
          });
          const afterText = view.container.textContent ?? "";
          expect(afterText).not.toBe(beforeText);
        }
        view.unmount();
      } finally {
        vi.useRealTimers();
      }
    });
  }
});

it("P4b-F does not revive an active booking after a server-rendered cancellation, accepts newer refund progress, and clears on auth transition", () => {
  let deliver: ((event: MessageEvent) => void) | null = null;
  const OriginalBC = globalThis.BroadcastChannel;
  globalThis.BroadcastChannel = class MockBC {
    name: string;
    onmessage: ((event: MessageEvent) => void) | null = null;
    constructor(name: string) {
      this.name = name;
      Object.defineProperty(this, "onmessage", {
        set(fn) {
          deliver = fn;
        },
        get() {
          return deliver;
        },
      });
    }
    postMessage() {}
    close() {}
  } as unknown as typeof BroadcastChannel;

  try {
    const props = { locale: "en" as const, pitchSchedule: PITCH_HOURS, nowMs: () => NOW_BEFORE_MS };
    const active: PlayerBooking = {
      ...FUTURE_OVERNIGHT_BOOKING,
      status: "confirmed",
      lockedUntil: null,
      paidAmount: "100.00",
      paidMinorUnits: 10000,
      remainingAmount: "420.00",
      remainingMinorUnits: 42000,
      payments: CANCELLED_WITH_REFUND.payments!.slice(0, 1),
    };
    const cancelledCompletedRefund: PlayerBooking = {
      ...CANCELLED_WITH_REFUND,
      payments: [
        CANCELLED_WITH_REFUND.payments![0],
        { ...CANCELLED_WITH_REFUND.payments![1], status: "completed", paidAt: "2027-01-02T12:05:00Z" },
      ],
    };

    const view = render(<BookingStatusClient {...props} initialBooking={active} initialNowMs={NOW_BEFORE_MS} />);
    view.rerender(<BookingStatusClient {...props} initialBooking={CANCELLED_WITH_REFUND} initialNowMs={NOW_BEFORE_MS + 2000} />);
    expect(view.container.textContent).toContain("REF-P4B");

    // Stale out-of-order active prop must NOT revive Cancel booking or drop refund
    view.rerender(<BookingStatusClient {...props} initialBooking={{ ...active }} initialNowMs={NOW_BEFORE_MS + 1000} />);
    expect({
      refund: view.container.textContent?.includes("REF-P4B"),
      cancel: !!screen.queryByRole("button", { name: "Cancel booking" }),
    }).toEqual({ refund: true, cancel: false });

    // Newer cancelled prop advancing refund pending -> completed IS adopted
    view.rerender(<BookingStatusClient {...props} initialBooking={cancelledCompletedRefund} initialNowMs={NOW_BEFORE_MS + 5000} />);
    expect(view.container.textContent).toMatch(/Refund completed/i);

    // Cross-tab signed_out clears private snapshot and guard completely
    act(() => {
      deliver?.(new MessageEvent("message", { data: { type: "signed_out" } }));
    });
    expect(view.container.textContent).not.toContain("REF-P4B");
    expect(view.container.textContent).not.toContain("MLB-P4B88");

    // Switching to another booking ID clears cancellation guard
    const otherActive: PlayerBooking = { ...active, id: 99, bookingCode: "MLB-OTHER99" };
    view.rerender(<BookingStatusClient {...props} initialBooking={otherActive} initialNowMs={NOW_BEFORE_MS + 6000} />);
    expect(view.container.textContent).toContain("MLB-OTHER99");
    expect(screen.getByRole("button", { name: "Cancel booking" })).toBeInTheDocument();
  } finally {
    globalThis.BroadcastChannel = OriginalBC;
  }
});
