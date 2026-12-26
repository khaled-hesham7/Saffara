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
  useSearchParams: () => new URLSearchParams(window.location.search),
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

describe("M04 targeted functional regression suite (items 1–8)", () => {
  it("1. closes booking editor, clears sensitive draft, and blocks pending submit on role switch to read-only staff", async () => {
    window.history.replaceState(null, "", "/");
    const restoreMedia = mockMatchMedia(1440);
    try {
      const user = userEvent.setup();
      render(<M04PrototypeWorkbench locale="en" switchLabel="Switch language" />);

      // Open 01:00–02:00 booking editor as owner and fill sensitive info + deposit 100
      const table = screen.getByRole("table");
      await user.click(
        within(table).getByRole("button", { name: /Record booking.*01:00–02:00/i })
      );
      const editorAside = screen.getByRole("complementary", { name: "Manual booking draft" });
      await user.type(within(editorAside).getByLabelText(/Customer name/i), "Secret Caller");
      await user.type(within(editorAside).getByLabelText(/Customer phone/i), "01099998888");
      await user.click(within(editorAside).getByRole("radio", { name: /Partial deposit/i }));
      await user.type(within(editorAside).getByLabelText(/Deposit amount/i), "100");

      // Expand review toolbar and switch to Read-only staff while submitting
      await user.click(screen.getByRole("button", { name: "Review controls" }));
      await user.click(within(editorAside).getByRole("button", { name: /Preview draft confirmation/i }));
      await user.click(screen.getByRole("button", { name: "Read-only staff" }));

      // Editor MUST close immediately and zero draft / secret data may remain visible
      expect(screen.queryByRole("complementary", { name: "Manual booking draft" })).not.toBeInTheDocument();
      expect(screen.queryByDisplayValue("Secret Caller")).not.toBeInTheDocument();
      expect(screen.queryByDisplayValue("01099998888")).not.toBeInTheDocument();
      expect(screen.queryByText(/Validated locally/i)).not.toBeInTheDocument();

      // Even switching back to owner must NOT resurrect the discarded sensitive draft
      await user.click(screen.getByRole("button", { name: "Active owner" }));
      expect(screen.queryByDisplayValue("Secret Caller")).not.toBeInTheDocument();
    } finally {
      restoreMedia();
    }
  });

  it("2. disables modification actions and closes open editor when schedule becomes stale", async () => {
    window.history.replaceState(null, "", "/");
    const restoreMedia = mockMatchMedia(1440);
    try {
      const user = userEvent.setup();
      render(<M04PrototypeWorkbench locale="en" switchLabel="Switch language" />);

      // Open booking editor while normal
      const table = screen.getByRole("table");
      await user.click(
        within(table).getByRole("button", { name: /Record booking.*01:00–02:00/i })
      );
      expect(screen.getByRole("complementary", { name: "Manual booking draft" })).toBeInTheDocument();

      // Switch to Stale review scenario
      await user.click(screen.getByRole("button", { name: "Review controls" }));
      await user.click(screen.getByRole("button", { name: "Stale" }));

      // Already-open editor must close and NO enabled Record booking button may exist
      expect(screen.queryByRole("complementary", { name: "Manual booking draft" })).not.toBeInTheDocument();
      const recordButtons = within(screen.getByRole("table")).queryAllByRole("button", {
        name: /Record booking/i,
      });
      for (const btn of recordButtons) {
        expect(btn).toBeDisabled();
      }
    } finally {
      restoreMedia();
    }
  });

  it("3. consumes resolved price_changed conflict and validates cleanly at 450/100/350 on resubmit", async () => {
    window.history.replaceState(null, "", "/");
    const restoreMedia = mockMatchMedia(1440);
    try {
      const user = userEvent.setup();
      render(<M04PrototypeWorkbench locale="en" switchLabel="Switch language" />);

      await user.click(screen.getByRole("button", { name: "Review controls" }));
      await user.selectOptions(
        screen.getByLabelText("Booking conflict simulation"),
        "price_changed"
      );

      const table = screen.getByRole("table");
      await user.click(
        within(table).getByRole("button", { name: /Record booking.*01:00–02:00/i })
      );
      const editorAside = screen.getByRole("complementary", { name: "Manual booking draft" });
      await user.type(within(editorAside).getByLabelText(/Customer name/i), "Salim Ali");
      await user.type(within(editorAside).getByLabelText(/Customer phone/i), "01000000088");
      await user.click(within(editorAside).getByRole("radio", { name: /Partial deposit/i }));
      await user.type(within(editorAside).getByLabelText(/Deposit amount/i), "100");

      // First submit triggers 400 -> 450 conflict
      await user.click(within(editorAside).getByRole("button", { name: /Preview draft confirmation/i }));
      const acceptBtn = await within(editorAside).findByRole("button", {
        name: /Confirm new price and continue/i,
      });
      await user.click(acceptBtn);

      // Next submit MUST validate cleanly at 450 total, 100 paid, 350 remaining (NO repeat 450->450 error!)
      await user.click(within(editorAside).getByRole("button", { name: /Preview draft confirmation/i }));
      await waitFor(() => {
        expect(
          within(editorAside).getByText(/Draft validated locally only/i)
        ).toBeInTheDocument();
      });
      expect(within(editorAside).queryByText(/Manual price changed/i)).not.toBeInTheDocument();
      expect(within(editorAside).getByText(/EGP\s*350/i)).toBeInTheDocument();

      // Accepted 450 stays consistent in the schedule table row for 01:00–02:00
      const row = document.querySelector('tr[data-slot-id="308"]') as HTMLElement;
      expect(within(row).getByText(/EGP\s*450/i)).toBeInTheDocument();
    } finally {
      restoreMedia();
    }
  });

  it("4. clears simulated slot_locked conflict on Refresh schedule and re-enables submit", async () => {
    window.history.replaceState(null, "", "/");
    const restoreMedia = mockMatchMedia(1440);
    try {
      const user = userEvent.setup();
      render(<M04PrototypeWorkbench locale="en" switchLabel="Switch language" />);

      await user.click(screen.getByRole("button", { name: "Review controls" }));
      await user.selectOptions(
        screen.getByLabelText("Booking conflict simulation"),
        "slot_locked"
      );

      const table = screen.getByRole("table");
      await user.click(
        within(table).getByRole("button", { name: /Record booking.*01:00–02:00/i })
      );
      const editorAside = screen.getByRole("complementary", { name: "Manual booking draft" });
      await user.type(within(editorAside).getByLabelText(/Customer name/i), "Lock Caller");
      await user.type(within(editorAside).getByLabelText(/Customer phone/i), "01000000066");
      await user.click(within(editorAside).getByRole("radio", { name: /Full payment/i }));

      await user.click(within(editorAside).getByRole("button", { name: /Preview draft confirmation/i }));
      const refreshBtn = await within(editorAside).findByRole("button", {
        name: "Refresh schedule",
      });
      const submitBtn = within(editorAside).getByRole("button", {
        name: /Preview draft confirmation/i,
      });
      expect(submitBtn).toBeDisabled();

      // Refresh clears simulated lock and re-enables submission deterministically
      await user.click(refreshBtn);
      expect(submitBtn).not.toBeDisabled();

      await user.click(submitBtn);
      await waitFor(() => {
        expect(
          within(editorAside).getByText(/Draft validated locally only/i)
        ).toBeInTheDocument();
      });
    } finally {
      restoreMedia();
    }
  });

  it("5. hides Deposit badge inside SlotDetailPanel for limited staff without bookings.view while keeping weekly indicator", async () => {
    window.history.replaceState(null, "", "/");
    const restoreMedia = mockMatchMedia(1440);
    try {
      const user = userEvent.setup();
      render(<M04PrototypeWorkbench locale="en" switchLabel="Switch language" />);

      await user.click(screen.getByRole("button", { name: "Review controls" }));
      await user.click(screen.getByRole("button", { name: "Limited staff" }));

      const table = screen.getByRole("table");
      // Open 00:00–01:00 (Omar Team, deposit 100/300)
      await user.click(
        within(table).getByRole("button", { name: /Details.*00:00–01:00/i })
      );
      const detailPanel = screen.getByRole("complementary", { name: "Slot details" });
      expect(within(detailPanel).queryByText("Deposit")).not.toBeInTheDocument();
      expect(within(detailPanel).queryByText("Omar Team")).not.toBeInTheDocument();
      expect(within(detailPanel).queryByText("MNL-DEMO-307")).not.toBeInTheDocument();
      expect(within(detailPanel).getByText("Restricted by permission")).toBeInTheDocument();

      // Weekly indicator & aggregate count remain visible on 23:00–00:00
      expect(screen.getByText("Weekly")).toBeInTheDocument();
      await user.click(
        within(table).getByRole("button", { name: /Details.*23:00–00:00/i })
      );
      expect(within(detailPanel).getByText("Weekly reservation")).toBeInTheDocument();
      expect(within(detailPanel).queryByText("Unavailable")).not.toBeInTheDocument();
    } finally {
      restoreMedia();
    }
  });

  it("6. immediately closes desktop editor on Escape without clicking inside editor and restores invoking button focus", async () => {
    window.history.replaceState(null, "", "/");
    const restoreMedia = mockMatchMedia(1440);
    try {
      const user = userEvent.setup();
      render(<M04PrototypeWorkbench locale="en" switchLabel="Switch language" />);

      const table = screen.getByRole("table");
      const bookBtn = within(table).getByRole("button", {
        name: /Record booking.*01:00–02:00/i,
      });
      await user.click(bookBtn);

      // Press Escape IMMEDIATELY without clicking inside editor!
      expect(screen.getByRole("complementary", { name: "Manual booking draft" })).toBeInTheDocument();
      await user.keyboard("{Escape}");

      expect(screen.queryByRole("complementary", { name: "Manual booking draft" })).not.toBeInTheDocument();
      await waitFor(() => expect(bookBtn).toHaveFocus());
    } finally {
      restoreMedia();
    }
  });

  it("7. navigates to M03 destinations from sidebar and preserves view=m03, role=admin, and route across refresh", async () => {
    window.history.replaceState(null, "", "/");
    const restoreMedia = mockMatchMedia(1440);
    try {
      const user = userEvent.setup();
      const { unmount } = render(
        <M04PrototypeWorkbench locale="en" switchLabel="Switch language" />
      );

      // Clicking a sidebar destination (Pitches) routes cleanly into M03 at partner_pitches
      const nav = screen.getByRole("navigation", { name: "Venue workspace navigation" });
      await user.click(within(nav).getByRole("button", { name: "Pitches" }));
      expect(window.location.search).toContain("view=m03");
      expect(window.location.search).toContain("route=partner_pitches");

      // Select Platform admin inside M03
      await user.click(screen.getByRole("button", { name: "Platform admin" }));
      expect(window.location.search).toContain("view=m03");
      expect(window.location.search).toContain("role=admin");

      // Simulate full browser refresh by unmounting and remounting from window.location.search
      unmount();
      render(<M04PrototypeWorkbench locale="en" switchLabel="Switch language" />);
      expect(screen.getByRole("navigation", { name: "Platform administration navigation" })).toBeInTheDocument();
      expect(screen.queryByText(/5-a-side Pitch 1/i)).not.toBeInTheDocument();
    } finally {
      restoreMedia();
    }
  });

  it("8. uses overlay Sheet instead of crushing the table at 1280px and auto-collapses sidebar at 1920px", async () => {
    window.history.replaceState(null, "", "/");
    const restore1280 = mockMatchMedia(1280);
    try {
      const user = userEvent.setup();
      const { unmount } = render(
        <M04PrototypeWorkbench locale="ar" switchLabel="تغيير اللغة" />
      );
      const table = screen.getByRole("table");
      await user.click(
        within(table).getByRole("button", { name: /تسجيل حجز.*01:00–02:00/i })
      );
      // At 1280px, inspector MUST open in Sheet so the 7-column table is never crushed below 876px
      expect(await screen.findByRole("dialog", { name: "مسودة حجز يدوي" })).toBeInTheDocument();
      expect(screen.queryByRole("complementary", { name: "مسودة حجز يدوي" })).not.toBeInTheDocument();
      unmount();
    } finally {
      restore1280();
    }

    const restore1920 = mockMatchMedia(1920);
    try {
      const user = userEvent.setup();
      render(<M04PrototypeWorkbench locale="ar" switchLabel="تغيير اللغة" />);
      const aside = document.querySelector("aside");
      const table = screen.getByRole("table");
      await user.click(
        within(table).getByRole("button", { name: /تسجيل حجز.*01:00–02:00/i })
      );
      // Workspace is capped at 1440px, so even at 1920px viewport the rail auto-collapses when panel opens
      expect(aside).toHaveAttribute("data-collapsed", "true");
    } finally {
      restore1920();
    }
  });
});

describe("M04 identity-bound draft & refresh price consistency regressions", () => {
  it("9a. clears draft, conflicts, and notices when switching from Active owner to Limited staff (both can book)", async () => {
    window.history.replaceState(null, "", "/");
    const restoreMedia = mockMatchMedia(1440);
    try {
      const user = userEvent.setup();
      render(<M04PrototypeWorkbench locale="en" switchLabel="Switch language" />);

      await user.click(screen.getByRole("button", { name: "Review controls" }));
      await user.selectOptions(
        screen.getByLabelText("Booking conflict simulation"),
        "operation_failed"
      );

      const table = screen.getByRole("table");
      await user.click(
        within(table).getByRole("button", { name: /Record booking.*01:00–02:00/i })
      );
      const editorAside = screen.getByRole("complementary", {
        name: "Manual booking draft",
      });
      await user.type(within(editorAside).getByLabelText(/Customer name/i), "Owner Draft");
      await user.type(within(editorAside).getByLabelText(/Customer phone/i), "01011112222");
      await user.click(within(editorAside).getByRole("radio", { name: /Partial deposit/i }));
      await user.type(within(editorAside).getByLabelText(/Deposit amount/i), "100");
      await user.click(
        within(editorAside).getByRole("button", { name: /Preview draft confirmation/i })
      );
      await within(editorAside).findByText(/Operation failed \(simulated error\)/i);

      // Switch to Limited staff (ALSO has bookings.manual_create!)
      await user.click(screen.getByRole("button", { name: "Limited staff" }));

      // Editor, sensitive draft, and conflict alert MUST all be cleared immediately
      expect(
        screen.queryByRole("complementary", { name: "Manual booking draft" })
      ).not.toBeInTheDocument();
      expect(screen.queryByDisplayValue("Owner Draft")).not.toBeInTheDocument();
      expect(screen.queryByDisplayValue("01011112222")).not.toBeInTheDocument();
      expect(screen.queryByText(/Operation failed \(simulated error\)/i)).not.toBeInTheDocument();
      expect(
        screen.getByLabelText("Booking conflict simulation")
      ).toHaveValue("none");

      // Reopening editor as Limited staff starts completely fresh
      await user.click(
        within(screen.getByRole("table")).getByRole("button", {
          name: /Record booking.*01:00–02:00/i,
        })
      );
      const freshAside = screen.getByRole("complementary", {
        name: "Manual booking draft",
      });
      expect(within(freshAside).getByLabelText(/Customer name/i)).toHaveValue("");
      expect(within(freshAside).getByLabelText(/Customer phone/i)).toHaveValue("");
    } finally {
      restoreMedia();
    }
  });

  it("9b. clears draft and cancels pending validation when switching from Limited staff to Active owner", async () => {
    window.history.replaceState(null, "", "/");
    const restoreMedia = mockMatchMedia(1440);
    try {
      const user = userEvent.setup();
      render(<M04PrototypeWorkbench locale="en" switchLabel="Switch language" />);

      await user.click(screen.getByRole("button", { name: "Review controls" }));
      await user.click(screen.getByRole("button", { name: "Limited staff" }));

      const table = screen.getByRole("table");
      await user.click(
        within(table).getByRole("button", { name: /Record booking.*01:00–02:00/i })
      );
      const editorAside = screen.getByRole("complementary", {
        name: "Manual booking draft",
      });
      await user.type(within(editorAside).getByLabelText(/Customer name/i), "Staff Pending");
      await user.type(within(editorAside).getByLabelText(/Customer phone/i), "01033334444");
      await user.click(within(editorAside).getByRole("radio", { name: /Full payment/i }));

      // Start pending local validation, then immediately switch back to Active owner
      await user.click(
        within(editorAside).getByRole("button", { name: /Preview draft confirmation/i })
      );
      await user.click(screen.getByRole("button", { name: "Active owner" }));

      // Wait longer than the 280ms local validation timer to ensure stale callback was cancelled
      await new Promise((r) => setTimeout(r, 400));

      expect(
        screen.queryByRole("complementary", { name: "Manual booking draft" })
      ).not.toBeInTheDocument();
      expect(screen.queryByDisplayValue("Staff Pending")).not.toBeInTheDocument();
      expect(screen.queryByText(/Validated locally/i)).not.toBeInTheDocument();
    } finally {
      restoreMedia();
    }
  });

  it("10a. syncs authoritative price on main schedule Refresh after accepting 450, requires reconfirmation, and revalidates deposit > 400", async () => {
    window.history.replaceState(null, "", "/");
    const restoreMedia = mockMatchMedia(1440);
    try {
      const user = userEvent.setup();
      render(<M04PrototypeWorkbench locale="en" switchLabel="Switch language" />);

      await user.click(screen.getByRole("button", { name: "Review controls" }));
      await user.selectOptions(
        screen.getByLabelText("Booking conflict simulation"),
        "price_changed"
      );

      const table = screen.getByRole("table");
      await user.click(
        within(table).getByRole("button", { name: /Record booking.*01:00–02:00/i })
      );
      const editorAside = screen.getByRole("complementary", {
        name: "Manual booking draft",
      });
      await user.type(within(editorAside).getByLabelText(/Customer name/i), "Price Refresh");
      await user.type(within(editorAside).getByLabelText(/Customer phone/i), "01055556666");
      await user.click(within(editorAside).getByRole("radio", { name: /Partial deposit/i }));
      await user.type(within(editorAside).getByLabelText(/Deposit amount/i), "100");

      // Trigger and accept 400 -> 450
      await user.click(
        within(editorAside).getByRole("button", { name: /Preview draft confirmation/i })
      );
      await user.click(
        await within(editorAside).findByRole("button", {
          name: /Confirm new price and continue/i,
        })
      );

      // Update deposit to 420 (valid for 450, INVALID for refreshed 400!)
      const depositInput = within(editorAside).getByLabelText(/Deposit amount/i);
      await user.clear(depositInput);
      await user.type(depositInput, "420");

      // Click the MAIN schedule header Refresh button (outside editor)
      const mainRefreshBtn = screen.getByRole("button", { name: "Refresh" });
      await user.click(mainRefreshBtn);

      // Table AND editor anchor/balance MUST reflect authoritative EGP 400 (alert explicitly cites old EGP 450 -> new EGP 400)
      const row = document.querySelector('tr[data-slot-id="308"]') as HTMLElement;
      expect(within(row).getByText(/EGP\s*400/i)).toBeInTheDocument();
      expect(
        within(editorAside).getByText(/Authoritative price changed after refresh/i)
      ).toBeInTheDocument();
      expect(
        within(editorAside).getByText(/returned EGP\s*400 instead of EGP\s*450/i)
      ).toBeInTheDocument();
      expect(
        within(editorAside).getByText(/Example for 400: enter 100 to leave 300 remaining\./i)
      ).toBeInTheDocument();

      // Payment validation must catch deposit 420 > refreshed price 400
      expect(
        within(editorAside).getByText(/Deposit cannot exceed|exceed/i)
      ).toBeInTheDocument();

      // Operator must be notified of the refreshed price change and blocked from silent submit
      const submitBtn = within(editorAside).getByRole("button", {
        name: /Preview draft confirmation/i,
      });
      expect(submitBtn).toBeDisabled();
      const reconfirmBtn = within(editorAside).getByRole("button", {
        name: /Confirm new price and continue/i,
      });
      await user.click(reconfirmBtn);

      // Now fix deposit to 100 and confirm clean validation at 400 / 100 / 300
      await user.clear(depositInput);
      await user.type(depositInput, "100");
      expect(submitBtn).toBeEnabled();
      await user.click(submitBtn);
      await waitFor(() => {
        expect(
          within(editorAside).getByText(/Draft validated locally only/i)
        ).toBeInTheDocument();
      });
      expect(within(editorAside).getByText(/EGP\s*300/i)).toBeInTheDocument();
    } finally {
      restoreMedia();
    }
  });

  it("10b. syncs authoritative price on conflict-recovery Refresh schedule after accepting 450 and requires reconfirmation before validating", async () => {
    window.history.replaceState(null, "", "/");
    const restoreMedia = mockMatchMedia(1440);
    try {
      const user = userEvent.setup();
      render(<M04PrototypeWorkbench locale="en" switchLabel="Switch language" />);

      await user.click(screen.getByRole("button", { name: "Review controls" }));
      await user.selectOptions(
        screen.getByLabelText("Booking conflict simulation"),
        "price_changed"
      );

      const table = screen.getByRole("table");
      await user.click(
        within(table).getByRole("button", { name: /Record booking.*01:00–02:00/i })
      );
      const editorAside = screen.getByRole("complementary", {
        name: "Manual booking draft",
      });
      await user.type(within(editorAside).getByLabelText(/Customer name/i), "Lock Price Sync");
      await user.type(within(editorAside).getByLabelText(/Customer phone/i), "01077778888");
      await user.click(within(editorAside).getByRole("radio", { name: /Partial deposit/i }));
      await user.type(within(editorAside).getByLabelText(/Deposit amount/i), "100");

      // Accept 400 -> 450
      await user.click(
        within(editorAside).getByRole("button", { name: /Preview draft confirmation/i })
      );
      await user.click(
        await within(editorAside).findByRole("button", {
          name: /Confirm new price and continue/i,
        })
      );

      // Now trigger temporary lock and click conflict-recovery Refresh schedule
      await user.selectOptions(
        screen.getByLabelText("Booking conflict simulation"),
        "slot_locked"
      );
      await user.click(
        within(editorAside).getByRole("button", { name: /Preview draft confirmation/i })
      );
      const recoveryRefreshBtn = await within(editorAside).findByRole("button", {
        name: "Refresh schedule",
      });
      await user.click(recoveryRefreshBtn);

      // Table and editor both reflect authoritative EGP 400, AND reconfirmation is required
      const row = document.querySelector('tr[data-slot-id="308"]') as HTMLElement;
      expect(within(row).getByText(/EGP\s*400/i)).toBeInTheDocument();
      expect(
        within(editorAside).getByText(/Authoritative price changed after refresh/i)
      ).toBeInTheDocument();
      expect(
        within(editorAside).getByText(/Example for 400: enter 100 to leave 300 remaining\./i)
      ).toBeInTheDocument();
      const submitBtn = within(editorAside).getByRole("button", {
        name: /Preview draft confirmation/i,
      });
      expect(submitBtn).toBeDisabled();

      const reconfirmBtn = within(editorAside).getByRole("button", {
        name: /Confirm new price and continue/i,
      });
      await user.click(reconfirmBtn);
      expect(submitBtn).toBeEnabled();
      await user.click(submitBtn);
      await waitFor(() => {
        expect(
          within(editorAside).getByText(/Draft validated locally only/i)
        ).toBeInTheDocument();
      });
      expect(within(editorAside).getByText(/EGP\s*300/i)).toBeInTheDocument();
    } finally {
      restoreMedia();
    }
  });
});
