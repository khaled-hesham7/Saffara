"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Button,
  CopyControl,
  InlineAlert,
  LoadingRegion,
} from "@/components/suffara";
import { MixedTitle } from "@/features/discovery/components/MixedTitle";
import { addDaysIso, localizePath } from "@/features/discovery/utils";
import {
  formatCurrency,
  formatDate,
  formatTime,
  resolveActualCalendarDate,
} from "@/lib/format";
import type { Locale } from "@/i18n/config";
import type { PlayerBooking } from "../adapters/booking-adapter";
import { formatFixedMinorUnits } from "../adapters/quote-adapter";
import { getCheckoutCopy } from "../checkout-copy";
import { fetchPlayerBookingClient } from "../client/booking-api";
import type { VerifiedTransferRecipient } from "../payment-types";
import type {
  SubmitPaymentActionResult,
  SubmitPaymentReferenceInput,
} from "../server/submit-payment-core";
import { BookingPaymentSection } from "./BookingPaymentSection";

export interface BookingPitchSchedule {
  readonly openingTime: string | null | undefined;
  readonly closingTime: string | null | undefined;
}

export interface BookingStatusClientProps {
  locale: Locale;
  initialBooking: PlayerBooking;
  priceMismatchNotice?: boolean;
  /** Verified pitch hours (A43) used under D29 to resolve standalone after-midnight dates. */
  pitchSchedule?: BookingPitchSchedule | null;
  /** Verified transfer recipients from the authoritative server source (empty at Laravel 1f2f1b3). */
  verifiedRecipients?: readonly VerifiedTransferRecipient[];
  /** Optional server-rendered timestamp snapshot ensuring deterministic SSR/hydration markup. */
  initialNowMs?: number;
  /** Optional clock override for deterministic unit tests. */
  nowMs?: () => number;
  /** Optional payment submit override strictly for automated component tests. */
  submitPaymentOverride?: (
    input: SubmitPaymentReferenceInput
  ) => Promise<SubmitPaymentActionResult>;
}

const subscribeNoop = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

function parseClockMinutes(clock: string | null): number | null {
  if (!clock) return null;
  const m = clock.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/**
 * Resolves actual calendar dates for booking periods using D29 when verified
 * pitch opening/closing hours are available.
 * - Never guesses that a standalone after-midnight slot starts on the operating date
 *   when operating hours are missing or ambiguous.
 * - Never shifts a regular 00:00-opening pitch by default.
 */
function resolveBookingPeriodDates(
  booking: PlayerBooking,
  pitchSchedule?: BookingPitchSchedule | null
): {
  readonly items: readonly {
    readonly id: number;
    readonly operatingDate: string;
    readonly actualStartDate: string | null;
    readonly actualEndDate: string | null;
    readonly startTime: string;
    readonly endTime: string;
    readonly durationMinutes: number;
    readonly price: string;
  }[];
  readonly startActualDate: string | null;
  readonly endActualDate: string | null;
  readonly hasRollover: boolean;
  readonly hasUnverifiedActualDate: boolean;
} {
  const first = booking.slots[0];
  let initialDayOffset = 0;
  let initialResolved = true;
  let hasRollover = false;

  if (first) {
    const startMin = parseClockMinutes(first.startTime);
    const hasHours = Boolean(pitchSchedule?.openingTime && pitchSchedule?.closingTime);
    if (hasHours) {
      const d29 = resolveActualCalendarDate(
        first.operatingDate,
        first.startTime,
        pitchSchedule!.openingTime,
        pitchSchedule!.closingTime
      );
      if (d29.status === "resolved") {
        if (d29.isOvernightRollover) {
          initialDayOffset = 1;
          hasRollover = true;
        }
      } else {
        initialResolved = false;
      }
    } else if (startMin !== null && startMin < 6 * 60) {
      // Without verified operating hours, do not assume a post-midnight slot starts on operating date!
      initialResolved = false;
      hasRollover = true;
    }
  }

  let prevEndMin: number | null = null;
  let prevEndDayOffset = initialDayOffset;
  let dayOffset = initialDayOffset;

  const items = booking.slots.map((s, idx) => {
    if (!initialResolved) {
      return {
        id: s.id,
        operatingDate: s.operatingDate,
        actualStartDate: null,
        actualEndDate: null,
        startTime: s.startTime,
        endTime: s.endTime,
        durationMinutes: s.durationMinutes,
        price: s.price,
      };
    }

    const startMin = parseClockMinutes(s.startTime);
    const endMin = parseClockMinutes(s.endTime);

    if (idx > 0 && prevEndMin !== null && startMin !== null) {
      dayOffset = startMin < prevEndMin ? prevEndDayOffset + 1 : prevEndDayOffset;
      if (dayOffset > 0) {
        hasRollover = true;
      }
    }

    const actualStartDate =
      dayOffset > 0 ? addDaysIso(s.operatingDate, dayOffset) : s.operatingDate;
    let endOffset = dayOffset;
    if (startMin !== null && endMin !== null && endMin <= startMin) {
      endOffset = dayOffset + 1;
      hasRollover = true;
    }
    const actualEndDate =
      endOffset > 0 ? addDaysIso(s.operatingDate, endOffset) : s.operatingDate;

    prevEndMin = endMin;
    prevEndDayOffset = endOffset;

    return {
      id: s.id,
      operatingDate: s.operatingDate,
      actualStartDate,
      actualEndDate,
      startTime: s.startTime,
      endTime: s.endTime,
      durationMinutes: s.durationMinutes,
      price: s.price,
    };
  });

  return {
    items,
    startActualDate: initialResolved
      ? items[0]?.actualStartDate ?? booking.slot.operatingDate
      : null,
    endActualDate: initialResolved
      ? items[items.length - 1]?.actualEndDate ?? booking.slot.operatingDate
      : null,
    hasRollover,
    hasUnverifiedActualDate: !initialResolved,
  };
}

function formatCountdownMmSs(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function BookingStatusClient({
  locale,
  initialBooking,
  priceMismatchNotice = false,
  pitchSchedule = null,
  verifiedRecipients = [],
  initialNowMs,
  nowMs = () => Date.now(),
  submitPaymentOverride,
}: BookingStatusClientProps) {
  const router = useRouter();
  const copy = getCheckoutCopy(locale);
  const isClient = useSyncExternalStore(subscribeNoop, getClientSnapshot, getServerSnapshot);

  const [booking, setBooking] = useState<PlayerBooking | null>(initialBooking);
  const [refreshState, setRefreshState] = useState<"idle" | "pending" | "failed" | "complete">("idle");
  const [sessionChanged, setSessionChanged] = useState(false);

  // P2-D: Deterministic SSR/hydration initial countdown value (zero mismatch without suppressing warnings)
  const [remainingMs, setRemainingMs] = useState<number | null>(() => {
    if (
      initialNowMs === undefined ||
      initialBooking.status !== "pending_payment" ||
      !initialBooking.lockedUntil
    ) {
      return null;
    }
    const deadline = Date.parse(initialBooking.lockedUntil);
    if (!Number.isFinite(deadline)) return null;
    return Math.max(0, deadline - initialNowMs);
  });

  const expiryReconciledRef = useRef<string | null>(null);
  const missingDeadlineReconciledRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);
  // P3-D: Monotonic generation & AbortController prevent late A48 reads from overwriting newer state.
  const statusReadGenRef = useRef(0);
  const statusAbortRef = useRef<AbortController | null>(null);

  const invalidatePendingStatusReads = useCallback(() => {
    statusReadGenRef.current += 1;
    statusAbortRef.current?.abort();
    statusAbortRef.current = null;
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      statusReadGenRef.current += 1;
      statusAbortRef.current?.abort();
      statusAbortRef.current = null;
    };
  }, []);

  // Invalidate any in-flight read when switching booking ID
  useEffect(() => {
    invalidatePendingStatusReads();
  }, [initialBooking.id, invalidatePendingStatusReads]);

  const isPending = booking?.status === "pending_payment";
  const deadlineMs =
    isPending && booking?.lockedUntil ? Date.parse(booking.lockedUntil) : NaN;
  const hasValidDeadline = isPending && Number.isFinite(deadlineMs);
  const isHoldExpired = isPending && hasValidDeadline && remainingMs !== null && remainingMs <= 0;
  const isDeadlineMissing = isPending && !hasValidDeadline;

  const applyAuthoritativeBooking = useCallback(
    (nextBooking: PlayerBooking) => {
      // P3-D: Supersede any older in-flight A48 read before applying newer booking state.
      invalidatePendingStatusReads();
      setBooking(nextBooking);
      setRefreshState("idle");
      if (nextBooking.status === "pending_payment" && nextBooking.lockedUntil) {
        const nextDeadline = Date.parse(nextBooking.lockedUntil);
        setRemainingMs(
          Number.isFinite(nextDeadline) ? Math.max(0, nextDeadline - nowMs()) : null
        );
      } else {
        setRemainingMs(null);
      }
    },
    [invalidatePendingStatusReads, nowMs]
  );

  const handleSessionChanged = useCallback(() => {
    invalidatePendingStatusReads();
    setBooking(null);
    setSessionChanged(true);
    setRefreshState("idle");
    router.refresh();
  }, [invalidatePendingStatusReads, router]);

  const refreshAuthoritativeStatus = useCallback(async () => {
    if (!booking) return;
    invalidatePendingStatusReads();
    const gen = statusReadGenRef.current;
    const controller = new AbortController();
    statusAbortRef.current = controller;
    setRefreshState("pending");
    try {
      const res = await fetchPlayerBookingClient(booking.id, {
        signal: controller.signal,
      });
      if (!isMountedRef.current || statusReadGenRef.current !== gen) return;
      if (!res.ok) {
        if (res.error.status === 401 || res.error.status === 403 || res.error.status === 404) {
          handleSessionChanged();
          return;
        }
        setRefreshState("failed");
        return;
      }
      applyAuthoritativeBooking(res.data);
      setRefreshState("complete");
    } catch (err) {
      if (
        (err instanceof Error && err.name === "AbortError") ||
        !isMountedRef.current ||
        statusReadGenRef.current !== gen
      ) {
        return;
      }
      setRefreshState("failed");
    } finally {
      if (statusReadGenRef.current === gen && statusAbortRef.current === controller) {
        statusAbortRef.current = null;
      }
    }
  }, [applyAuthoritativeBooking, booking, handleSessionChanged, invalidatePendingStatusReads]);

  // P2-C: Automatically reconcile a pending booking with a missing/invalid deadline ONCE per state key
  useEffect(() => {
    if (!isDeadlineMissing || !booking) {
      return;
    }
    const key = `${booking.id}:${booking.lockedUntil ?? "missing"}`;
    if (missingDeadlineReconciledRef.current === key) {
      return;
    }
    missingDeadlineReconciledRef.current = key;
    const timer = window.setTimeout(() => {
      void refreshAuthoritativeStatus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [booking, isDeadlineMissing, refreshAuthoritativeStatus]);

  // Immediately clear private booking details on cross-tab sign-out OR sign-in
  useEffect(() => {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
      return;
    }
    const ch = new BroadcastChannel("suffara_auth_events");
    ch.onmessage = (evt) => {
      if (evt?.data?.type === "signed_out" || evt?.data?.type === "signed_in") {
        setBooking(null);
        setSessionChanged(true);
        router.refresh();
      }
    };
    return () => {
      ch.close();
    };
  }, [router]);

  // Absolute deadline countdown (syncs immediately on mount, reconciles on visibilitychange, never resets)
  useEffect(() => {
    if (!hasValidDeadline) {
      return;
    }
    const updateTick = () => {
      const next = Math.max(0, deadlineMs - nowMs());
      setRemainingMs(next);
      if (next <= 0 && booking?.lockedUntil && expiryReconciledRef.current !== booking.lockedUntil) {
        expiryReconciledRef.current = booking.lockedUntil;
        void refreshAuthoritativeStatus();
      }
    };

    const initTimer = window.setTimeout(updateTick, 0);
    const interval = window.setInterval(updateTick, 1000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        updateTick();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [booking?.lockedUntil, deadlineMs, hasValidDeadline, nowMs, refreshAuthoritativeStatus]);

  if (sessionChanged || !booking) {
    return (
      <div className="mx-auto max-w-[40rem] space-y-4 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6 text-center">
        <InlineAlert tone="info" title={copy.sessionChangedNotice} />
        <Link
          href={localizePath(locale, "/explore")}
          className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-5 text-sm font-bold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
        >
          {copy.browsePitchesCta}
        </Link>
      </div>
    );
  }

  const dates = resolveBookingPeriodDates(booking, pitchSchedule);
  const pitchDisplay =
    booking.venue.name &&
    booking.pitch.name &&
    !booking.pitch.name.includes(booking.venue.name)
      ? `${booking.pitch.name} · ${booking.venue.name}`
      : booking.pitch.name ?? booking.venue.name ?? copy.pitchLabel;

  const projectedAfterDepositMinor =
    booking.status === "pending_payment" &&
    booking.paidMinorUnits === 0 &&
    booking.remainingMinorUnits === booking.totalMinorUnits &&
    booking.depositMinorUnits > 0 &&
    booking.depositMinorUnits < booking.totalMinorUnits
      ? booking.totalMinorUnits - booking.depositMinorUnits
      : null;

  const formatMoney = (decimalStr: string) =>
    formatCurrency(Number(decimalStr), locale, booking.currency, booking.precision);

  const returnDateParam =
    dates.startActualDate ?? booking.slot.operatingDate ?? null;
  const pitchHref = `${localizePath(locale, `/pitches/${booking.pitch.id}`)}${
    returnDateParam ? `?date=${returnDateParam}` : ""
  }`;

  const statusTone =
    booking.status === "confirmed" || booking.status === "completed"
      ? "bg-[#EAF5F0] text-[var(--sf-action)]"
      : booking.status === "cancelled" || booking.status === "no_show"
      ? "bg-[var(--sf-danger)]/10 text-[var(--sf-danger)]"
      : "bg-[#FEF6E6] text-[#9A5B00]";

  // P2-D: Show server snapshot value identically until client mount; when no server
  // snapshot was supplied, render deterministic "--:--" placeholder until hydrated.
  const displayedCountdown =
    remainingMs !== null
      ? formatCountdownMmSs(remainingMs)
      : isClient && hasValidDeadline
      ? formatCountdownMmSs(Math.max(0, deadlineMs - nowMs()))
      : "--:--";

  return (
    <div className="mx-auto max-w-[46rem] space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-bold text-[var(--sf-action)]">
            {copy.statusPageEyebrow}
          </p>
          <h1 className="text-2xl font-extrabold text-[var(--sf-text)]">
            {copy.statusPageTitle}
          </h1>
        </div>
        <span
          className={`inline-flex items-center rounded-full px-3.5 py-1.5 text-xs font-extrabold ${statusTone}`}
        >
          {copy.statusLabels[booking.status]}
        </span>
      </div>

      {priceMismatchNotice ? (
        <InlineAlert
          tone="warning"
          title={copy.mismatchBannerTitle}
          description={copy.mismatchBannerBody}
        />
      ) : null}

      {isHoldExpired ? (
        <InlineAlert
          tone="danger"
          title={copy.holdExpiredTitle}
          description={copy.holdExpiredBody}
        />
      ) : isDeadlineMissing ? (
        <InlineAlert
          tone="warning"
          title={copy.holdMissingDeadlineTitle}
          description={copy.holdMissingDeadlineBody}
        />
      ) : null}

      {/* Reference code + live hold countdown */}
      <section className="grid grid-cols-1 gap-4 rounded-[1rem] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-4 sm:grid-cols-2 sm:p-5">
        <div className="space-y-1">
          <span className="block text-xs font-semibold text-[var(--sf-text-secondary)]">
            {copy.referenceLabel}
          </span>
          <div className="flex flex-wrap items-center gap-2.5">
            <bdi
              dir="ltr"
              className="sf-tabular font-mono text-lg font-extrabold tracking-wide text-[var(--sf-text)]"
            >
              {booking.bookingCode}
            </bdi>
            <CopyControl
              value={booking.bookingCode}
              label={copy.copyCodeLabel}
              copiedLabel={copy.copiedCodeLabel}
              failedLabel={copy.copyFailedLabel}
            />
          </div>
        </div>

        {isPending && hasValidDeadline && !isHoldExpired ? (
          <div className="space-y-1 rounded-[0.75rem] bg-[var(--sf-surface-selected)]/70 p-3">
            <span className="block text-xs font-bold text-[var(--sf-action)]">
              {copy.holdTimerLabel}
            </span>
            {/* aria-live="off" prevents screen readers from announcing every second */}
            <p
              aria-live="off"
              className="sf-tabular font-mono text-2xl font-extrabold text-[var(--sf-text)]"
            >
              <bdi dir="ltr">{displayedCountdown}</bdi>
            </p>
            <p className="text-[11px] leading-relaxed text-[var(--sf-text-secondary)]">
              {copy.holdTimerHint}
            </p>
          </div>
        ) : null}
      </section>

      {refreshState === "pending" ? (
        <LoadingRegion label={copy.holdVerifyingLabel} />
      ) : null}
      {refreshState === "failed" ? (
        <InlineAlert tone="warning" title={copy.refreshFailedRetryNotice} />
      ) : null}

      {/* Venue, dates & period breakdown */}
      <section className="space-y-3 rounded-[1rem] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-4 sm:p-5">
        <dl className="grid grid-cols-1 gap-3 text-sm">
          <div>
            <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.pitchLabel}</dt>
            <dd className="mt-0.5 font-extrabold text-[var(--sf-text)]">
              <MixedTitle text={pitchDisplay} />
            </dd>
          </div>

          {booking.periodCount > 1 ? (
            <div>
              <dt className="text-xs text-[var(--sf-text-secondary)]">
                {copy.periodsCountLabel}
              </dt>
              <dd className="mt-0.5 font-bold text-[var(--sf-action)]">
                {copy.formatPeriodsCount(booking.periodCount)}
              </dd>
            </div>
          ) : null}

          <div>
            <dt className="text-xs text-[var(--sf-text-secondary)]">
              {copy.actualDateLabel}
            </dt>
            <dd className="mt-0.5 font-bold text-[var(--sf-text)]">
              {dates.startActualDate ? (
                <>
                  {formatDate(dates.startActualDate, locale, {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    numberingSystem: "latn",
                  })}
                  {dates.endActualDate && dates.endActualDate !== dates.startActualDate
                    ? ` (${copy.endsNextDayPrefix} ${formatDate(dates.endActualDate, locale, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                        numberingSystem: "latn",
                      })})`
                    : ""}
                </>
              ) : (
                <span className="font-semibold text-[var(--sf-warning)]">
                  {copy.unverifiedActualDateLabel}
                </span>
              )}
            </dd>
          </div>

          {booking.slot.startTime && booking.slot.endTime ? (
            <div>
              <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.timeLabel}</dt>
              <dd className="mt-0.5 font-bold text-[var(--sf-text)]">
                <bdi dir="ltr" className="sf-tabular">
                  {formatTime(booking.slot.startTime, locale, "player")} –{" "}
                  {formatTime(booking.slot.endTime, locale, "player")}
                </bdi>
                <span className="font-semibold text-[var(--sf-text-secondary)]">
                  {" · "}
                  <span className="sf-tabular">
                    {booking.durationMinutes} {copy.minutesUnit}
                  </span>
                </span>
              </dd>
            </div>
          ) : null}

          {(dates.hasRollover || dates.hasUnverifiedActualDate) &&
          booking.slot.operatingDate ? (
            <div>
              <dt className="text-xs text-[var(--sf-text-secondary)]">
                {copy.operatingDateLabel}
              </dt>
              <dd className="mt-0.5 font-semibold text-[var(--sf-text)]">
                {formatDate(booking.slot.operatingDate, locale, {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  numberingSystem: "latn",
                })}
              </dd>
            </div>
          ) : null}
        </dl>

        {booking.slots.length > 0 ? (
          <div className="space-y-2 rounded-[0.75rem] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-3">
            <p className="text-xs font-bold text-[var(--sf-text-secondary)]">
              {copy.breakdownHeading}
            </p>
            <ul className="divide-y divide-[var(--sf-divider)]">
              {dates.items.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0.5 last:pb-0.5 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <span className="block font-bold text-[var(--sf-text)]">
                      <bdi dir="ltr" className="sf-tabular">
                        {formatTime(item.startTime, locale, "player")} –{" "}
                        {formatTime(item.endTime, locale, "player")}
                      </bdi>
                    </span>
                    <span className="block text-[11px] text-[var(--sf-text-secondary)]">
                      {item.actualStartDate ? (
                        <>
                          {formatDate(item.actualStartDate, locale, {
                            weekday: "short",
                            day: "numeric",
                            month: "short",
                            numberingSystem: "latn",
                          })}
                          {item.actualEndDate && item.actualEndDate !== item.actualStartDate
                            ? ` (${copy.endsNextDayPrefix} ${formatDate(item.actualEndDate, locale, {
                                weekday: "short",
                                day: "numeric",
                                month: "short",
                                numberingSystem: "latn",
                              })})`
                            : ""}
                        </>
                      ) : (
                        <span className="font-semibold text-[var(--sf-warning)]">
                          {copy.unverifiedActualDateLabel}
                        </span>
                      )}
                      {" · "}
                      <span className="sf-tabular">
                        {item.durationMinutes} {copy.minutesUnit}
                      </span>
                    </span>
                  </div>
                  <span className="sf-bidi-isolate sf-tabular shrink-0 font-bold text-[var(--sf-text)]">
                    <bdi dir="ltr">{formatMoney(item.price)}</bdi>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {/* Authoritative booking balances — NEVER double-subtract deposit from remaining */}
      <section className="space-y-3 rounded-[1rem] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-4 sm:p-5">
        <dl className="divide-y divide-[var(--sf-divider)] rounded-[0.75rem] border border-[var(--sf-divider)] text-sm">
          <div className="flex items-center justify-between gap-3 px-3.5 py-3">
            <dt className="font-semibold text-[var(--sf-text-secondary)]">
              {copy.totalPriceLabel}
            </dt>
            <dd className="sf-bidi-isolate sf-tabular font-extrabold text-[var(--sf-text)]">
              <bdi dir="ltr">{formatMoney(booking.totalPrice)}</bdi>
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3 bg-[var(--sf-surface-selected)]/65 px-3.5 py-3">
            <dt className="font-bold text-[var(--sf-text)]">
              {copy.depositDueLabel}
            </dt>
            <dd className="sf-bidi-isolate sf-tabular font-extrabold text-[var(--sf-action)]">
              <bdi dir="ltr">{formatMoney(booking.depositAmount)}</bdi>
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3 px-3.5 py-3">
            <dt className="font-semibold text-[var(--sf-text-secondary)]">
              {copy.paidSoFarLabel}
            </dt>
            <dd className="sf-bidi-isolate sf-tabular font-bold text-[var(--sf-text)]">
              <bdi dir="ltr">{formatMoney(booking.paidAmount)}</bdi>
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3 px-3.5 py-3">
            <dt className="font-bold text-[var(--sf-text)]">
              {copy.remainingUnpaidLabel}
            </dt>
            <dd className="sf-bidi-isolate sf-tabular font-extrabold text-[var(--sf-text)]">
              <bdi dir="ltr">{formatMoney(booking.remainingAmount)}</bdi>
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
            <dt className="text-[var(--sf-text-secondary)]">{copy.currencyLabel}</dt>
            <dd className="font-mono font-bold text-[var(--sf-text)]">
              {booking.currency}
            </dd>
          </div>
        </dl>

        {projectedAfterDepositMinor !== null ? (
          <p className="text-xs font-medium text-[var(--sf-text-secondary)]">
            {copy.projectedAfterDepositNote(
              formatMoney(booking.depositAmount),
              formatMoney(formatFixedMinorUnits(projectedAfterDepositMinor, booking.precision))
            )}
          </p>
        ) : null}

        {isPending ? (
          <p className="text-xs font-semibold text-[var(--sf-text-secondary)]">
            {copy.pendingNotConfirmedNote}
          </p>
        ) : booking.status === "cancelled" ? (
          <p className="text-xs font-semibold text-[var(--sf-text-secondary)]">
            {copy.cancelledNoBalanceDueNote}
          </p>
        ) : null}
      </section>

      {/* Player 3 — Transfer instructions, verified recipient gate, claim review & refund status */}
      <BookingPaymentSection
        locale={locale}
        booking={booking}
        verifiedRecipients={verifiedRecipients}
        priceMismatchNotice={priceMismatchNotice}
        isHoldExpired={isHoldExpired}
        isDeadlineMissing={isDeadlineMissing}
        isRefreshingStatus={refreshState === "pending"}
        showMissingPaymentsRefreshButton={false}
        onRefreshStatus={refreshAuthoritativeStatus}
        onBookingUpdated={applyAuthoritativeBooking}
        onSessionChanged={handleSessionChanged}
        submitActionOverride={submitPaymentOverride}
      />

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          isPending={refreshState === "pending"}
          onClick={() => void refreshAuthoritativeStatus()}
        >
          {refreshState === "pending"
            ? copy.refreshingStatusLabel
            : copy.refreshStatusButton}
        </Button>
        <Link
          href={pitchHref}
          className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-4 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
        >
          {copy.backToPitchCta}
        </Link>
        <Link
          href={localizePath(locale, "/explore")}
          className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--sf-radius-control)] px-3 text-sm font-semibold text-[var(--sf-action)] hover:underline"
        >
          {copy.browsePitchesCta}
        </Link>
      </div>
    </div>
  );
}
