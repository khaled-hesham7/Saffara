"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { twMerge } from "tailwind-merge";
import {
  Button,
  EmptyState,
  ErrorState,
  InlineAlert,
  LoadingRegion,
  LockIcon,
  SelectField,
  Sheet,
  StatusBadge,
} from "@/components/suffara";
import type { OperatorActionVisibility } from "@/features/identity/access";
import { formatDate, formatTime } from "@/lib/format";
import { parseExactDecimalInput } from "@/lib/money";
import type { Locale } from "@/i18n/config";
import { ManualBookingEditor } from "./ManualBookingEditor";
import { getScheduleCopy } from "./schedule-copy";
import type {
  ConflictSimulationMode,
  ResolvedScheduleSlot,
  ScheduleDayPayload,
  SchedulePitchRef,
  ScheduleViewMode,
} from "./schedule-types";
import {
  addDaysToIsoDate,
  formatMinorCurrency,
  isSlotEligibleForManualBooking,
  resolveScheduleSlotsChronologically,
} from "./schedule-utils";
import {
  SlotDetailPanel,
  paymentToBadgeTone,
  statusToBadgeTone,
} from "./SlotDetailPanel";

export interface S10DayScheduleViewProps {
  locale: Locale;
  venueName: string;
  pitches: readonly SchedulePitchRef[];
  selectedPitchId: number;
  operatingDate: string;
  todayDate: string;
  dayPayload: ScheduleDayPayload | null;
  viewMode: ScheduleViewMode;
  conflictMode: ConflictSimulationMode;
  actionVisibility: OperatorActionVisibility;
  /** Changing identity closes any open draft/panel and clears notices even if both identities can book. */
  identityKey?: string;
  /** Incremented whenever the schedule refreshes (header Refresh or conflict recovery). */
  refreshVersion?: number;
  initialSelectedSlotId?: number | null;
  initialEditorOpen?: boolean;
  onSelectPitch: (pitchId: number) => void;
  onChangeDate: (nextDate: string) => void;
  onRefresh: () => void;
  onConflictConsumed?: () => void;
  onPriceAccepted?: (slotId: number, newPriceMinor: number) => void;
  onPanelOpenChange?: (isOpen: boolean) => void;
}

/**
 * Suffara S10 Day Schedule prototype view (Floodlights A + C table column discipline, D29 + D31).
 * Matches frontend-handoff/brand-review/Day-schedule.png structure using real accessible controls.
 */
export function S10DayScheduleView({
  locale,
  venueName,
  pitches,
  selectedPitchId,
  operatingDate,
  todayDate,
  dayPayload,
  viewMode,
  conflictMode,
  actionVisibility,
  identityKey = "default",
  refreshVersion = 0,
  initialSelectedSlotId = null,
  initialEditorOpen = false,
  onSelectPitch,
  onChangeDate,
  onRefresh,
  onConflictConsumed,
  onPriceAccepted,
  onPanelOpenChange,
}: S10DayScheduleViewProps) {
  const copy = getScheduleCopy(locale);
  const [selectedSlotId, setSelectedSlotId] = useState<number | null>(
    initialSelectedSlotId
  );
  const [editorSlotId, setEditorSlotId] = useState<number | null>(
    initialEditorOpen ? initialSelectedSlotId : null
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [seenIdentityKey, setSeenIdentityKey] = useState(identityKey);
  const [isNarrowDesktop, setIsNarrowDesktop] = useState(false);

  // Immediately isolate draft, selection, and notices whenever the acting identity changes
  if (identityKey !== seenIdentityKey) {
    setSeenIdentityKey(identityKey);
    setSelectedSlotId(null);
    setEditorSlotId(null);
    setNotice(null);
  }

  const desktopActionRefs = useRef<Map<number, HTMLButtonElement | null>>(new Map());
  const mobileActionRefs = useRef<Map<number, HTMLButtonElement | null>>(new Map());
  const desktopAsideRef = useRef<HTMLElement | null>(null);
  const lastInvokingSlotRef = useRef<number | null>(null);
  const skipNextDetailFocusRef = useRef(false);

  // Switch panel to overlay Sheet below 1360px so 1280px 7-column Arabic table is never squeezed
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1359px)");
    const sync = () => setIsNarrowDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const isMobileOrTabletViewport = () =>
    typeof window !== "undefined" &&
    window.matchMedia("(max-width: 1359px)").matches;

  const pitch =
    pitches.find((p) => p.id === selectedPitchId) ?? pitches[0];

  const resolvedSlots =
    dayPayload && viewMode !== "empty" && viewMode !== "loading"
      ? resolveScheduleSlotsChronologically(
          dayPayload.slots,
          operatingDate,
          pitch.openingTime,
          pitch.closingTime
        )
      : [];

  const hasUnresolvedHours = resolvedSlots.some(
    (s) => s.unresolvedReason !== null
  );

  const scheduleWritable = viewMode === "normal";
  const selectedSlot =
    resolvedSlots.find((s) => s.id === selectedSlotId) ?? null;
  const rawEditorSlot =
    resolvedSlots.find((s) => s.id === editorSlotId) ?? null;

  // Immediately withhold/close booking editor when permissions drop, schedule becomes non-normal,
  // or the slot becomes ineligible — zero retained sensitive draft!
  const editorSlot =
    scheduleWritable &&
    actionVisibility.canManualBook &&
    rawEditorSlot &&
    isSlotEligibleForManualBooking(rawEditorSlot)
      ? rawEditorSlot
      : null;

  useEffect(() => {
    if (editorSlotId !== null && editorSlot === null) {
      queueMicrotask(() => {
        setEditorSlotId(null);
        setNotice(null);
      });
    }
  }, [editorSlotId, editorSlot]);

  // Move keyboard focus into desktop adjacent aside when opening details directly so Escape works immediately
  useEffect(() => {
    if (isNarrowDesktop || !selectedSlot || editorSlot) {
      return;
    }
    if (skipNextDetailFocusRef.current) {
      skipNextDetailFocusRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      desktopAsideRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isNarrowDesktop, selectedSlot, editorSlot]);

  const restoreFocusToSlot = (slotId: number | null) => {
    if (slotId === null) {
      return;
    }
    window.setTimeout(() => {
      const targetMap = isMobileOrTabletViewport()
        ? mobileActionRefs.current
        : desktopActionRefs.current;
      targetMap.get(slotId)?.focus();
    }, 0);
  };

  const openDetails = (slot: ResolvedScheduleSlot) => {
    lastInvokingSlotRef.current = slot.id;
    setIsNarrowDesktop(isMobileOrTabletViewport());
    setSelectedSlotId(slot.id);
    setEditorSlotId(null);
    setNotice(null);
    onPanelOpenChange?.(true);
  };

  const openBookingEditor = (slot: ResolvedScheduleSlot) => {
    if (!scheduleWritable || !actionVisibility.canManualBook || !isSlotEligibleForManualBooking(slot)) {
      return;
    }
    lastInvokingSlotRef.current = slot.id;
    setIsNarrowDesktop(isMobileOrTabletViewport());
    setSelectedSlotId(slot.id);
    setEditorSlotId(slot.id);
    setNotice(null);
    onPanelOpenChange?.(true);
  };

  const closePanels = () => {
    const target = lastInvokingSlotRef.current;
    setEditorSlotId(null);
    setSelectedSlotId(null);
    onPanelOpenChange?.(false);
    restoreFocusToSlot(target);
  };

  const closeEditorBackToDetails = () => {
    const target = lastInvokingSlotRef.current;
    if (!isNarrowDesktop) {
      skipNextDetailFocusRef.current = true;
    }
    setEditorSlotId(null);
    if (isNarrowDesktop) {
      setSelectedSlotId(null);
      onPanelOpenChange?.(false);
    }
    restoreFocusToSlot(target);
  };

  const formatSlotPrice = (raw: string | number | null | undefined) => {
    if (raw === null || raw === undefined || raw === "") {
      return copy.unavailableValue;
    }
    const parsed = parseExactDecimalInput(String(raw), { maxDecimals: 2 });
    return parsed.status === "valid"
      ? formatMinorCurrency(parsed.minorUnits, locale)
      : copy.unavailableValue;
  };

  const getCustomerDisplay = (slot: ResolvedScheduleSlot) => {
    if (slot.raw.is_recurring) {
      if (!actionVisibility.hasRecurringAccess) {
        return { text: copy.restrictedField, restricted: true, isRecurring: true };
      }
      return {
        text: slot.raw.recurring?.customer_name || copy.unavailableValue,
        restricted: false,
        isRecurring: true,
      };
    }
    if (slot.raw.booking) {
      if (!actionVisibility.canViewBookings) {
        return { text: copy.restrictedField, restricted: true, isRecurring: false };
      }
      return {
        text: slot.raw.booking.customer_name || copy.unavailableValue,
        restricted: false,
        isRecurring: false,
      };
    }
    return { text: copy.emptyDash, restricted: false, isRecurring: false };
  };

  const getPrimaryActionLabel = (slot: ResolvedScheduleSlot) => {
    if (actionVisibility.canManualBook && isSlotEligibleForManualBooking(slot)) {
      return copy.actionBook;
    }
    if (slot.raw.is_recurring && actionVisibility.hasRecurringAccess) {
      return copy.actionViewSeries;
    }
    return copy.actionDetails;
  };

  const getAccessibleActionName = (
    slot: ResolvedScheduleSlot,
    verb: string
  ) => {
    const dateText = slot.actualDate
      ? formatDate(slot.actualDate, locale, {
          weekday: "long",
          day: "numeric",
          month: "short",
          numberingSystem: "latn",
        })
      : copy.unavailableValue;
    const startText = formatTime(slot.raw.start_time, locale, "staff");
    const endText = formatTime(slot.raw.end_time, locale, "staff");
    return `${verb} — ${pitch.name} — ${dateText} — ${startText}–${endText}`;
  };

  const panelIsOpen = Boolean(editorSlot || selectedSlot);

  const formattedOperatingDate = formatDate(operatingDate, locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    numberingSystem: "latn",
  });

  const activeSidePanelContent = editorSlot ? (
    <ManualBookingEditor
      key={`editor-${identityKey}-${editorSlot.id}-${pitch.id}-${operatingDate}`}
      locale={locale}
      copy={copy}
      venueName={venueName}
      pitch={pitch}
      slot={editorSlot}
      conflictMode={conflictMode}
      refreshVersion={refreshVersion}
      canSubmit={
        scheduleWritable &&
        actionVisibility.canManualBook &&
        isSlotEligibleForManualBooking(editorSlot)
      }
      autoFocusFirstField={!isNarrowDesktop}
      hideHeader={isNarrowDesktop}
      onCancel={closeEditorBackToDetails}
      onRefreshSchedule={() => {
        onRefresh();
        setNotice(
          locale === "ar"
            ? "تم تحديث بيانات الجدول التجريبي."
            : "Demo schedule refreshed."
        );
      }}
      onConflictConsumed={onConflictConsumed}
      onPriceAccepted={onPriceAccepted}
      onDraftValidated={(msg) => setNotice(msg)}
    />
  ) : selectedSlot ? (
    <SlotDetailPanel
      locale={locale}
      copy={copy}
      pitch={pitch}
      slot={selectedSlot}
      actionVisibility={actionVisibility}
      scheduleWritable={scheduleWritable}
      hideHeader={isNarrowDesktop}
      onStartBooking={() => openBookingEditor(selectedSlot)}
      onClose={closePanels}
      onPreviewNotice={(msg) => setNotice(msg)}
    />
  ) : null;

  return (
    <div className="space-y-4">
      {/* Screen Header & Controls */}
      <div className="rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-[var(--sf-text)] sm:text-2xl">
                {venueName} / {pitch.name}
              </h1>
              <span className="rounded-[var(--sf-radius-xs)] border border-[var(--sf-warning)] bg-[var(--sf-canvas)] px-2 py-0.5 text-[11px] font-semibold text-[var(--sf-warning)]">
                {copy.prototypeNoticeShort}
              </span>
            </div>
            <p className="text-xs text-[var(--sf-text-secondary)] sm:text-sm">
              {copy.operatingDateLabel}:{" "}
              <strong className="text-[var(--sf-action)]">
                {formattedOperatingDate}
              </strong>
              {pitch.openingTime && pitch.closingTime ? (
                <>
                  {" · "}
                  {copy.operatingHoursPrefix}:{" "}
                  <bdi dir="ltr" className="sf-tabular inline-block font-semibold">
                    {formatTime(pitch.openingTime, locale, "staff")}–
                    {formatTime(pitch.closingTime, locale, "staff")}
                  </bdi>
                </>
              ) : null}
            </p>
          </div>

          <Button variant="outline" onClick={onRefresh}>
            {copy.refreshLabel}
          </Button>
        </div>

        {/* Pitch & Operating Date Controls */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,18rem)_1fr] md:items-end">
          <SelectField
            label={copy.pitchLabel}
            value={String(pitch.id)}
            onChange={(e) => {
              const nextId = Number(e.target.value);
              setSelectedSlotId(null);
              setEditorSlotId(null);
              onSelectPitch(nextId);
            }}
            options={pitches.map((p) => ({
              value: String(p.id),
              label: p.name,
            }))}
          />

          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[10.5rem] flex-1 sm:flex-none">
              <label
                htmlFor="s10-operating-date"
                className="mb-1 block text-xs font-semibold text-[var(--sf-text)]"
              >
                {copy.operatingDateLabel}
              </label>
              <input
                id="s10-operating-date"
                type="date"
                value={operatingDate}
                onChange={(e) => {
                  if (e.target.value) {
                    setSelectedSlotId(null);
                    setEditorSlotId(null);
                    onChangeDate(e.target.value);
                  }
                }}
                className="sf-touch-target w-full rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-3 text-sm font-semibold text-[var(--sf-text)]"
              />
            </div>

            <div className="grid w-full grid-cols-3 gap-1.5 sm:w-auto sm:flex sm:flex-nowrap">
              <Button
                variant="outline"
                fullWidth
                className="px-2 text-xs sm:px-3 sm:text-sm whitespace-nowrap"
                onClick={() => {
                  setSelectedSlotId(null);
                  setEditorSlotId(null);
                  onChangeDate(addDaysToIsoDate(operatingDate, -1));
                }}
              >
                {copy.prevDayLabel}
              </Button>
              <Button
                variant={operatingDate === todayDate ? "primary" : "outline"}
                fullWidth
                className="px-2 text-xs sm:px-3 sm:text-sm whitespace-nowrap"
                onClick={() => {
                  setSelectedSlotId(null);
                  setEditorSlotId(null);
                  onChangeDate(todayDate);
                }}
              >
                {copy.todayLabel}
              </Button>
              <Button
                variant="outline"
                fullWidth
                className="px-2 text-xs sm:px-3 sm:text-sm whitespace-nowrap"
                onClick={() => {
                  setSelectedSlotId(null);
                  setEditorSlotId(null);
                  onChangeDate(addDaysToIsoDate(operatingDate, 1));
                }}
              >
                {copy.nextDayLabel}
              </Button>
            </div>
          </div>
        </div>

        {/* Availability Summary Strip (booked value strictly gated by reports.financial_view) */}
        {dayPayload && viewMode !== "loading" && viewMode !== "error" ? (
          <div className="space-y-1.5 border-t border-[var(--sf-divider)] pt-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              <StatChip label={copy.statsTotal} value={dayPayload.stats.total_slots} />
              <StatChip
                label={copy.statsAvailable}
                value={dayPayload.stats.available_slots}
                tone="success"
              />
              <StatChip label={copy.statsBooked} value={dayPayload.stats.booked_slots} />
              <StatChip
                label={copy.statsRecurring}
                value={dayPayload.stats.recurring_slots}
                tone="info"
              />
              <StatChip
                label={copy.statsBlocked}
                value={dayPayload.stats.blocked_slots}
                tone="muted"
              />
              {actionVisibility.canViewFinancials ? (
                <div
                  className="rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-3 py-2"
                  title={copy.statsBookedValueHint}
                >
                  <span className="block text-[11px] font-medium text-[var(--sf-text-secondary)]">
                    {copy.statsBookedValue}
                  </span>
                  <span className="sf-bidi-isolate sf-tabular block text-sm font-bold text-[var(--sf-text)]">
                    {dayPayload.stats.day_revenue !== null
                      ? formatMinorCurrency(
                          Math.round(dayPayload.stats.day_revenue * 100),
                          locale
                        )
                      : copy.unavailableValue}
                  </span>
                </div>
              ) : (
                <div className="rounded-[var(--sf-radius-control)] border border-dashed border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-3 py-2">
                  <span className="block text-[11px] font-medium text-[var(--sf-text-secondary)]">
                    {copy.statsBookedValue}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--sf-text-secondary)]">
                    <LockIcon className="h-3 w-3 shrink-0" />
                    {copy.restrictedField}
                  </span>
                </div>
              )}
            </div>
            <p className="text-[11px] text-[var(--sf-text-secondary)]">
              {copy.statsOverlapNote}
              {actionVisibility.canViewFinancials
                ? ` · ${copy.statsBookedValueHint}`
                : ""}
            </p>
          </div>
        ) : null}
      </div>

      {/* Notices & State Alerts */}
      {notice ? (
        <InlineAlert
          tone="info"
          title={notice}
        />
      ) : null}

      {viewMode === "stale" ? (
        <InlineAlert
          tone="warning"
          title={copy.viewStaleTitle}
          description={copy.viewStaleBody}
        />
      ) : null}

      {hasUnresolvedHours ? (
        <InlineAlert
          tone="warning"
          title={copy.unresolvedHoursTitle}
          description={copy.unresolvedHoursBody}
        />
      ) : null}

      {/* Main Schedule Body + Adjacent Wide-Desktop Inspector */}
      <div
        className={twMerge(
          "grid grid-cols-1 gap-3 items-start",
          panelIsOpen && !isNarrowDesktop ? "xl:grid-cols-[minmax(0,1fr)_19.5rem]" : ""
        )}
      >
        <div className="min-w-0 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] overflow-hidden">
          {viewMode === "loading" ? (
            <div className="p-6">
              <LoadingRegion label={copy.viewLoadingLabel} />
            </div>
          ) : viewMode === "error" ? (
            <div className="p-6">
              <ErrorState
                title={copy.viewErrorTitle}
                description={copy.viewErrorBody}
                retryLabel={copy.viewRetryLabel}
                onRetry={onRefresh}
              />
            </div>
          ) : viewMode === "empty" || resolvedSlots.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title={copy.viewEmptyTitle}
                description={copy.viewEmptyBody}
                actionLabel={copy.todayLabel}
                onAction={() => onChangeDate(todayDate)}
              />
            </div>
          ) : (
            <>
              {/* Desktop Operational Table (Floodlights A + C column discipline) */}
              <div className="hidden xl:block overflow-x-auto">
                <table className="w-full border-collapse text-start text-xs">
                  <caption className="sr-only">{copy.tableCaption}</caption>
                  <thead>
                    <tr className="h-11 border-b border-[var(--sf-divider)] bg-[var(--sf-surface-selected)] text-xs font-semibold text-[var(--sf-text)]">
                      <th scope="col" className="w-[96px] ps-3 pe-1.5 text-start whitespace-nowrap">
                        {copy.colTime}
                      </th>
                      <th scope="col" className="w-[98px] px-1.5 text-start whitespace-nowrap">
                        {copy.colActualDate}
                      </th>
                      <th scope="col" className="w-[108px] px-1.5 text-start whitespace-nowrap">
                        {copy.colStatus}
                      </th>
                      <th scope="col" className="min-w-[104px] px-1.5 text-start">
                        {copy.colCustomer}
                      </th>
                      <th scope="col" className="w-[74px] px-1.5 text-end whitespace-nowrap">
                        {copy.colManualPrice}
                      </th>
                      <th scope="col" className="w-[96px] px-1.5 text-start whitespace-nowrap">
                        {copy.colPayment}
                      </th>
                      <th scope="col" className="w-[88px] ps-1.5 pe-3 text-end whitespace-nowrap">
                        {copy.colAction}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {resolvedSlots.map((slot) => {
                      const isSelected = selectedSlotId === slot.id;
                      const startLabel = formatTime(slot.raw.start_time, locale, "staff");
                      const endLabel = formatTime(slot.raw.end_time, locale, "staff");
                      const actualDateShort = slot.actualDate
                        ? formatDate(slot.actualDate, locale, {
                            weekday: "short",
                            day: "numeric",
                            month: "short",
                            numberingSystem: "latn",
                          })
                        : copy.unavailableValue;
                      const endDateShort = slot.endActualDate
                        ? formatDate(slot.endActualDate, locale, {
                            weekday: "short",
                            day: "numeric",
                            numberingSystem: "latn",
                          })
                        : null;
                      const sepDateFull = slot.actualDate
                        ? formatDate(slot.actualDate, locale, {
                            weekday: "long",
                            day: "numeric",
                            month: "long",
                            numberingSystem: "latn",
                          })
                        : null;

                      const customer = getCustomerDisplay(slot);
                      const canBook =
                        actionVisibility.canManualBook &&
                        isSlotEligibleForManualBooking(slot);
                      const actionVerb = getPrimaryActionLabel(slot);

                      return (
                        <Fragment key={slot.id}>
                          {slot.startsNewCalendarDay && sepDateFull ? (
                            <tr className="bg-[var(--sf-canvas)] border-y border-[var(--sf-divider)]">
                              <td
                                colSpan={7}
                                className="px-3 py-2 text-xs font-bold text-[var(--sf-action)]"
                              >
                                {sepDateFull} / {copy.midnightSeparatorPrefix}
                              </td>
                            </tr>
                          ) : null}

                          <tr
                            data-slot-id={slot.id}
                            className={twMerge(
                              "min-h-[60px] border-b border-[var(--sf-divider)] transition-colors duration-[var(--sf-duration-select)]",
                              isSelected
                                ? "bg-[var(--sf-surface-selected)] shadow-[inset_4px_0_0_var(--sf-action)] rtl:shadow-[inset_-4px_0_0_var(--sf-action)]"
                                : "hover:bg-[var(--sf-canvas)]"
                            )}
                          >
                            <th
                              scope="row"
                              className="ps-3 pe-1.5 py-2.5 text-start font-normal align-middle whitespace-nowrap"
                            >
                              <bdi dir="ltr" className="sf-tabular block text-[13px] font-bold text-[var(--sf-text)]">
                                {startLabel}–{endLabel}
                              </bdi>
                              {slot.endsOnNextCalendarDay && endDateShort ? (
                                <span className="mt-0.5 block text-[11px] text-[var(--sf-text-secondary)]">
                                  {copy.endDatePrefix} {endDateShort}
                                </span>
                              ) : null}
                            </th>

                            <td className="px-1.5 py-2.5 text-xs font-medium text-[var(--sf-text)] align-middle whitespace-nowrap">
                              {actualDateShort}
                            </td>

                            <td className="px-1.5 py-2.5 align-middle">
                              <div className="flex flex-col items-start gap-1">
                                <StatusBadge
                                  tone={statusToBadgeTone(slot.raw.status)}
                                  label={copy.statusLabels[slot.raw.status]}
                                  compact
                                  className="px-1.5 py-0.5 text-[11px]"
                                />
                                {slot.raw.is_locked ? (
                                  <StatusBadge
                                    tone="locked"
                                    label={copy.lockedMarker}
                                    compact
                                    className="px-1.5 py-0.5 text-[11px]"
                                  />
                                ) : null}
                              </div>
                            </td>

                            <td className="px-1.5 py-2.5 text-xs align-middle">
                              {customer.restricted ? (
                                <div className="space-y-0.5">
                                  <span className="inline-flex items-center gap-1 text-[var(--sf-text-secondary)]">
                                    <LockIcon className="h-3.5 w-3.5 shrink-0" />
                                    <span>{customer.text}</span>
                                  </span>
                                  {customer.isRecurring ? (
                                    <span className="block text-[11px] font-semibold text-[var(--sf-info)]">
                                      {copy.recurringMarker}
                                    </span>
                                  ) : null}
                                </div>
                              ) : (
                                <div className="space-y-0.5">
                                  <span className="block font-medium text-[var(--sf-text)] leading-snug">
                                    {customer.text}
                                  </span>
                                  {customer.isRecurring ? (
                                    <span className="inline-block text-[11px] font-semibold text-[var(--sf-info)]">
                                      {copy.recurringMarker}
                                    </span>
                                  ) : null}
                                </div>
                              )}
                            </td>

                            <td className="px-1.5 py-2.5 text-end align-middle whitespace-nowrap">
                              <span className="sf-bidi-isolate sf-tabular block text-[13px] font-semibold text-[var(--sf-text)]">
                                {formatSlotPrice(slot.raw.manual_price)}
                              </span>
                              <span className="block text-[11px] text-[var(--sf-text-secondary)]">
                                {copy.channelManualLabel}
                              </span>
                            </td>

                            <td className="px-1.5 py-2.5 align-middle">
                              {slot.raw.booking && !actionVisibility.canViewBookings ? (
                                <span className="inline-flex items-center gap-1 text-[11px] text-[var(--sf-text-secondary)]">
                                  <LockIcon className="h-3.5 w-3.5 shrink-0" />
                                  {copy.restrictedField}
                                </span>
                              ) : slot.paymentState === "none" ? (
                                <span className="text-xs text-[var(--sf-text-secondary)]">
                                  {copy.emptyDash}
                                </span>
                              ) : (
                                <StatusBadge
                                  tone={paymentToBadgeTone(slot.paymentState)}
                                  label={copy.paymentLabels[slot.paymentState]}
                                  compact
                                  className="px-1.5 py-0.5 text-[11px]"
                                />
                              )}
                            </td>

                            <td className="ps-1.5 pe-3 py-2.5 text-end align-middle">
                              <Button
                                ref={(el) => {
                                  desktopActionRefs.current.set(slot.id, el);
                                }}
                                variant={canBook ? "primary" : "outline"}
                                disabled={canBook && !scheduleWritable}
                                aria-label={getAccessibleActionName(slot, actionVerb)}
                                className="min-h-[44px] whitespace-nowrap px-2.5 text-xs sm:text-xs"
                                onClick={() =>
                                  canBook
                                    ? openBookingEditor(slot)
                                    : openDetails(slot)
                                }
                              >
                                {actionVerb}
                              </Button>
                            </td>
                          </tr>
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile & Tablet Ordered Compact Card List (matches Day-schedule.png phone study) */}
              <ul className="divide-y divide-[var(--sf-divider)] xl:hidden">
                {resolvedSlots.map((slot) => {
                  const isSelected = selectedSlotId === slot.id;
                  const startLabel = formatTime(slot.raw.start_time, locale, "staff");
                  const endLabel = formatTime(slot.raw.end_time, locale, "staff");
                  const actualDateShort = slot.actualDate
                    ? formatDate(slot.actualDate, locale, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        numberingSystem: "latn",
                      })
                    : copy.unavailableValue;
                  const sepDateFull = slot.actualDate
                    ? formatDate(slot.actualDate, locale, {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                        numberingSystem: "latn",
                      })
                    : null;
                  const customer = getCustomerDisplay(slot);
                  const canBook =
                    actionVisibility.canManualBook &&
                    isSlotEligibleForManualBooking(slot);
                  const actionVerb = getPrimaryActionLabel(slot);

                  return (
                    <Fragment key={slot.id}>
                      {slot.startsNewCalendarDay && sepDateFull ? (
                        <li className="bg-[var(--sf-canvas)] px-4 py-2.5 text-xs font-bold text-[var(--sf-action)]">
                          <div>{sepDateFull}</div>
                          <div className="text-[11px] font-medium text-[var(--sf-text-secondary)]">
                            {copy.midnightSeparatorPrefix}
                          </div>
                        </li>
                      ) : null}

                      <li
                        data-slot-id={slot.id}
                        className={twMerge(
                          "space-y-2.5 p-4",
                          isSelected
                            ? "bg-[var(--sf-surface-selected)] shadow-[inset_4px_0_0_var(--sf-action)] rtl:shadow-[inset_-4px_0_0_var(--sf-action)]"
                            : ""
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <bdi dir="ltr" className="sf-tabular block text-base font-bold text-[var(--sf-text)]">
                              {startLabel}–{endLabel}
                            </bdi>
                            <span className="block text-xs text-[var(--sf-text-secondary)]">
                              {actualDateShort}
                            </span>
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            <StatusBadge
                              tone={statusToBadgeTone(slot.raw.status)}
                              label={copy.statusLabels[slot.raw.status]}
                              compact
                            />
                            {slot.raw.is_locked ? (
                              <StatusBadge
                                tone="locked"
                                label={copy.lockedMarker}
                                compact
                              />
                            ) : null}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="min-w-0 space-y-0.5">
                            {customer.restricted ? (
                              <>
                                <span className="inline-flex items-center gap-1 text-[var(--sf-text-secondary)]">
                                  <LockIcon className="h-3.5 w-3.5 shrink-0" />
                                  {customer.text}
                                </span>
                                {customer.isRecurring ? (
                                  <span className="block text-[11px] font-semibold text-[var(--sf-info)]">
                                    {copy.recurringMarker}
                                  </span>
                                ) : null}
                              </>
                            ) : (
                              <>
                                <span className="font-semibold text-[var(--sf-text)]">
                                  {customer.text}
                                </span>
                                {customer.isRecurring ? (
                                  <span className="block text-[11px] font-semibold text-[var(--sf-info)]">
                                    {copy.recurringMarker}
                                  </span>
                                ) : null}
                              </>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {slot.paymentState !== "none" &&
                            (!slot.raw.booking || actionVisibility.canViewBookings) ? (
                              <StatusBadge
                                tone={paymentToBadgeTone(slot.paymentState)}
                                label={copy.paymentLabels[slot.paymentState]}
                                compact
                              />
                            ) : null}
                            <span className="sf-bidi-isolate sf-tabular text-sm font-bold text-[var(--sf-text)]">
                              {formatSlotPrice(slot.raw.manual_price)}
                            </span>
                          </div>
                        </div>

                        <Button
                          ref={(el) => {
                            mobileActionRefs.current.set(slot.id, el);
                          }}
                          variant={canBook ? "primary" : "outline"}
                          fullWidth
                          disabled={canBook && !scheduleWritable}
                          aria-label={getAccessibleActionName(slot, actionVerb)}
                          onClick={() =>
                            canBook ? openBookingEditor(slot) : openDetails(slot)
                          }
                        >
                          {actionVerb}
                        </Button>
                      </li>
                    </Fragment>
                  );
                })}
              </ul>

              <p className="border-t border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-4 py-2.5 text-xs text-[var(--sf-text-secondary)]">
                {copy.manualPriceFootnote}
              </p>
            </>
          )}
        </div>

        {/* Wide Desktop Adjacent Side Panel (>=1360px) */}
        {panelIsOpen && !isNarrowDesktop ? (
          <aside
            ref={desktopAsideRef}
            tabIndex={-1}
            aria-label={editorSlot ? copy.editorTitle : copy.detailTitle}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                if (editorSlot) {
                  closeEditorBackToDetails();
                } else {
                  closePanels();
                }
              }
            }}
            className="sticky top-4 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-4 outline-none"
            style={{ boxShadow: "var(--sf-shadow-nav)" }}
          >
            {activeSidePanelContent}
          </aside>
        ) : null}
      </div>

      {/* Compact Viewport (<1360px) Full-Height Accessible Sheet */}
      {isNarrowDesktop ? (
        <Sheet
          isOpen={panelIsOpen}
          onClose={closePanels}
          side="end"
          title={editorSlot ? copy.editorTitle : copy.detailTitle}
          closeLabel={copy.detailCloseLabel}
        >
          {activeSidePanelContent}
        </Sheet>
      ) : null}
    </div>
  );
}

function StatChip({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: number;
  tone?: "default" | "success" | "info" | "muted";
}) {
  const valueClass =
    tone === "success"
      ? "text-[var(--sf-success)]"
      : tone === "info"
      ? "text-[var(--sf-info)]"
      : tone === "muted"
      ? "text-[var(--sf-text-secondary)]"
      : "text-[var(--sf-text)]";

  return (
    <div className="flex flex-col justify-between rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-3 py-2">
      <span className="block text-[11px] font-medium text-[var(--sf-text-secondary)]">
        {label}
      </span>
      <span className={twMerge("sf-tabular mt-1 block text-base font-bold", valueClass)}>
        {value}
      </span>
    </div>
  );
}
