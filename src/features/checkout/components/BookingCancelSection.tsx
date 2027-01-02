"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button, ConfirmDialog, InlineAlert } from "@/components/suffara";
import { cancelBookingAction } from "@/actions/checkout/cancel-booking-action";
import { formatCurrency, formatDate, formatTime } from "@/lib/format";
import type { Locale } from "@/i18n/config";
import {
  classifyBookingPayments,
  type PlayerBooking,
} from "../adapters/booking-adapter";
import {
  getBookingFirstStartTiming,
  resolveBookingPeriodDates,
  type BookingPitchSchedule,
} from "../booking-dates";
import { getCancelCopy } from "../cancel-copy";
import {
  buildCancelBookingSnapshot,
  doesCancelSnapshotMatchBooking,
  hasCompletedCashPayment,
  MAX_CANCEL_REASON_LENGTH,
  normalizeCancelReason,
  type CancelBookingSnapshot,
} from "../cancel-types";
import type {
  CancelBookingActionResult,
  CancelBookingInput,
} from "../server/cancel-booking-core";

export interface BookingCancelSectionProps {
  locale: Locale;
  booking: PlayerBooking;
  pitchSchedule: BookingPitchSchedule | null;
  referenceNowMs: number | null;
  /** Live server-anchored clock getter invoked synchronously on open/confirm. */
  getNowMs?: () => number | null;
  isRefreshingStatus: boolean;
  onRefreshStatus: () => void | Promise<void>;
  onBookingUpdated: (booking: PlayerBooking) => void;
  onSessionChanged: () => void;
  /** Notify parent clock when an open/confirm check detects boundary rollover. */
  onClockSync?: () => void;
  /** Optional injection strictly for automated component tests. */
  cancelActionOverride?: (
    input: CancelBookingInput
  ) => Promise<CancelBookingActionResult>;
}

type CancelNotice =
  | { readonly kind: "cancelled" }
  | { readonly kind: "already_cancelled" }
  | { readonly kind: "cash_restricted" }
  | { readonly kind: "review_changed" }
  | { readonly kind: "started" }
  | { readonly kind: "ambiguous" }
  | { readonly kind: "error"; readonly message: string }
  | null;

export function BookingCancelSection({
  locale,
  booking,
  pitchSchedule,
  referenceNowMs,
  getNowMs,
  isRefreshingStatus,
  onRefreshStatus,
  onBookingUpdated,
  onSessionChanged,
  onClockSync,
  cancelActionOverride,
}: BookingCancelSectionProps) {
  const copy = getCancelCopy(locale);
  const reasonId = useId();
  const reasonHintId = useId();
  const reasonErrorId = useId();

  const [isOpen, setIsOpen] = useState(false);
  // P4b-C: Bind every open confirmation dialog strictly to the terms shown when opened.
  const [reviewedSnapshot, setReviewedSnapshot] = useState<CancelBookingSnapshot | null>(null);
  // Strictly in-memory only — never in URL, localStorage, sessionStorage, or telemetry.
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [notice, setNotice] = useState<CancelNotice>(null);

  const inFlightRef = useRef(false);
  const attemptRef = useRef(0);
  const mountedRef = useRef(true);
  const reasonRef = useRef<HTMLTextAreaElement | null>(null);
  const reviewedSnapshotRef = useRef<CancelBookingSnapshot | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      attemptRef.current += 1;
    };
  }, []);

  // Immediately close dialog, wipe reason, and invalidate pending requests on cross-tab auth changes
  useEffect(() => {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
      return;
    }
    const ch = new BroadcastChannel("suffara_auth_events");
    ch.onmessage = (evt) => {
      if (evt?.data?.type === "signed_out" || evt?.data?.type === "signed_in") {
        attemptRef.current += 1;
        inFlightRef.current = false;
        reviewedSnapshotRef.current = null;
        setReviewedSnapshot(null);
        setIsOpen(false);
        setReason("");
        setReasonError(null);
        setIsCancelling(false);
        setNotice(null);
      }
    };
    return () => {
      ch.close();
    };
  }, []);

  const isStatusEligible =
    booking.status === "pending_payment" || booking.status === "confirmed";
  const cashRestricted =
    hasCompletedCashPayment(booking) || notice?.kind === "cash_restricted";
  const timing = isStatusEligible
    ? getBookingFirstStartTiming(booking, pitchSchedule, referenceNowMs)
    : { status: "started" as const, startMs: 0 };

  const classified = classifyBookingPayments(booking.payments);
  const hasPendingTransfer =
    classified.activeNonCashClaim?.status === "pending";

  const showAmbiguous =
    notice?.kind === "ambiguous" && booking.status !== "cancelled";
  const showCancelledNotice =
    notice?.kind === "cancelled" || notice?.kind === "already_cancelled";

  // Show cancel button only for eligible, non-cash, upcoming bookings with no unresolved cancel attempt
  const canOpenCancel =
    isStatusEligible &&
    !cashRestricted &&
    timing.status === "upcoming" &&
    !showAmbiguous;

  // P4b-B / P4b-C / P4b-D: Derive dialog validity synchronously on render so stale terms,
  // started bookings, cash restrictions, or cancellations retire immediately on the same frame.
  const dialogSnapshotMatches =
    reviewedSnapshot !== null && doesCancelSnapshotMatchBooking(reviewedSnapshot, booking);
  const dialogStaleDueToChange =
    isOpen && !isCancelling && reviewedSnapshot !== null && !dialogSnapshotMatches;
  const dialogStaleDueToStart =
    isOpen && !isCancelling && isStatusEligible && !cashRestricted && timing.status === "started";
  const dialogInvalidated =
    isOpen && !isCancelling && (!dialogSnapshotMatches || !canOpenCancel);
  const effectiveIsOpen = isOpen && (isCancelling || (canOpenCancel && dialogSnapshotMatches));

  // Clear stored reason/snapshot and persist the retirement explanation once an open dialog invalidates.
  useEffect(() => {
    if (!dialogInvalidated) {
      return;
    }
    const retiredNotice: CancelNotice =
      booking.status === "cancelled"
        ? null
        : cashRestricted
        ? { kind: "cash_restricted" }
        : timing.status === "started" && isStatusEligible
        ? { kind: "started" }
        : dialogStaleDueToChange
        ? { kind: "review_changed" }
        : null;
    const timer = window.setTimeout(() => {
      if (!mountedRef.current) return;
      reviewedSnapshotRef.current = null;
      setReviewedSnapshot(null);
      setIsOpen(false);
      setReason("");
      setReasonError(null);
      if (retiredNotice !== null) {
        setNotice(retiredNotice);
      } else if (booking.status === "cancelled") {
        setNotice((prev) =>
          prev?.kind === "cancelled" || prev?.kind === "already_cancelled" ? prev : null
        );
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    booking.status,
    cashRestricted,
    dialogInvalidated,
    dialogStaleDueToChange,
    isStatusEligible,
    timing.status,
  ]);

  const dates = resolveBookingPeriodDates(booking, pitchSchedule);
  const pitchDisplay =
    booking.venue.name &&
    booking.pitch.name &&
    !booking.pitch.name.includes(booking.venue.name)
      ? `${booking.pitch.name} · ${booking.venue.name}`
      : booking.pitch.name ?? booking.venue.name ?? booking.bookingCode;

  const dateLine = dates.startActualDate
    ? `${formatDate(dates.startActualDate, locale, {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
        numberingSystem: "latn",
      })}${
        dates.endActualDate && dates.endActualDate !== dates.startActualDate
          ? ` (${copy.endsNextDayPrefix} ${formatDate(dates.endActualDate, locale, {
              weekday: "short",
              day: "numeric",
              month: "short",
              numberingSystem: "latn",
            })})`
          : ""
      }`
    : copy.unverifiedDateLabel;

  const timeLine =
    booking.slot.startTime && booking.slot.endTime
      ? `${formatTime(booking.slot.startTime, locale, "player")} – ${formatTime(
          booking.slot.endTime,
          locale,
          "player"
        )} · ${booking.durationMinutes} ${copy.minutesUnit}`
      : `${booking.durationMinutes} ${copy.minutesUnit}`;

  const retireOpenDialog = (nextNotice: CancelNotice) => {
    reviewedSnapshotRef.current = null;
    setReviewedSnapshot(null);
    setIsOpen(false);
    setReason("");
    setReasonError(null);
    if (nextNotice !== null) {
      setNotice(nextNotice);
    }
  };

  const handleClose = () => {
    if (inFlightRef.current) return;
    reviewedSnapshotRef.current = null;
    setReviewedSnapshot(null);
    setIsOpen(false);
    setReason("");
    setReasonError(null);
  };

  const handleOpen = () => {
    const liveNow = getNowMs ? getNowMs() : referenceNowMs;
    const liveTiming = getBookingFirstStartTiming(booking, pitchSchedule, liveNow);
    if (liveTiming.status !== "upcoming") {
      onClockSync?.();
      if (liveTiming.status === "started") {
        setNotice({ kind: "started" });
      }
      return;
    }
    const snapshot = buildCancelBookingSnapshot(booking);
    reviewedSnapshotRef.current = snapshot;
    setReviewedSnapshot(snapshot);
    setReasonError(null);
    setNotice(null);
    setIsOpen(true);
  };

  const handleConfirm = async () => {
    if (inFlightRef.current || !canOpenCancel) return;

    // P4b-C: Confirm strictly against the snapshot captured when the dialog opened.
    const openedSnapshot = reviewedSnapshotRef.current;
    if (!openedSnapshot || !doesCancelSnapshotMatchBooking(openedSnapshot, booking)) {
      retireOpenDialog({ kind: "review_changed" });
      return;
    }

    // P4b-B: Re-check live server-anchored start instant immediately before confirming.
    const liveNow = getNowMs ? getNowMs() : referenceNowMs;
    const liveTiming = getBookingFirstStartTiming(booking, pitchSchedule, liveNow);
    if (liveTiming.status !== "upcoming") {
      onClockSync?.();
      retireOpenDialog(liveTiming.status === "started" ? { kind: "started" } : null);
      return;
    }

    setReasonError(null);

    const check = normalizeCancelReason(reason);
    if (!check.ok) {
      setReasonError(
        check.reason === "too_long"
          ? copy.validationReasonTooLong
          : copy.validationReasonInvalid
      );
      reasonRef.current?.focus();
      return;
    }

    const attemptId = ++attemptRef.current;
    inFlightRef.current = true;
    setIsCancelling(true);
    setNotice(null);

    const actionFn = cancelActionOverride ?? cancelBookingAction;
    try {
      const res = await actionFn({
        locale,
        bookingId: booking.id,
        reason: check.value,
        confirmed: true,
        reviewedSnapshot: openedSnapshot,
      });

      if (!mountedRef.current || attemptRef.current !== attemptId) {
        return;
      }

      if (res.status === "cancelled" || res.status === "already_cancelled") {
        retireOpenDialog({ kind: res.status });
        onBookingUpdated(res.booking);
        return;
      }

      if (res.status === "cash_restricted") {
        retireOpenDialog({ kind: "cash_restricted" });
        onBookingUpdated(res.booking);
        return;
      }

      if (res.status === "review_changed") {
        retireOpenDialog({ kind: "review_changed" });
        onBookingUpdated(res.booking);
        return;
      }

      if (res.status === "not_eligible") {
        retireOpenDialog({ kind: "error", message: copy.errorMessages.conflict });
        onBookingUpdated(res.booking);
        return;
      }

      if (res.status === "ambiguous") {
        retireOpenDialog({ kind: "ambiguous" });
        if (res.booking) {
          onBookingUpdated(res.booking);
        }
        return;
      }

      if (res.status === "error") {
        if (res.code === "unauthorized" || res.code === "forbidden") {
          retireOpenDialog(null);
          onSessionChanged();
          return;
        }
        reviewedSnapshotRef.current = null;
        setReviewedSnapshot(null);
        setIsOpen(false);
        setNotice({ kind: "error", message: copy.errorMessages[res.code] });
      }
    } catch {
      if (!mountedRef.current || attemptRef.current !== attemptId) {
        return;
      }
      retireOpenDialog({ kind: "ambiguous" });
    } finally {
      if (attemptRef.current === attemptId) {
        inFlightRef.current = false;
        setIsCancelling(false);
      }
    }
  };

  const showStartedNotice =
    booking.status !== "cancelled" &&
    (notice?.kind === "started" || dialogStaleDueToStart);
  const showReviewChangedNotice =
    booking.status !== "cancelled" &&
    (notice?.kind === "review_changed" || dialogStaleDueToChange);

  if (
    !showCancelledNotice &&
    !showAmbiguous &&
    !cashRestricted &&
    !canOpenCancel &&
    !showStartedNotice &&
    !showReviewChangedNotice &&
    !(isStatusEligible && timing.status === "unknown") &&
    notice?.kind !== "error"
  ) {
    return null;
  }

  return (
    <section className="space-y-3">
      {showCancelledNotice ? (
        <InlineAlert
          tone="info"
          title={
            notice?.kind === "already_cancelled"
              ? copy.alreadyCancelledNotice
              : copy.cancelledSuccessTitle
          }
          description={
            notice?.kind === "cancelled" ? copy.cancelledSuccessBody : undefined
          }
        />
      ) : null}

      {showReviewChangedNotice ? (
        <InlineAlert
          tone="warning"
          title={copy.reviewChangedTitle}
          description={copy.reviewChangedBody}
        />
      ) : null}

      {showStartedNotice ? (
        <InlineAlert
          tone="warning"
          title={copy.startedNoticeTitle}
          description={copy.startedNoticeBody}
        />
      ) : null}

      {showAmbiguous ? (
        <div className="space-y-2.5">
          <InlineAlert
            tone="warning"
            title={copy.ambiguousTitle}
            description={copy.ambiguousBody}
          />
          <Button
            type="button"
            variant="outline"
            isPending={isRefreshingStatus}
            onClick={() => void onRefreshStatus()}
          >
            {copy.checkStatusCta}
          </Button>
        </div>
      ) : null}

      {notice?.kind === "error" ? (
        <InlineAlert
          tone="danger"
          title={copy.errorTitle}
          description={notice.message}
        />
      ) : null}

      {isStatusEligible && cashRestricted ? (
        <InlineAlert
          tone="warning"
          title={copy.cashRestrictedTitle}
          description={copy.cashRestrictedBody}
        />
      ) : isStatusEligible && timing.status === "unknown" && !showAmbiguous ? (
        <InlineAlert
          tone="info"
          title={copy.timingUnknownTitle}
          description={copy.timingUnknownBody}
        />
      ) : null}

      {canOpenCancel ? (
        <div>
          <Button
            type="button"
            variant="outline"
            onClick={handleOpen}
            className="border-[var(--sf-danger)]/45 text-[var(--sf-danger)] hover:bg-[var(--sf-danger)]/10"
          >
            {copy.openCancelCta}
          </Button>
        </div>
      ) : null}

      <ConfirmDialog
        isOpen={effectiveIsOpen}
        onCancel={handleClose}
        onConfirm={() => void handleConfirm()}
        title={copy.dialogTitle}
        itemName={pitchDisplay}
        effectDescription={copy.effectDescription}
        cancelLabel={copy.keepBookingCta}
        confirmLabel={copy.confirmCancelCta}
        destructive
        isPending={isCancelling}
        pendingLabel={copy.cancellingLabel}
      >
        <div className="space-y-3 pt-1">
          <dl className="grid grid-cols-1 gap-2 rounded-[0.75rem] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-[var(--sf-text-secondary)]">{copy.summaryCodeLabel}</dt>
              <dd className="sf-tabular break-all font-mono font-bold text-[var(--sf-text)]">
                <bdi dir="ltr">{booking.bookingCode}</bdi>
              </dd>
            </div>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <dt className="text-[var(--sf-text-secondary)]">{copy.summaryDatesLabel}</dt>
              <dd className="flex flex-col gap-0.5 text-end font-semibold leading-relaxed text-[var(--sf-text)]">
                <span className="block">{dateLine}</span>
                <bdi className="sf-tabular block text-[11px] leading-relaxed text-[var(--sf-text-secondary)]">
                  {timeLine}
                </bdi>
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-[var(--sf-text-secondary)]">{copy.summaryPeriodsLabel}</dt>
              <dd className="font-bold text-[var(--sf-text)]">
                {copy.formatPeriodsCount(booking.periodCount)}
              </dd>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <dt className="text-[var(--sf-text-secondary)]">{copy.summaryPaidLabel}</dt>
              <dd className="sf-tabular font-bold text-[var(--sf-text)]">
                <bdi>
                  {formatCurrency(
                    Number(booking.paidAmount),
                    locale,
                    booking.currency,
                    booking.precision
                  )}
                </bdi>
              </dd>
            </div>
          </dl>

          <p className="text-xs font-semibold text-[var(--sf-danger)]">
            {copy.allPeriodsIrreversibleNote}
          </p>

          {hasPendingTransfer ? (
            <InlineAlert tone="warning" title={copy.pendingTransferWarning} />
          ) : null}

          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={reasonId}
                className="text-xs font-bold text-[var(--sf-text)]"
              >
                {copy.reasonLabel}
              </label>
              <span className="sf-tabular text-[11px] text-[var(--sf-text-secondary)]">
                {copy.reasonCounter(reason.length, MAX_CANCEL_REASON_LENGTH)}
              </span>
            </div>
            <textarea
              ref={reasonRef}
              id={reasonId}
              name="cancel_reason"
              rows={2}
              maxLength={MAX_CANCEL_REASON_LENGTH}
              disabled={isCancelling}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (reasonError) setReasonError(null);
              }}
              aria-invalid={reasonError ? true : undefined}
              aria-describedby={reasonError ? `${reasonHintId} ${reasonErrorId}` : reasonHintId}
              placeholder={copy.reasonPlaceholder}
              className="w-full rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-3 py-2 text-xs text-[var(--sf-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sf-action)]"
            />
            <p id={reasonHintId} className="text-[11px] text-[var(--sf-text-secondary)]">
              {copy.reasonHint(MAX_CANCEL_REASON_LENGTH)}
            </p>
            {reasonError ? (
              <p
                id={reasonErrorId}
                role="alert"
                className="text-xs font-semibold text-[var(--sf-danger)]"
              >
                {reasonError}
              </p>
            ) : null}
          </div>
        </div>
      </ConfirmDialog>
    </section>
  );
}
