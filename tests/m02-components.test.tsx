import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import LocaleNotFound from "@/app/[lang]/not-found";
import {
  Button,
  ConfirmDialog,
  CopyControl,
  DataTable,
  IconButton,
  MoneyField,
  PhoneField,
  RadioChoiceGroup,
  S04CallSummary,
  Sheet,
  TextField,
  TimeSlotSelector,
  ToastNotice,
  sortTimeSlotsChronologically,
  type TimeSlotItem,
} from "@/components/suffara";
import { M02Showcase } from "@/components/showcase/M02Showcase";
import {
  getFictionalS04Slots,
  getShowcaseCopy,
} from "@/components/showcase/showcase-copy";
import { LocaleProvider } from "@/i18n/LocaleContext";
import { arDictionary } from "@/i18n/messages/ar";
import { enDictionary } from "@/i18n/messages/en";

// Mock next/navigation for showcase LocaleSwitcher rendering
vi.mock("next/navigation", () => ({
  usePathname: () => "/en",
  useSearchParams: () => new URLSearchParams(),
}));

describe("Button & IconButton contracts", () => {
  it("prevents duplicate clicks while pending and exposes aria-busy", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { rerender } = render(
      <Button onClick={onClick} pendingLabel="Saving...">
        Save
      </Button>
    );

    const btn = screen.getByRole("button", { name: "Save" });
    await user.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button onClick={onClick} isPending pendingLabel="Saving...">
        Save
      </Button>
    );
    const pendingBtn = screen.getByRole("button", { name: "Saving..." });
    expect(pendingBtn).toBeDisabled();
    expect(pendingBtn).toHaveAttribute("aria-busy", "true");
    await user.click(pendingBtn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("links disabled explanation via aria-describedby and requires accessible IconButton label", () => {
    render(
      <div>
        <Button disabled disabledReason="Select an available slot first.">
          Continue
        </Button>
        <IconButton label="Call venue" icon={<span aria-hidden="true">☎</span>} />
      </div>
    );
    const btn = screen.getByRole("button", { name: "Continue" });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAccessibleDescription("Select an available slot first.");
    expect(screen.getByRole("button", { name: "Call venue" })).toBeInTheDocument();
  });
});

describe("CopyControl", () => {
  it("copies value and announces success via polite live region", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    render(
      <CopyControl
        value="01000000000"
        displayValue="01000000000"
        label="Copy number"
        copiedLabel="Copied"
        failedLabel="Copy manually"
      />
    );

    await user.click(screen.getByRole("button", { name: "Copy number" }));
    expect(writeText).toHaveBeenCalledWith("01000000000");
    expect(await screen.findByRole("status")).toHaveTextContent("Copied");
  });

  it("falls back cleanly when clipboard throws", async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(new Error("Denied")) },
      configurable: true,
    });

    render(
      <CopyControl
        value="01000000000"
        label="Copy number"
        copiedLabel="Copied"
        failedLabel="Copy manually"
      />
    );

    await user.click(screen.getByRole("button", { name: "Copy number" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Copy manually");
  });
});

describe("Fields, exact financial validation, and ChoiceGroup", () => {
  it("links validation errors and normalizes Arabic-Indic digits on phone/money inputs", async () => {
    const user = userEvent.setup();
    const onPhone = vi.fn();
    const onMoney = vi.fn();

    render(
      <div>
        <TextField label="Customer name" error="Name is required." defaultValue="" />
        <PhoneField label="Phone" defaultValue="" onNormalizedChange={onPhone} />
        <MoneyField
          label="Deposit"
          currencyUnit="EGP"
          defaultValue=""
          onNormalizedChange={onMoney}
        />
      </div>
    );

    const nameInput = screen.getByLabelText("Customer name");
    expect(nameInput).toHaveAttribute("aria-invalid", "true");
    expect(nameInput).toHaveAccessibleDescription("Name is required.");

    await user.type(screen.getByLabelText("Phone"), "٠١٠");
    expect(onPhone).toHaveBeenLastCalledWith("010");

    const moneyInput = screen.getByLabelText("Deposit");
    await user.type(moneyInput, "١٠٠");
    expect(onMoney).toHaveBeenLastCalledWith("100");
    expect(moneyInput).toHaveAttribute("dir", "ltr");
  });

  it("showcase form validates on blur/submit, preserves invalid input, and focuses first invalid field", async () => {
    const user = userEvent.setup();
    render(<M02Showcase locale="en" switchLabel="Switch language" />);

    const depositInput = screen.getByLabelText(/Deposit received/i);
    await user.clear(depositInput);
    await user.type(depositInput, "1e2");
    await user.tab(); // triggers onBlur validation

    // Invalid scientific notation preserved for user correction + error displayed
    expect(depositInput).toHaveValue("1e2");
    expect(depositInput).toHaveAttribute("aria-invalid", "true");
    expect(
      screen.getByText(/valid decimal without commas, scientific notation/i)
    ).toBeInTheDocument();

    // Submit focuses the first invalid field (depositInput, since name is valid)
    await user.click(screen.getByRole("button", { name: "Validate fields" }));
    expect(depositInput).toHaveFocus();
  });

  it("RadioChoiceGroup starts unselected when empty and updates on selection", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [val, setVal] = useState("");
      return (
        <RadioChoiceGroup
          name="payment"
          legend="Payment intent"
          value={val}
          onChange={setVal}
          error={val === "" ? "Choose a payment intent." : undefined}
          options={[
            { value: "full", label: "Paid in full" },
            { value: "deposit", label: "Deposit" },
          ]}
        />
      );
    }

    render(<Harness />);
    const fullRadio = screen.getByRole("radio", { name: "Paid in full" });
    const depositRadio = screen.getByRole("radio", { name: "Deposit" });
    expect(fullRadio).not.toBeChecked();
    expect(depositRadio).not.toBeChecked();
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a payment intent.");

    await user.click(depositRadio);
    expect(depositRadio).toBeChecked();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("Chronological TimeSlotSelector & S04CallSummary", () => {
  it("sorts shuffled slots across overnight and month boundaries without mutating input", () => {
    const shuffled: TimeSlotItem[] = [
      {
        id: "m1-0100",
        actualDate: "2026-03-01",
        startClock: "01:00",
        endClock: "02:00",
        durationMinutes: 60,
        onlinePrice: 400,
        state: "available",
        isOvernightRollover: true,
      },
      {
        id: "m2-2300",
        actualDate: "2026-02-28",
        startClock: "23:00",
        endClock: "00:00",
        durationMinutes: 60,
        onlinePrice: 350,
        state: "available",
      },
      {
        id: "m1-0000",
        actualDate: "2026-03-01",
        startClock: "00:00",
        endClock: "01:00",
        durationMinutes: 60,
        onlinePrice: 400,
        state: "unavailable",
        isOvernightRollover: true,
      },
    ];

    const ordered = sortTimeSlotsChronologically(shuffled);
    expect(ordered.map((s) => s.id)).toEqual(["m2-2300", "m1-0000", "m1-0100"]);
    // Original array not mutated
    expect(shuffled[0].id).toBe("m1-0100");
  });

  it("renders valid fieldset direct-child legend and chronological order in AR & EN", async () => {
    const user = userEvent.setup();
    const copy = getShowcaseCopy("en");
    const slots = getFictionalS04Slots("en");
    const shuffled = [slots[2], slots[0], slots[1]];

    const { rerender } = render(
      <TimeSlotSelector
        name="slots-en"
        locale="en"
        slots={shuffled}
        selectedId={null}
        onSelect={vi.fn()}
        labels={copy.s04Labels.selector}
      />
    );

    const group = screen.getByRole("group", { name: copy.s04Labels.selector.legend });
    expect(group.firstElementChild?.tagName).toBe("LEGEND");

    const radios = screen.getAllByRole("radio");
    expect(radios.map((r) => r.getAttribute("value"))).toEqual([
      "slot-2300",
      "slot-0000",
      "slot-0100",
    ]);

    // Arabic RTL uses identical chronological order
    const arCopy = getShowcaseCopy("ar");
    const arSlots = getFictionalS04Slots("ar");
    const onSelect = vi.fn();
    rerender(
      <div dir="rtl">
        <TimeSlotSelector
          name="slots-ar"
          locale="ar"
          slots={[arSlots[2], arSlots[1], arSlots[0]]}
          selectedId="slot-2300"
          onSelect={onSelect}
          labels={arCopy.s04Labels.selector}
        />
      </div>
    );
    expect(screen.getAllByRole("radio").map((r) => r.getAttribute("value"))).toEqual([
      "slot-2300",
      "slot-0000",
      "slot-0100",
    ]);
    await user.click(screen.getByRole("radio", { name: /١:٠٠ ص\s*–\s*٢:٠٠ ص/i }));
    expect(onSelect).toHaveBeenCalledWith("slot-0100");
  });

  it("S04CallSummary keeps general contact available when cleared or stale", async () => {
    const user = userEvent.setup();
    const copy = getShowcaseCopy("en");
    const slots = getFictionalS04Slots("en");

    render(
      <S04CallSummary
        locale="en"
        pitchName={copy.s04PitchName}
        operatingDate="2026-12-24"
        fictionalPhone="01000000000"
        slots={slots}
        labels={copy.s04Labels}
      />
    );

    expect(screen.getByText(/Fictional data/i)).toBeInTheDocument();
    expect(screen.getByText(/After midnight \(D29\)/i)).toBeInTheDocument();
    expect(
      screen.getByRole("radio", { name: /12:00 AM\s*–\s*1:00 AM/i })
    ).toBeDisabled();

    // Simulate stale selection
    await user.click(screen.getByRole("button", { name: /Simulate stale slot/i }));
    expect(screen.getByText(/Selection needs refresh/i)).toBeInTheDocument();
    // General contact still accessible
    expect(screen.getByText("01000000000")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Call to confirm/i })).toBeEnabled();

    // Restore and clear selection
    await user.click(screen.getByRole("button", { name: /Restore slots/i }));
    await user.click(screen.getByRole("button", { name: /Clear selection/i }));
    expect(screen.getByText(/No time selected/i)).toBeInTheDocument();

    // Call CTA shows simulation notice — never a booking confirmation
    await user.click(screen.getByRole("button", { name: /Call to confirm/i }));
    expect(screen.getByText(/Simulation only/i)).toBeInTheDocument();
  });
});

describe("DataTable", () => {
  it("renders native semantic table and equivalent mobile list with row selection", () => {
    const rows = [
      { id: "1", time: "23:00", price: "350" },
      { id: "2", time: "01:00", price: "400" },
    ];
    render(
      <DataTable
        caption="Thursday Shift"
        rows={rows}
        getRowKey={(r) => r.id}
        isRowSelected={(r) => r.id === "2"}
        columns={[
          { key: "time", header: "Time", isRowHeader: true, render: (r) => r.time },
          { key: "price", header: "Price", align: "end", numeric: true, render: (r) => r.price },
        ]}
      />
    );

    expect(screen.getByRole("table", { name: "Thursday Shift" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Time" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "01:00" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Thursday Shift" })).toBeInTheDocument();
  });
});

describe("Overlay accessibility (inert, portal, focus stability, pending)", () => {
  it("marks background inert, traps Tab and Shift+Tab, keeps focus on parent re-render, and restores on Escape", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [open, setOpen] = useState(false);
      const [ticks, setTicks] = useState(0);
      return (
        <div>
          <main data-testid="bg-main">
            <button type="button" onClick={() => setOpen(true)}>
              Open sheet
            </button>
          </main>
          <Sheet
            isOpen={open}
            onClose={() => setOpen(false)}
            title="Details"
            closeLabel="Close dialog"
            footer={
              <button type="button" onClick={() => setTicks((t) => t + 1)}>
                Re-render ({ticks})
              </button>
            }
          >
            <button type="button" hidden>
              Hidden button
            </button>
            <p>Content</p>
          </Sheet>
        </div>
      );
    }

    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Open sheet" });
    await user.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Details" });
    expect(dialog).toHaveAttribute("aria-modal", "true");

    // Background container marked inert & aria-hidden while open
    const bgRoot = trigger.closest("main")?.parentElement?.parentElement;
    expect(bgRoot).toHaveAttribute("inert");
    expect(bgRoot).toHaveAttribute("aria-hidden", "true");

    const closeBtn = screen.getByRole("button", { name: "Close dialog" });
    const rerenderBtn = screen.getByRole("button", { name: /Re-render/ });
    await waitFor(() => expect(closeBtn).toHaveFocus());

    // Shift+Tab wraps backward from first to last focusable (skipping hidden button)
    await user.tab({ shift: true });
    expect(rerenderBtn).toHaveFocus();

    // Parent re-render does NOT steal focus away from rerenderBtn
    await user.click(rerenderBtn);
    expect(screen.getByRole("button", { name: "Re-render (1)" })).toHaveFocus();

    // Tab wraps forward from last back to first
    await user.tab();
    expect(closeBtn).toHaveFocus();

    // Escape closes, restores inert state, and restores trigger focus
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(bgRoot).not.toHaveAttribute("inert");
    expect(bgRoot).not.toHaveAttribute("aria-hidden");
    expect(trigger).toHaveFocus();
  });

  it("ConfirmDialog focuses Cancel initially and blocks Escape/Cancel/duplicate Confirm while pending", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    const { rerender } = render(
      <ConfirmDialog
        isOpen
        onCancel={onCancel}
        onConfirm={onConfirm}
        title="Confirm cancellation"
        itemName="Pitch 1 · 01:00"
        effectDescription="Simulation only."
        cancelLabel="Keep booking"
        confirmLabel="Confirm cancel"
        pendingLabel="Confirming..."
        destructive
      />
    );

    const cancelBtn = await screen.findByRole("button", { name: "Keep booking" });
    await waitFor(() => expect(cancelBtn).toHaveFocus());

    // Switch to pending
    rerender(
      <ConfirmDialog
        isOpen
        isPending
        onCancel={onCancel}
        onConfirm={onConfirm}
        title="Confirm cancellation"
        itemName="Pitch 1 · 01:00"
        effectDescription="Simulation only."
        cancelLabel="Keep booking"
        confirmLabel="Confirm cancel"
        pendingLabel="Confirming..."
        destructive
      />
    );

    expect(screen.getByRole("button", { name: "Keep booking" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Confirming..." })).toBeDisabled();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Confirming..." }));
    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe("ToastNotice & Localized 404", () => {
  it("dismisses ToastNotice cleanly", async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    render(
      <ToastNotice
        tone="success"
        message="Updated locally"
        dismissLabel="Dismiss"
        onDismiss={onDismiss}
      />
    );
    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("renders localized Arabic and English 404 copy with correct home link", () => {
    const { rerender } = render(
      <LocaleProvider
        locale="ar"
        notFound={{
          title: arDictionary.common.notFoundTitle,
          body: arDictionary.common.notFoundBody,
          backHome: arDictionary.common.backHome,
        }}
      >
        <LocaleNotFound />
      </LocaleProvider>
    );
    expect(screen.getByRole("heading", { name: arDictionary.common.notFoundTitle })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: arDictionary.common.backHome })).toHaveAttribute("href", "/");

    rerender(
      <LocaleProvider
        locale="en"
        notFound={{
          title: enDictionary.common.notFoundTitle,
          body: enDictionary.common.notFoundBody,
          backHome: enDictionary.common.backHome,
        }}
      >
        <LocaleNotFound />
      </LocaleProvider>
    );
    expect(screen.getByRole("heading", { name: enDictionary.common.notFoundTitle })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: enDictionary.common.backHome })).toHaveAttribute("href", "/en");
  });
});
