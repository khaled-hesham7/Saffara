"use client";

import { useState } from "react";
import {
  Button,
  ConfirmDialog,
  InlineAlert,
  LockIcon,
  StatusBadge,
  type StatusTone,
} from "@/components/suffara";
import type { OperatorActionVisibility } from "@/features/identity/access";
import { formatDate, formatPhoneDisplay, formatTime } from "@/lib/format";
import type { Locale } from "@/i18n/config";
import type { ScheduleCopy } from "./schedule-copy";
import type {
  ResolvedScheduleSlot,
  SchedulePitchRef,
  SlotAvailabilityStatus,
} from "./schedule-types";
import {
  formatMinorCurrency,
  isSlotEligibleForManualBooking,
} from "./schedule-utils";

export function statusToBadgeTone(status: SlotAvailabilityStatus): StatusTone {
  switch (status) {
    case "available":
      return "available";
    case "booked":
      return "booked";
    case "blocked_online":
      return "deposit";
    case "blocked_manual":
    case "blocked_all":
      return "locked";
    case "expired":
      return "unknown";
    case "unknown":
      return "unknown";
  }
}

export function paymentToBadgeTone(
  state: ResolvedScheduleSlot["paymentState"]
): StatusTone {
  switch (state) {
    case "paid":
      return "available";
    case "deposit":
      return "deposit";
    case "unpaid":
      return "cancelled";
    case "unknown":
      return "unknown";
    case "none":
      return "unknown";
  }
}

export interface SlotDetailPanelProps {
  locale: Locale;
  copy: ScheduleCopy;
  pitch: SchedulePitchRef;
  slot: ResolvedScheduleSlot;
  actionVisibility: OperatorActionVisibility;
  /** False when schedule is stale/loading/error/empty so write actions stay disabled. */
  scheduleWritable?: boolean;
  onStartBooking: () => void;
  onClose?: () => void;
  onPreviewNotice: (message: string) => void;
  hideHeader?: boolean;
}

export function SlotDetailPanel({
  locale,
  copy,
  pitch,
  slot,
  actionVisibility,
  scheduleWritable = true,
  onStartBooking,
  onClose,
  onPreviewNotice,
  hideHeader = false,
}: SlotDetailPanelProps) {
  const [cancelOpen, setCancelOpen] = useState(false);

  const canBookNow =
    scheduleWritable &&
    actionVisibility.canManualBook &&
    isSlotEligibleForManualBooking(slot);
  const canSeeBooking = actionVisibility.canViewBookings;
  const canSeeRecurring = actionVisibility.hasRecurringAccess;

  const startLabel = formatTime(slot.raw.start_time, locale, "staff");
  const endLabel = formatTime(slot.raw.end_time, locale, "staff");
  const actualDateLabel = slot.actualDate
    ? formatDate(slot.actualDate, locale, {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        numberingSystem: "latn",
      })
    : copy.unavailableValue;
  const endActualDateLabel =
    slot.endsOnNextCalendarDay && slot.endActualDate
      ? formatDate(slot.endActualDate, locale, {
          weekday: "long",
          day: "numeric",
          month: "long",
          numberingSystem: "latn",
        })
      : null;
  const operatingDateLabel = formatDate(slot.operatingDate, locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    numberingSystem: "latn",
  });

  const manualPriceText =
    slot.raw.manual_price === null || slot.raw.manual_price === undefined
      ? copy.unavailableValue
      : formatMinorCurrency(
          Math.round(Number(slot.raw.manual_price) * 100),
          locale
        );
  const onlinePriceText =
    slot.raw.online_price === null || slot.raw.online_price === undefined
      ? copy.unavailableValue
      : formatMinorCurrency(
          Math.round(Number(slot.raw.online_price) * 100),
          locale
        );

  return (
    <div className="flex flex-col gap-4">
      {!hideHeader ? (
        <div className="flex items-start justify-between gap-2 border-b border-[var(--sf-divider)] pb-3">
          <div className="min-w-0 space-y-1">
            <h3 className="text-base font-bold text-[var(--sf-text)]">
              {copy.detailTitle}
            </h3>
            <p className="text-xs font-medium text-[var(--sf-text-secondary)]">
              {pitch.name}
            </p>
          </div>
          {onClose ? (
            <Button
              variant="quiet"
              className="shrink-0 whitespace-nowrap px-2.5 text-xs"
              onClick={onClose}
            >
              {copy.detailCloseLabel}
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Time & Dual Dates */}
      <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-3 text-xs">
        <div>
          <dt className="text-[var(--sf-text-secondary)]">{copy.colTime}</dt>
          <dd className="mt-0.5 text-sm font-bold text-[var(--sf-text)]">
            <bdi dir="ltr" className="sf-tabular inline-block">
              {startLabel}–{endLabel}
            </bdi>
          </dd>
        </div>
        <div>
          <dt className="text-[var(--sf-text-secondary)]">{copy.detailDuration}</dt>
          <dd className="sf-tabular mt-0.5 text-sm font-semibold text-[var(--sf-text)]">
            {slot.durationMinutes ?? copy.unavailableValue}{" "}
            {slot.durationMinutes ? copy.detailMinutesUnit : ""}
          </dd>
        </div>
        <div className="col-span-2 border-t border-[var(--sf-divider)] pt-2">
          <dt className="text-[var(--sf-text-secondary)]">{copy.detailActualDate}</dt>
          <dd className="mt-0.5 font-semibold text-[var(--sf-text)]">
            {actualDateLabel}
            {endActualDateLabel ? (
              <span className="mt-0.5 block text-[11px] font-medium text-[var(--sf-text-secondary)]">
                {copy.endDatePrefix}: {endActualDateLabel}
              </span>
            ) : null}
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="text-[var(--sf-text-secondary)]">{copy.detailOperatingDate}</dt>
          <dd className="mt-0.5 font-semibold text-[var(--sf-text)]">
            {operatingDateLabel}
          </dd>
        </div>
      </dl>

      {/* Independent Status Badges */}
      <div className="flex flex-wrap gap-2">
        <StatusBadge
          tone={statusToBadgeTone(slot.raw.status)}
          label={copy.statusLabels[slot.raw.status]}
          compact
        />
        {slot.raw.is_locked ? (
          <StatusBadge tone="locked" label={copy.lockedMarker} compact />
        ) : null}
        {slot.raw.is_recurring ? (
          <StatusBadge tone="recurring" label={copy.recurringMarker} compact />
        ) : null}
        {slot.paymentState !== "none" && (!slot.raw.booking || canSeeBooking) ? (
          <StatusBadge
            tone={paymentToBadgeTone(slot.paymentState)}
            label={copy.paymentLabels[slot.paymentState]}
            compact
          />
        ) : null}
      </div>

      {/* Pricing */}
      <div className="grid grid-cols-2 gap-3 rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] p-3 text-xs">
        <div>
          <span className="block text-[var(--sf-text-secondary)]">
            {copy.colManualPrice}
          </span>
          <span className="sf-bidi-isolate sf-tabular mt-0.5 block text-sm font-bold text-[var(--sf-text)]">
            {manualPriceText}
          </span>
        </div>
        <div>
          <span className="block text-[var(--sf-text-secondary)]">
            {copy.channelOnlineLabel}
          </span>
          <span className="sf-bidi-isolate sf-tabular mt-0.5 block text-sm font-semibold text-[var(--sf-text-secondary)]">
            {onlinePriceText}
          </span>
        </div>
      </div>

      {/* Explanations for restricted / locked / blocked / expired slots */}
      {slot.raw.is_locked ? (
        <InlineAlert tone="warning" title={copy.detailLockedExplanation} />
      ) : null}
      {slot.raw.status === "blocked_online" ? (
        <InlineAlert tone="info" title={copy.detailBlockedReasonOnline} />
      ) : null}
      {slot.raw.status === "blocked_manual" ? (
        <InlineAlert tone="warning" title={copy.detailBlockedReasonManual} />
      ) : null}
      {slot.raw.status === "blocked_all" ? (
        <InlineAlert tone="warning" title={copy.detailBlockedReasonAll} />
      ) : null}
      {slot.raw.status === "expired" ? (
        <InlineAlert tone="info" title={copy.detailExpiredExplanation} />
      ) : null}

      {/* Booking Details (strictly gated by bookings.view) */}
      {slot.raw.booking ? (
        canSeeBooking ? (
          <div className="space-y-2 rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--sf-text-secondary)]">
                {copy.detailBookingCode}
              </span>
              <span className="sf-bidi-isolate font-mono font-semibold text-[var(--sf-text)]">
                {slot.raw.booking.booking_code ?? copy.unavailableValue}
              </span>
            </div>
            <div className="flex items-start justify-between gap-2">
              <span className="text-[var(--sf-text-secondary)]">
                {copy.detailCustomer}
              </span>
              <span className="text-end font-semibold text-[var(--sf-text)]">
                {slot.raw.booking.customer_name || copy.unavailableValue}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[var(--sf-text-secondary)]">
                {copy.detailPhone}
              </span>
              <span className="sf-bidi-isolate font-medium text-[var(--sf-text)]" dir="ltr">
                {formatPhoneDisplay(slot.raw.booking.customer_phone) ??
                  copy.unavailableValue}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 border-t border-[var(--sf-divider)] pt-2">
              <div>
                <span className="block text-[var(--sf-text-secondary)]">
                  {copy.detailPaid}
                </span>
                <span className="sf-bidi-isolate sf-tabular font-bold text-[var(--sf-success)]">
                  {formatMinorCurrency(slot.paidMinorUnits, locale)}
                </span>
              </div>
              <div>
                <span className="block text-[var(--sf-text-secondary)]">
                  {copy.detailRemaining}
                </span>
                <span className="sf-bidi-isolate sf-tabular font-bold text-[var(--sf-text)]">
                  {formatMinorCurrency(slot.remainingMinorUnits, locale)}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <InlineAlert
            tone="info"
            title={copy.restrictedField}
            description={
              locale === "ar"
                ? "عرض بيانات العميل والمبالغ يتطلب صلاحية عرض الحجوزات."
                : "Viewing customer details and payment amounts requires booking view permission."
            }
          />
        )
      ) : null}

      {/* Weekly series details (gated by recurring.view) */}
      {slot.raw.is_recurring && slot.raw.recurring ? (
        canSeeRecurring ? (
          <div className="space-y-1.5 rounded-[var(--sf-radius-control)] border border-[var(--sf-info)] bg-[var(--sf-canvas)] p-3 text-xs">
            <p className="font-semibold text-[var(--sf-info)]">
              {copy.detailWeeklySeriesTitle}
            </p>
            <p className="font-semibold text-[var(--sf-text)]">
              {slot.raw.recurring.customer_name || copy.unavailableValue}
            </p>
            <p className="sf-bidi-isolate text-[var(--sf-text-secondary)]" dir="ltr">
              {formatPhoneDisplay(slot.raw.recurring.customer_phone) ??
                copy.unavailableValue}
            </p>
          </div>
        ) : (
          <InlineAlert
            tone="info"
            title={copy.restrictedField}
            description={
              locale === "ar"
                ? "تفاصيل الحجز الأسبوعي تتطلب صلاحية عرض الحجوزات الأسبوعية."
                : "Weekly reservation details require recurring schedule view permission."
            }
          />
        )
      ) : null}

      {/* Contextual Actions */}
      <div className="flex flex-col gap-2 border-t border-[var(--sf-divider)] pt-3">
        {canBookNow ? (
          <Button variant="primary" fullWidth onClick={onStartBooking}>
            {copy.actionBook}
          </Button>
        ) : actionVisibility.canManualBook &&
          !isSlotEligibleForManualBooking(slot) ? (
          <p className="inline-flex items-center gap-1.5 text-xs text-[var(--sf-text-secondary)]">
            <LockIcon className="h-3.5 w-3.5 shrink-0" />
            <span>
              {locale === "ar"
                ? "الحجز اليدوي غير متاح لهذه الفترة حالياً."
                : "Manual booking is unavailable for this slot."}
            </span>
          </p>
        ) : null}

        {slot.raw.booking && actionVisibility.canCancelBooking ? (
          <Button
            variant="outline"
            fullWidth
            disabled={!scheduleWritable}
            disabledReason={!scheduleWritable ? copy.viewStaleBody : undefined}
            onClick={() => setCancelOpen(true)}
          >
            {copy.actionCancelBooking}
          </Button>
        ) : null}

        {actionVisibility.canToggleSlot &&
        slot.raw.status !== "booked" &&
        slot.raw.status !== "expired" ? (
          <Button
            variant="outline"
            fullWidth
            disabled={!scheduleWritable}
            disabledReason={!scheduleWritable ? copy.viewStaleBody : undefined}
            onClick={() =>
              onPreviewNotice(
                locale === "ar"
                  ? "معاينة فقط: لم يتم تعديل حالة الإغلاق على الخادم."
                  : "Preview only: slot block state was not changed on a server."
              )
            }
          >
            {copy.actionToggleBlock}
          </Button>
        ) : null}

        <p className="text-[11px] leading-relaxed text-[var(--sf-text-secondary)]">
          {copy.detailNoWriteNote}
        </p>
      </div>

      <ConfirmDialog
        isOpen={cancelOpen}
        onCancel={() => setCancelOpen(false)}
        title={copy.cancelDialogTitle}
        itemName={`${pitch.name} · ${actualDateLabel} · ${startLabel}–${endLabel}`}
        effectDescription={copy.cancelDialogBody}
        confirmLabel={copy.cancelDialogConfirm}
        cancelLabel={copy.cancelDialogKeep}
        destructive
        onConfirm={() => {
          setCancelOpen(false);
          onPreviewNotice(
            locale === "ar"
              ? "تمت معاينة رسالة إلغاء الحجز محلياً فقط (لم يُلغَ أي حجز فعلي)."
              : "Cancellation flow previewed locally only (no real booking was cancelled)."
          );
        }}
      />
    </div>
  );
}
