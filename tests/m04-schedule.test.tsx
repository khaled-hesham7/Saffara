import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { M04PrototypeWorkbench } from "@/components/showcase/M04PrototypeWorkbench";
import { getM04Pitches, getM04ScheduleDay, M04_TODAY_DATE } from "@/components/showcase/m04-fixtures";
import { getOperatorActionVisibility } from "@/features/identity/access";
import {
  S10DayScheduleView,
  derivePaymentDisplayState,
  evaluateManualBookingDraft,
  isRequestCurrent,
  resolveScheduleSlotsChronologically,
} from "@/features/schedule";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/",
}));

function mockMatchMedia(widthPx: number) {
  const original = window.matchMedia;
  window.matchMedia = vi.fn().mockImplementation((query: string) => {
    const maxMatch = query.match(/max-width:\s*(\d+)px/);
    const minMatch = query.match(/min-width:\s*(\d+)px/);
    let matches = false;
    if (maxMatch) {
      matches = widthPx <= Number(maxMatch[1]);
    } else if (minMatch) {
      matches = widthPx >= Number(minMatch[1]);
    }
    return {
      matches,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    };
  });
  return () => {
    window.matchMedia = original;
  };
}

describe("M04 schedule utilities & D29 overnight resolution", () => {
  it("sorts Thursday shift chronologically through Friday spillover with day separator", () => {
    const pitches = getM04Pitches("en");
    const pitch = pitches[0]; // 18:00 -> 03:00
    const payload = getM04ScheduleDay(pitch.id, M04_TODAY_DATE, "en");

    const resolved = resolveScheduleSlotsChronologically(
      payload.slots,
      M04_TODAY_DATE,
      pitch.openingTime,
      pitch.closingTime
    );

    expect(resolved.map((s) => `${s.actualDate} ${s.raw.start_time}`)).toEqual([
      "2026-12-24 18:00",
      "2026-12-24 19:00",
      "2026-12-24 20:00",
      "2026-12-24 21:00",
      "2026-12-24 22:00",
      "2026-12-24 23:00",
      "2026-12-25 00:00",
      "2026-12-25 01:00",
      "2026-12-25 02:00",
    ]);

    // Original backend operating date is preserved for Friday spillover rows
    const fri01 = resolved.find((s) => s.raw.start_time === "01:00")!;
    expect(fri01.operatingDate).toBe("2026-12-24");
    expect(fri01.actualDate).toBe("2026-12-25");
    expect(fri01.isOvernightRollover).toBe(true);

    // 23:00-00:00 ends on next calendar day
    const thu23 = resolved.find((s) => s.raw.start_time === "23:00")!;
    expect(thu23.endsOnNextCalendarDay).toBe(true);
    expect(thu23.endActualDate).toBe("2026-12-25");

    // Calendar-day separator marks ONLY the first Friday row (00:00)
    expect(resolved.filter((s) => s.startsNewCalendarDay).map((s) => s.raw.start_time)).toEqual([
      "00:00",
    ]);
  });

  it("never guesses rollover when opening and closing hours are equal (unresolved D29)", () => {
    const pitches = getM04Pitches("en");
    const unresolvedPitch = pitches[2]; // 20:00 -> 20:00
    const payload = getM04ScheduleDay(unresolvedPitch.id, M04_TODAY_DATE, "en");
    const resolved = resolveScheduleSlotsChronologically(
      payload.slots,
      M04_TODAY_DATE,
      unresolvedPitch.openingTime,
      unresolvedPitch.closingTime
    );

    expect(resolved.every((s) => s.actualDate === null)).toBe(true);
    expect(resolved.every((s) => s.unresolvedReason === "ambiguous_operating_hours")).toBe(true);
  });

  it("never infers payment status from booking.status", () => {
    expect(
      derivePaymentDisplayState({
        id: 1,
        booking_code: "MNL-1",
        customer_name: "Test",
        customer_phone: "01000000001",
        booking_type: "manual",
        total_price: 400,
        paid_amount: null,
        remaining_amount: null,
        status: "confirmed",
      }).paymentState
    ).toBe("unknown");

    // Inconsistent math surfaces unknown rather than trusting one field
    expect(
      derivePaymentDisplayState({
        id: 2,
        booking_code: "MNL-2",
        customer_name: "Test",
        customer_phone: "01000000001",
        booking_type: "manual",
        total_price: 400,
        paid_amount: 100,
        remaining_amount: 250,
        status: "confirmed",
      }).paymentState
    ).toBe("unknown");

    expect(derivePaymentDisplayState(null).paymentState).toBe("none");
  });

  it("evaluates exact manual booking balances for EGP 400 and rejects invalid amounts", () => {
    const base = {
      customerName: "Omar",
      customerPhone: "01000000001",
      notes: "",
    };

    // Missing payment intent must fail
    const missingIntent = evaluateManualBookingDraft(
      { ...base, paymentIntent: "", depositInput: "" },
      400,
      "en"
    );
    expect(missingIntent.isValid).toBe(false);
    expect(missingIntent.errors.paymentIntent).toBeDefined();

    // Unpaid -> 0 paid, 400 remaining
    const unpaid = evaluateManualBookingDraft(
      { ...base, paymentIntent: "unpaid", depositInput: "" },
      400,
      "en"
    );
    expect(unpaid.isValid).toBe(true);
    expect(unpaid.paidMinor).toBe(0);
    expect(unpaid.remainingMinor).toBe(40_000);

    // Deposit 100 -> 100 paid, 300 remaining
    const deposit = evaluateManualBookingDraft(
      { ...base, paymentIntent: "deposit", depositInput: "100" },
      400,
      "en"
    );
    expect(deposit.isValid).toBe(true);
    expect(deposit.paidMinor).toBe(10_000);
    expect(deposit.remainingMinor).toBe(30_000);

    // Full -> 400 paid, 0 remaining
    const full = evaluateManualBookingDraft(
      { ...base, paymentIntent: "full", depositInput: "" },
      400,
      "en"
    );
    expect(full.isValid).toBe(true);
    expect(full.paidMinor).toBe(40_000);
    expect(full.remainingMinor).toBe(0);

    // Deposit > manual price rejected
    expect(
      evaluateManualBookingDraft(
        { ...base, paymentIntent: "deposit", depositInput: "401" },
        400,
        "en"
      ).isValid
    ).toBe(false);

    // Scientific notation rejected
    expect(
      evaluateManualBookingDraft(
        { ...base, paymentIntent: "deposit", depositInput: "1e2" },
        400,
        "en"
      ).isValid
    ).toBe(false);

    // Zero under deposit redirects to Unpaid choice
    expect(
      evaluateManualBookingDraft(
        { ...base, paymentIntent: "deposit", depositInput: "0" },
        400,
        "en"
      ).errors.depositInput
    ).toMatch(/Unpaid/i);

    // Stale-response sequence guard
    expect(isRequestCurrent(2, 2)).toBe(true);
    expect(isRequestCurrent(1, 2)).toBe(false);
  });
});

describe("S10DayScheduleView interactive prototype", () => {
  it("renders table with day separator, hides restricted data for limited staff, and supports booking draft calculations", async () => {
    const user = userEvent.setup();
    const pitches = getM04Pitches("en");
    const payload = getM04ScheduleDay(pitches[0].id, M04_TODAY_DATE, "en");
    const limitedStaffVis = getOperatorActionVisibility({
      status: "active",
      role: "tenant_staff",
      permissions: ["slots.view", "pitches.view", "bookings.manual_create"],
    });

    const { rerender } = render(
      <S10DayScheduleView
        locale="en"
        venueName="Nile Venue (demo)"
        pitches={pitches}
        selectedPitchId={pitches[0].id}
        operatingDate={M04_TODAY_DATE}
        todayDate={M04_TODAY_DATE}
        dayPayload={payload}
        viewMode="normal"
        conflictMode="none"
        actionVisibility={limitedStaffVis}
        onSelectPitch={vi.fn()}
        onChangeDate={vi.fn()}
        onRefresh={vi.fn()}
      />
    );

    // Limited staff MUST keep weekly reservation operational badge & aggregate count visible
    expect(screen.getAllByText("Weekly reservation").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Weekly")).toBeInTheDocument();
    // Limited staff MUST NOT see customer names, recurring names, or booked revenue
    expect(screen.queryByText(/Karim Selim/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Thursday Crew/)).not.toBeInTheDocument();
    expect(screen.queryByText(/EGP 1,600/)).not.toBeInTheDocument();
    expect(screen.getAllByText("Restricted by permission").length).toBeGreaterThanOrEqual(2);

    // Calendar-day separator visible
    expect(screen.getAllByText(/After midnight/i).length).toBeGreaterThanOrEqual(1);

    // Re-render as active owner with price-change conflict simulation
    const ownerVis = getOperatorActionVisibility({
      status: "active",
      role: "tenant_owner",
    });
    rerender(
      <S10DayScheduleView
        locale="en"
        venueName="Nile Venue (demo)"
        pitches={pitches}
        selectedPitchId={pitches[0].id}
        operatingDate={M04_TODAY_DATE}
        todayDate={M04_TODAY_DATE}
        dayPayload={payload}
        viewMode="normal"
        conflictMode="price_changed"
        actionVisibility={ownerVis}
        onSelectPitch={vi.fn()}
        onChangeDate={vi.fn()}
        onRefresh={vi.fn()}
      />
    );

    const table = screen.getByRole("table");
    const bookBtn = within(table).getByRole("button", {
      name: /Record booking.*01:00–02:00/i,
    });
    await user.click(bookBtn);

    const dialog = await screen.findByRole("dialog", { name: /Manual booking draft/i });

    // No payment choice is preselected!
    const unpaidRadio = within(dialog).getByRole("radio", { name: /Unpaid now/i });
    const depositRadio = within(dialog).getByRole("radio", { name: /Partial deposit/i });
    expect(unpaidRadio).not.toBeChecked();
    expect(depositRadio).not.toBeChecked();

    // Fill details and choose deposit = 100 against 400 -> 300 remaining
    await user.type(within(dialog).getByLabelText(/Customer name/i), "Test Caller");
    await user.type(within(dialog).getByLabelText(/Customer phone/i), "01000000055");
    await user.click(depositRadio);
    await user.type(within(dialog).getByLabelText(/Deposit amount/i), "100");
    expect(within(dialog).getByText(/EGP\s*300/i)).toBeInTheDocument();

    // Submit triggers simulated price-changed conflict requiring confirmation
    await user.click(within(dialog).getByRole("button", { name: /Preview draft confirmation/i }));
    const acceptBtn = await within(dialog).findByRole("button", {
      name: /Confirm new price and continue/i,
    });
    await user.click(acceptBtn);

    // Updated manual price 450 leaves 350 remaining with deposit 100
    await waitFor(() => {
      expect(within(dialog).getByText(/EGP\s*350/i)).toBeInTheDocument();
    });

    // Escape closes editor sheet
    await user.click(within(dialog).getByRole("button", { name: /Cancel and return/i }));
    expect(screen.queryByRole("heading", { name: /Manual booking draft/i })).not.toBeInTheDocument();
  });

  it("invokes onPanelOpenChange(true/false) synchronously when opening and closing slot panels", async () => {
    const user = userEvent.setup();
    const pitches = getM04Pitches("en");
    const payload = getM04ScheduleDay(pitches[0].id, M04_TODAY_DATE, "en");
    const ownerVis = getOperatorActionVisibility({
      status: "active",
      role: "tenant_owner",
    });
    const onPanelOpenChange = vi.fn();

    render(
      <S10DayScheduleView
        locale="en"
        venueName="Nile Venue (demo)"
        pitches={pitches}
        selectedPitchId={pitches[0].id}
        operatingDate={M04_TODAY_DATE}
        todayDate={M04_TODAY_DATE}
        dayPayload={payload}
        viewMode="normal"
        conflictMode="none"
        actionVisibility={ownerVis}
        onSelectPitch={vi.fn()}
        onChangeDate={vi.fn()}
        onRefresh={vi.fn()}
        onPanelOpenChange={onPanelOpenChange}
      />
    );

    const table = screen.getByRole("table");
    const bookBtn = within(table).getByRole("button", {
      name: /Record booking.*01:00–02:00/i,
    });
    await user.click(bookBtn);
    expect(onPanelOpenChange).toHaveBeenCalledWith(true);

    const dialog = await screen.findByRole("dialog", { name: /Manual booking draft/i });
    await user.click(within(dialog).getByRole("button", { name: /Cancel and return/i }));
    expect(onPanelOpenChange).toHaveBeenCalledWith(false);
  });

  it("auto-collapses sidebar in M04PrototypeWorkbench at 1440px when opening weekly details and restores on close", async () => {
    const restoreMedia = mockMatchMedia(1440);
    try {
      const user = userEvent.setup();
      render(<M04PrototypeWorkbench locale="ar" switchLabel="تغيير اللغة" />);

      const aside = document.querySelector("aside");
      expect(aside).toBeInTheDocument();
      expect(aside).not.toHaveAttribute("data-collapsed");

      const table = screen.getByRole("table");
      const weeklyBtn = within(table).getByRole("button", {
        name: /عرض السلسلة.*23:00–00:00/i,
      });
      await user.click(weeklyBtn);

      // Sidebar auto-collapses on 1440px (< 1600px) and detail shows Friday end date
      expect(aside).toHaveAttribute("data-collapsed", "true");
      const detailPanel = screen.getByRole("complementary", { name: "تفاصيل الفترة" });
      expect(within(detailPanel).getByText(/النهاية:.*الجمعة، 25 ديسمبر/)).toBeInTheDocument();
      expect(within(detailPanel).getAllByText("غير متاح").length).toBeGreaterThanOrEqual(2);

      // Close panel restores sidebar expansion cleanly
      await user.click(within(detailPanel).getByRole("button", { name: "إغلاق التفاصيل" }));
      expect(aside).not.toHaveAttribute("data-collapsed");
    } finally {
      restoreMedia();
    }
  });

  it("opens mobile booking Sheet at 390px without duplicate heading and restores focus on Escape", async () => {
    const restoreMedia = mockMatchMedia(390);
    try {
      const user = userEvent.setup();
      render(<M04PrototypeWorkbench locale="ar" switchLabel="تغيير اللغة" />);

      const mobileList = document.querySelector("ul.xl\\:hidden") as HTMLElement;
      expect(mobileList).toBeInTheDocument();
      const bookBtn = within(mobileList).getByRole("button", {
        name: /تسجيل حجز.*01:00–02:00/i,
      });
      await user.click(bookBtn);

      const dialog = await screen.findByRole("dialog", { name: "مسودة حجز يدوي" });
      // No duplicate heading inside the sheet body
      expect(within(dialog).queryAllByText("مسودة حجز يدوي")).toHaveLength(1);

      await user.keyboard("{Escape}");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      await waitFor(() => expect(bookBtn).toHaveFocus());
    } finally {
      restoreMedia();
    }
  });

  it("closes desktop adjacent booking editor cleanly on Escape", async () => {
    const restoreMedia = mockMatchMedia(1440);
    try {
      const user = userEvent.setup();
      render(<M04PrototypeWorkbench locale="en" switchLabel="Switch language" />);

      const table = screen.getByRole("table");
      const bookBtn = within(table).getByRole("button", {
        name: /Record booking.*01:00–02:00/i,
      });
      await user.click(bookBtn);

      const editorAside = screen.getByRole("complementary", { name: "Manual booking draft" });
      const nameInput = within(editorAside).getByLabelText(/Customer name/i);
      await user.click(nameInput);
      await user.keyboard("{Escape}");

      expect(screen.queryByRole("complementary", { name: "Manual booking draft" })).not.toBeInTheDocument();
      expect(screen.getByRole("complementary", { name: "Slot details" })).toBeInTheDocument();
    } finally {
      restoreMedia();
    }
  });
});
