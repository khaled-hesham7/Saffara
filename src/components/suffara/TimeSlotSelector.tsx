"use client";

import { useId } from "react";
import { twMerge } from "tailwind-merge";
import { formatCurrency, formatDate, formatTime } from "@/lib/format";
import type { Locale } from "@/i18n/config";
import { CheckIcon, ClockIcon } from "./Icons";
import { StatusBadge } from "./StatusBadge";

export type TimeSlotState = "available" | "unavailable" | "stale";

export interface TimeSlotItem {
  readonly id: string;
  readonly actualDate: string;
  readonly startClock: string;
  readonly endClock: string;
  readonly durationMinutes: number;
  readonly onlinePrice: number;
  readonly currency?: string;
  readonly state: TimeSlotState;
  readonly isOvernightRollover?: boolean;
  readonly reason?: string;
}

export interface TimeSlotSelectorLabels {
  readonly legend: string;
  readonly selectedLabel: string;
  readonly availableLabel: string;
  readonly unavailableLabel: string;
  readonly staleLabel: string;
  readonly overnightLabel: string;
  readonly durationUnit: string;
  readonly clearSelectionLabel: string;
  readonly onlinePriceLabel: string;
}

export interface TimeSlotSelectorProps {
  name: string;
  locale: Locale;
  slots: readonly TimeSlotItem[];
  selectedId: string | null;
  onSelect: (slotId: string | null) => void;
  labels: TimeSlotSelectorLabels;
  hint?: string;
  className?: string;
}

export function TimeSlotSelector({
  name,
  locale,
  slots,
  selectedId,
  onSelect,
  labels,
  hint,
  className,
}: TimeSlotSelectorProps) {
  const groupId = useId();
  const hintId = hint ? `${groupId}-hint` : undefined;

  return (
    <fieldset
      className={twMerge("flex flex-col gap-3", className)}
      aria-describedby={hintId}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <legend className="text-sm font-semibold text-[var(--sf-text)]">
          {labels.legend}
        </legend>
        {selectedId ? (
          <button
            type="button"
            onClick={() => onSelect(null)}
            className="min-h-[36px] rounded-[var(--sf-radius-control)] px-2.5 text-xs font-semibold text-[var(--sf-action)] underline underline-offset-4 hover:bg-[var(--sf-surface-selected)]"
          >
            {labels.clearSelectionLabel}
          </button>
        ) : null}
      </div>

      {hint ? (
        <p id={hintId} className="text-xs leading-[1.6] text-[var(--sf-text-secondary)]">
          {hint}
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {slots.map((slot) => {
          const isSelected = selectedId === slot.id;
          const isDisabled = slot.state !== "available";
          const inputId = `${groupId}-${slot.id}`;
          const startLabel = formatTime(slot.startClock, locale, "player");
          const endLabel = formatTime(slot.endClock, locale, "player");
          const dateLabel = formatDate(slot.actualDate, locale, {
            weekday: "short",
            day: "numeric",
            month: "short",
          });
          const priceLabel = formatCurrency(
            slot.onlinePrice,
            locale,
            slot.currency ?? "EGP"
          );

          return (
            <label
              key={slot.id}
              htmlFor={inputId}
              className={twMerge(
                "relative flex min-h-[44px] flex-col gap-2 rounded-[var(--sf-radius-control)] border p-3.5 transition-colors duration-[var(--sf-duration-select)]",
                isSelected && !isDisabled
                  ? "border-2 border-[var(--sf-action)] border-s-4 bg-[var(--sf-surface-selected)]"
                  : isDisabled
                  ? "cursor-not-allowed border-dashed border-[var(--sf-border-control)] bg-[var(--sf-canvas)] text-[var(--sf-text-secondary)]"
                  : "cursor-pointer border-[var(--sf-border-control)] bg-[var(--sf-surface)] hover:bg-[var(--sf-surface-selected)]"
              )}
            >
              <input
                id={inputId}
                type="radio"
                name={name}
                value={slot.id}
                checked={isSelected}
                disabled={isDisabled}
                onChange={() => onSelect(slot.id)}
                className="sr-only peer"
              />
              <span className="pointer-events-none absolute inset-0 rounded-[var(--sf-radius-control)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--sf-focus)]" />

              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="inline-flex items-center gap-1.5 text-base font-semibold text-[var(--sf-text)]">
                    <ClockIcon className="h-4 w-4 shrink-0 text-[var(--sf-text-secondary)]" />
                    <span className="sf-bidi-isolate sf-tabular">
                      {startLabel} – {endLabel}
                    </span>
                  </span>
                  <span className="text-xs text-[var(--sf-text-secondary)]">
                    {dateLabel}
                    {" · "}
                    <span className="sf-tabular">
                      {slot.durationMinutes} {labels.durationUnit}
                    </span>
                  </span>
                </div>

                {isSelected && !isDisabled ? (
                  <StatusBadge
                    tone="selected"
                    label={labels.selectedLabel}
                    compact
                  />
                ) : slot.state === "stale" ? (
                  <StatusBadge
                    tone="deposit"
                    label={labels.staleLabel}
                    compact
                  />
                ) : slot.state === "unavailable" ? (
                  <StatusBadge
                    tone="locked"
                    label={labels.unavailableLabel}
                    compact
                  />
                ) : (
                  <StatusBadge
                    tone="available"
                    label={labels.availableLabel}
                    compact
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--sf-divider)] pt-2">
                <span className="text-xs text-[var(--sf-text-secondary)]">
                  {labels.onlinePriceLabel}:{" "}
                  <span className="sf-bidi-isolate sf-tabular font-semibold text-[var(--sf-text)]">
                    {priceLabel}
                  </span>
                </span>
                {slot.isOvernightRollover ? (
                  <span className="rounded-[var(--sf-radius-xs)] border border-[var(--sf-info)] bg-[var(--sf-surface)] px-2 py-0.5 text-xs font-semibold text-[var(--sf-info)]">
                    {labels.overnightLabel}
                  </span>
                ) : null}
                {isSelected && !isDisabled ? (
                  <CheckIcon className="h-4 w-4 text-[var(--sf-action)]" />
                ) : null}
              </div>

              {slot.reason ? (
                <p className="text-xs leading-[1.5] text-[var(--sf-text-secondary)]">
                  {slot.reason}
                </p>
              ) : null}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
