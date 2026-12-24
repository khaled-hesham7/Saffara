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
  ToastNotice,
} from "@/components/suffara";
import {
  getFictionalS04Slots,
  getShowcaseCopy,
} from "@/components/showcase/showcase-copy";
import { LocaleProvider } from "@/i18n/LocaleContext";
import { arDictionary } from "@/i18n/messages/ar";
import { enDictionary } from "@/i18n/messages/en";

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

describe("Fields & ChoiceGroup", () => {
  it("links validation errors and normalizes Arabic-Indic digits on phone/money inputs", async () => {
    const user = userEvent.setup();
    const onPhone = vi.fn();
    const onMoney = vi.fn();

    render(
      <div>
        <TextField
          label="Customer name"
          error="Name is required."
          defaultValue=""
        />
        <PhoneField
          label="Phone"
          defaultValue=""
          onNormalizedChange={onPhone}
        />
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

    const phoneInput = screen.getByLabelText("Phone");
    await user.type(phoneInput, "٠١٠");
    expect(onPhone).toHaveBeenLastCalledWith("010");

    const moneyInput = screen.getByLabelText("Deposit");
    await user.type(moneyInput, "١٠٠");
    expect(onMoney).toHaveBeenLastCalledWith("100");
    expect(moneyInput).toHaveAttribute("dir", "ltr");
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

    const table = screen.getByRole("table", { name: "Thursday Shift" });
    expect(table).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Time" })).toBeInTheDocument();
    expect(screen.getByRole("rowheader", { name: "01:00" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Thursday Shift" })).toBeInTheDocument();
  });
});

describe("Sheet & ConfirmDialog focus management", () => {
  it("traps focus inside Sheet, closes on Escape, and restores focus to trigger", async () => {
    const user = userEvent.setup();
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Open sheet
          </button>
          <Sheet
            isOpen={open}
            onClose={() => setOpen(false)}
            title="Details"
            closeLabel="Close dialog"
            footer={<button type="button">Done</button>}
          >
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

    const closeBtn = screen.getByRole("button", { name: "Close dialog" });
    const doneBtn = screen.getByRole("button", { name: "Done" });
    await waitFor(() => expect(closeBtn).toHaveFocus());

    // Tab wraps from last focusable element back to first
    doneBtn.focus();
    await user.tab();
    expect(closeBtn).toHaveFocus();

    // Escape closes and restores focus to trigger
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("ConfirmDialog focuses safe Cancel button initially and closes cleanly", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            Cancel booking
          </button>
          <ConfirmDialog
            isOpen={open}
            onCancel={() => setOpen(false)}
            onConfirm={onConfirm}
            title="Confirm cancellation"
            itemName="Pitch 1 · 01:00"
            effectDescription="Simulation only."
            cancelLabel="Keep booking"
            confirmLabel="Confirm cancel"
            destructive
          />
        </div>
      );
    }

    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Cancel booking" });
    await user.click(trigger);

    const dialog = screen.getByRole("alertdialog", { name: "Confirm cancellation" });
    expect(dialog).toBeInTheDocument();
    const cancelBtn = screen.getByRole("button", { name: "Keep booking" });
    await waitFor(() => expect(cancelBtn).toHaveFocus());

    await user.click(cancelBtn);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(trigger).toHaveFocus();
  });
});

describe("S04CallSummary guest flow", () => {
  it("shows D29 overnight date, handles stale simulation, clears selection, and never confirms booking", async () => {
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

    // Pre-selected overnight Friday 01:00 slot shows D29 badge and fictional warning
    expect(screen.getByText(/Fictional data/i)).toBeInTheDocument();
    expect(screen.getByText(/After midnight \(D29\)/i)).toBeInTheDocument();

    // Unavailable slot cannot be selected
    const unavailableRadio = screen.getByRole("radio", {
      name: /12:00 AM\s*–\s*1:00 AM/i,
    });
    expect(unavailableRadio).toBeDisabled();

    // Simulate stale selection
    await user.click(screen.getByRole("button", { name: /Simulate stale slot/i }));
    expect(screen.getByText(/Selection needs refresh/i)).toBeInTheDocument();

    // Restore and clear selection
    await user.click(screen.getByRole("button", { name: /Restore slots/i }));
    await user.click(screen.getByRole("button", { name: /Clear selection/i }));
    expect(screen.getByText(/No time selected/i)).toBeInTheDocument();

    // Call CTA shows simulation notice — never a booking confirmation
    await user.click(screen.getByRole("button", { name: /Call to confirm time and price/i }));
    expect(screen.getByText(/Simulation only/i)).toBeInTheDocument();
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
