"use client";

import { useState } from "react";
import { twMerge } from "tailwind-merge";
import { formatCurrency, formatDate, formatPhoneDisplay, formatTime } from "@/lib/format";
import type { Locale } from "@/i18n/config";
import { Button } from "./Button";
import { InlineAlert } from "./Feedback";
import { ArrowForwardIcon, CalendarIcon, ClockIcon, PhoneIcon } from "./Icons";
import { StatusBadge } from "./StatusBadge";
import { CopyControl } from "./TextLink";
import {
  TimeSlotSelector,
  type TimeSlotItem,
  type TimeSlotSelectorLabels,
} from "./TimeSlotSelector";

export interface S04CallSummaryLabels {
  readonly fictionalBanner: string;
  readonly heading: string;
  readonly pitchLabel: string;
  readonly operatingShiftNote: string;
  readonly selectedHeading: string;
  readonly noSelectionTitle: string;
  readonly noSelectionBody: string;
  readonly staleTitle: string;
  readonly staleBody: string;
  readonly dateLabel: string;
  readonly timeLabel: string;
  readonly durationLabel: string;
  readonly onlinePriceLabel: string;
  readonly callCtaLabel: string;
  readonly callDemoNotice: string;
  readonly callDisclaimer: string;
  readonly phoneFallbackLabel: string;
  readonly copyPhoneLabel: string;
  readonly copiedPhoneLabel: string;
  readonly copyFailedLabel: string;
  readonly simulateStaleLabel: string;
  readonly restoreSlotsLabel: string;
  readonly overnightBadge: string;
  readonly selector: TimeSlotSelectorLabels;
}

export interface S04CallSummaryProps {
  locale: Locale;
  pitchName: string;
  operatingDate: string;
  fictionalPhone: string;
  slots: readonly TimeSlotItem[];
  labels: S04CallSummaryLabels;
  className?: string;
}

/**
 * M02 isolated demonstration of the S04 guest time selection & call summary component.
 * Uses fictional data ONLY. Clicking Call never dials a real venue, never reserves,
 * never books, and never simulates a completed transaction (D05).
 */
export function S04CallSummary({
  locale,
  pitchName,
  operatingDate,
  fictionalPhone,
  slots,
  labels,
  className,
}: S04CallSummaryProps) {
  const [selectedId, setSelectedId] = useState<string | null>(
    slots.find((s) => s.isOvernightRollover && s.state === "available")?.id ??
      slots.find((s) => s.state === "available")?.id ??
      null
  );
  const [isStaleDemo, setIsStaleDemo] = useState(false);
  const [demoCallClicked, setDemoCallClicked] = useState(false);

  const effectiveSlots: TimeSlotItem[] = isStaleDemo
    ? slots.map((slot) =>
        slot.id === selectedId ? { ...slot, state: "stale" } : slot
      )
    : [...slots];

  const selectedSlot =
    effectiveSlots.find((s) => s.id === selectedId) ?? null;
  const formattedPhone = formatPhoneDisplay(fictionalPhone) ?? fictionalPhone;

  return (
    <div
      className={twMerge(
        "space-y-5 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-5 sm:p-6",
        className
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="inline-flex rounded-[var(--sf-radius-xs)] border border-[var(--sf-warning)] bg-[var(--sf-canvas)] px-2.5 py-0.5 text-xs font-semibold text-[var(--sf-warning)]">
            {labels.fictionalBanner}
          </p>
          <h3 className="text-xl font-semibold text-[var(--sf-text)]">
            {labels.heading}
          </h3>
          <p className="text-sm text-[var(--sf-text-secondary)]">
            {labels.pitchLabel}: <span className="font-semibold text-[var(--sf-text)]">{pitchName}</span>
            {" · "}
            {labels.operatingShiftNote}:{" "}
            <span className="sf-bidi-isolate sf-tabular font-semibold text-[var(--sf-text)]">
              {operatingDate}
            </span>
          </p>
        </div>

        <Button
          variant="outline"
          onClick={() => {
            setIsStaleDemo((prev) => !prev);
            setDemoCallClicked(false);
          }}
        >
          {isStaleDemo ? labels.restoreSlotsLabel : labels.simulateStaleLabel}
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <TimeSlotSelector
            name="s04-demo-slot"
            locale={locale}
            slots={effectiveSlots}
            selectedId={selectedId}
            onSelect={(id) => {
              setSelectedId(id);
              setDemoCallClicked(false);
              if (isStaleDemo && id !== null) {
                setIsStaleDemo(false);
              }
            }}
            labels={labels.selector}
          />
        </div>

        <aside
          aria-labelledby="s04-summary-title"
          className="flex flex-col gap-4 rounded-[var(--sf-radius-panel)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] p-4 lg:col-span-5"
        >
          <h4
            id="s04-summary-title"
            className="text-base font-semibold text-[var(--sf-text)]"
          >
            {labels.selectedHeading}
          </h4>

          {!selectedSlot ? (
            <InlineAlert
              tone="info"
              title={labels.noSelectionTitle}
              description={labels.noSelectionBody}
            />
          ) : selectedSlot.state === "stale" ? (
            <InlineAlert
              tone="warning"
              title={labels.staleTitle}
              description={labels.staleBody}
            />
          ) : (
            <dl className="grid grid-cols-1 gap-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sf-divider)] pb-2">
                <dt className="inline-flex items-center gap-1.5 text-[var(--sf-text-secondary)]">
                  <CalendarIcon className="h-4 w-4" />
                  <span>{labels.dateLabel}</span>
                </dt>
                <dd className="flex flex-wrap items-center gap-2 font-semibold text-[var(--sf-text)]">
                  <span>
                    {formatDate(selectedSlot.actualDate, locale, {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                    })}
                  </span>
                  {selectedSlot.isOvernightRollover ? (
                    <StatusBadge tone="recurring" label={labels.overnightBadge} compact />
                  ) : null}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sf-divider)] pb-2">
                <dt className="inline-flex items-center gap-1.5 text-[var(--sf-text-secondary)]">
                  <ClockIcon className="h-4 w-4" />
                  <span>{labels.timeLabel}</span>
                </dt>
                <dd className="sf-bidi-isolate sf-tabular font-semibold text-[var(--sf-text)]">
                  {formatTime(selectedSlot.startClock, locale, "player")} –{" "}
                  {formatTime(selectedSlot.endClock, locale, "player")}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sf-divider)] pb-2">
                <dt className="text-[var(--sf-text-secondary)]">{labels.durationLabel}</dt>
                <dd className="sf-tabular font-semibold text-[var(--sf-text)]">
                  {selectedSlot.durationMinutes} {labels.selector.durationUnit}
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <dt className="text-[var(--sf-text-secondary)]">{labels.onlinePriceLabel}</dt>
                <dd className="sf-bidi-isolate sf-tabular text-lg font-bold text-[var(--sf-text)]">
                  {formatCurrency(selectedSlot.onlinePrice, locale, selectedSlot.currency ?? "EGP")}
                </dd>
              </div>
            </dl>
          )}

          <Button
            variant="secondary"
            size="lg"
            fullWidth
            leadingIcon={<PhoneIcon className="h-5 w-5" />}
            trailingIcon={<ArrowForwardIcon className="h-5 w-5 text-[var(--sf-accent)]" />}
            onClick={() => setDemoCallClicked(true)}
          >
            {labels.callCtaLabel}
          </Button>

          {demoCallClicked ? (
            <InlineAlert tone="info" title={labels.callDemoNotice} />
          ) : null}

          <div className="space-y-2 border-t border-[var(--sf-divider)] pt-3">
            <p className="text-xs font-medium text-[var(--sf-text-secondary)]">
              {labels.phoneFallbackLabel}
            </p>
            <CopyControl
              value={formattedPhone}
              displayValue={formattedPhone}
              label={labels.copyPhoneLabel}
              copiedLabel={labels.copiedPhoneLabel}
              failedLabel={labels.copyFailedLabel}
            />
          </div>

          <p className="text-xs leading-[1.6] text-[var(--sf-text-secondary)]">
            {labels.callDisclaimer}
          </p>
        </aside>
      </div>
    </div>
  );
}
