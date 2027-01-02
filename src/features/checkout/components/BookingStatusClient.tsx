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
import { localizePath } from "@/features/discovery/utils";
import { formatCurrency, formatDate, formatTime } from "@/lib/format";
import type { Locale } from "@/i18n/config";
import type { PlayerBooking } from "../adapters/booking-adapter";
import { formatFixedMinorUnits } from "../adapters/quote-adapter";
import {
  buildBookingsListHref,
  getBookingFirstStartTiming,
  resolveBookingPeriodDates,
  type BookingPitchSchedule,
} from "../booking-dates";
import { getBookingsListCopy } from "../bookings-list-copy";
import { getCheckoutCopy } from "../checkout-copy";
import { fetchPlayerBookingClient } from "../client/booking-api";
import type { VerifiedTransferRecipient } from "../payment-types";
import type {
  CancelBookingActionResult,
  CancelBookingInput,
} from "../server/cancel-booking-core";
import type {
  SubmitPaymentActionResult,
  SubmitPaymentReferenceInput,
} from "../server/submit-payment-core";
import { BookingCancelSection } from "./BookingCancelSection";
import { BookingPaymentSection } from "./BookingPaymentSection";

export type { BookingPitchSchedule };

export interface BookingStatusClientProps {
  locale: Locale;
  initialBooking: PlayerBooking;
  priceMismatchNotice?: boolean;
  /** Verified pitch hours (A43) used under D29 to resolve standalone after-midnight dates. */
  pitchSchedule?: BookingPitchSchedule | null;
  /** Optional safe return link preserving the player's bookings list page number. */
  backToListHref?: string;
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
  /** Optional cancel action override strictly for automated component tests. */
  cancelBookingOverride?: (
    input: CancelBookingInput
  ) => Promise<CancelBookingActionResult>;
}

const subscribeNoop = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

const MAX_TIMEOUT_MS = 2_147_483_647;
// P4b-E: Stable module-level default clock avoids reallocating timer/effect dependencies every render.
const defaultNowMs = () => Date.now();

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
  backToListHref,
  verifiedRecipients = [],
  initialNowMs,
  nowMs = defaultNowMs,
  submitPaymentOverride,
  cancelBookingOverride,
}: BookingStatusClientProps) {
  const router = useRouter();
  const copy = getCheckoutCopy(locale);
  const listCopy = getBookingsListCopy(locale);
  const resolvedBackToListHref = backToListHref ?? buildBookingsListHref(locale, 1);
  const isClient = useSyncExternalStore(subscribeNoop, getClientSnapshot, getServerSnapshot);

  // P4b-D: Snapshot-keyed derived state so fresh same-ID server renders (router.refresh /
  // rerender) immediately adopt updated booking details without resurrecting cancelled state.
  const [overrideState, setOverrideState] = useState<{
    forInitial: PlayerBooking;
    booking: PlayerBooking;
  } | null>(null);
  const [lastInitial, setLastInitial] = useState<PlayerBooking>(initialBooking);
  const [cancelledGuard, setCancelledGuard] = useState<{
    bookingId: number;
    booking: PlayerBooking;
  } | null>(() =>
    initialBooking.status === "cancelled"
      ? { bookingId: initialBooking.id, booking: initialBooking }
      : null
  );
  const [clearedForInitial, setClearedForInitial] = useState<PlayerBooking | null>(null);
  const [refreshMeta, setRefreshMeta] = useState<{
    forInitial: PlayerBooking;
    state: "idle" | "pending" | "failed" | "complete";
  }>({ forInitial: initialBooking, state: "idle" });

  // P4b-F: Track terminal cancellation established via initial/refreshed server props as well as
  // client actions/reads, scoped strictly to the current booking ID.
  if (initialBooking !== lastInitial) {
    setLastInitial(initialBooking);
    if (cancelledGuard && cancelledGuard.bookingId !== initialBooking.id) {
      setCancelledGuard(
        initialBooking.status === "cancelled"
          ? { bookingId: initialBooking.id, booking: initialBooking }
          : null
      );
    } else if (initialBooking.status === "cancelled") {
      setCancelledGuard({ bookingId: initialBooking.id, booking: initialBooking });
    }
  }

  // P4b-B: Deterministic SSR/hydration server-anchored clock that advances on start boundaries
  // and visibility changes even for confirmed bookings with no hold timer.
  const [clockState, setClockState] = useState<{
    forInitialNow: number | undefined;
    value: number | null;
  }>({ forInitialNow: initialNowMs, value: initialNowMs ?? null });
  const clockAnchorRef = useRef<{
    forInitialNow: number | undefined;
    serverNowMs: number | null;
    clientStartMs: number;
  } | null>(null);

  const sessionChanged = clearedForInitial === initialBooking;
  const booking: PlayerBooking | null = sessionChanged
    ? null
    : overrideState && overrideState.forInitial === initialBooking
    ? overrideState.booking
    : cancelledGuard &&
      cancelledGuard.bookingId === initialBooking.id &&
      initialBooking.status !== "cancelled"
    ? cancelledGuard.booking
    : initialBooking;
  const refreshState =
    refreshMeta.forInitial === initialBooking ? refreshMeta.state : "idle";
  const effectiveReferenceNowMs =
    clockState.forInitialNow === initialNowMs
      ? clockState.value
      : initialNowMs ?? null;

  // P2-D: Deterministic SSR/hydration initial countdown value (zero mismatch without suppressing warnings)
  const [remainingState, setRemainingState] = useState<{
    forKey: string;
    ms: number;
  } | null>(() => {
    if (
      initialNowMs === undefined ||
      initialBooking.status !== "pending_payment" ||
      !initialBooking.lockedUntil
    ) {
      return null;
    }
    const deadline = Date.parse(initialBooking.lockedUntil);
    if (!Number.isFinite(deadline)) return null;
    return {
      forKey: `${initialBooking.id}:${initialBooking.lockedUntil}`,
      ms: Math.max(0, deadline - initialNowMs),
    };
  });

  const expiryReconciledRef = useRef<string | null>(null);
  const missingDeadlineReconciledRef = useRef<string | null>(null);
  const countdownInitKeyRef = useRef<string | null>(null);
  const refreshStatusRef = useRef<() => Promise<void>>(async () => {});
  const isMountedRef = useRef(true);
  // P3-D: Monotonic generation & AbortController prevent late A48 reads from overwriting newer state.
  const statusReadGenRef = useRef(0);
  const statusAbortRef = useRef<AbortController | null>(null);

  const invalidatePendingStatusReads = useCallback(() => {
    statusReadGenRef.current += 1;
    statusAbortRef.current?.abort();
    statusAbortRef.current = null;
  }, []);

  const getAnchoredNowMs = useCallback((): number => {
    const currentClient = nowMs();
    if (
      !clockAnchorRef.current ||
      clockAnchorRef.current.forInitialNow !== initialNowMs
    ) {
      clockAnchorRef.current = {
        forInitialNow: initialNowMs,
        serverNowMs: initialNowMs ?? null,
        clientStartMs: currentClient,
      };
    }
    const anchor = clockAnchorRef.current;
    return anchor.serverNowMs !== null
      ? anchor.serverNowMs + (currentClient - anchor.clientStartMs)
      : currentClient;
  }, [initialNowMs, nowMs]);

  const syncClockNow = useCallback(() => {
    const nextNow = getAnchoredNowMs();
    setClockState((prev) =>
      prev.forInitialNow === initialNowMs && prev.value === nextNow
        ? prev
        : { forInitialNow: initialNowMs, value: nextNow }
    );
    return nextNow;
  }, [getAnchoredNowMs, initialNowMs]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      statusReadGenRef.current += 1;
      statusAbortRef.current?.abort();
      statusAbortRef.current = null;
    };
  }, []);

  // Invalidate any in-flight read when switching booking ID or receiving fresh server props
  useEffect(() => {
    invalidatePendingStatusReads();
  }, [initialBooking, invalidatePendingStatusReads]);

  // Capture mount anchor and sync live clock immediately after hydration when no server timestamp was supplied
  useEffect(() => {
    const initTimer = window.setTimeout(() => {
      if (!isMountedRef.current) return;
      const synced = getAnchoredNowMs();
      setClockState((prev) =>
        prev.forInitialNow === initialNowMs && prev.value === synced
          ? prev
          : { forInitialNow: initialNowMs, value: synced }
      );
    }, 0);
    return () => window.clearTimeout(initTimer);
  }, [getAnchoredNowMs, initialNowMs]);

  const isPending = booking?.status === "pending_payment";
  const deadlineMs =
    isPending && booking?.lockedUntil ? Date.parse(booking.lockedUntil) : NaN;
  const hasValidDeadline = isPending && Number.isFinite(deadlineMs);
  const remainingKey = booking ? `${booking.id}:${booking.lockedUntil ?? ""}` : "";
  const remainingMs =
    hasValidDeadline && remainingState?.forKey === remainingKey
      ? remainingState.ms
      : hasValidDeadline && effectiveReferenceNowMs !== null
      ? Math.max(0, deadlineMs - effectiveReferenceNowMs)
      : null;
  const isHoldExpired = isPending && hasValidDeadline && remainingMs !== null && remainingMs <= 0;
  const isDeadlineMissing = isPending && !hasValidDeadline;

  const isEligibleForStartTimer =
    booking?.status === "pending_payment" || booking?.status === "confirmed";
  const firstStartTiming =
    booking && isEligibleForStartTimer
      ? getBookingFirstStartTiming(booking, pitchSchedule, effectiveReferenceNowMs)
      : { status: "unknown" as const };
  const firstStartMs =
    firstStartTiming.status === "upcoming" ? firstStartTiming.startMs : null;

  // P4b-B: Schedule exact eligibility cutoff timer at the first period's start instant
  // (chunking safely past MAX_TIMEOUT_MS) and recheck on visibilitychange even for confirmed bookings.
  useEffect(() => {
    if (!isEligibleForStartTimer || firstStartMs === null) {
      return;
    }
    let timeoutId: number | null = null;
    const arm = () => {
      if (!isMountedRef.current) return;
      const current = getAnchoredNowMs();
      const delay = firstStartMs - current;
      if (delay <= 0) {
        setClockState((prev) =>
          prev.forInitialNow === initialNowMs && prev.value === current
            ? prev
            : { forInitialNow: initialNowMs, value: current }
        );
        return;
      }
      timeoutId = window.setTimeout(arm, Math.min(delay, MAX_TIMEOUT_MS));
    };
    const current = getAnchoredNowMs();
    const initialDelay = firstStartMs - current;
    timeoutId = window.setTimeout(
      arm,
      initialDelay <= 0 ? 0 : Math.min(initialDelay, MAX_TIMEOUT_MS)
    );
    const onVisibility = () => {
      const synced = syncClockNow();
      if (synced < firstStartMs && timeoutId !== null) {
        window.clearTimeout(timeoutId);
        timeoutId = window.setTimeout(arm, Math.min(firstStartMs - synced, MAX_TIMEOUT_MS));
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [firstStartMs, getAnchoredNowMs, initialNowMs, isEligibleForStartTimer, syncClockNow]);

  const applyAuthoritativeBooking = useCallback(
    (nextBooking: PlayerBooking) => {
      // P3-D / P4b: Supersede any older in-flight A48 read and never let a stale
      // active snapshot overwrite an already-cancelled booking within this session.
      invalidatePendingStatusReads();
      setClearedForInitial(null);
      const currentDisplayed =
        overrideState && overrideState.forInitial === initialBooking
          ? overrideState.booking
          : cancelledGuard &&
            cancelledGuard.bookingId === initialBooking.id &&
            initialBooking.status !== "cancelled"
          ? cancelledGuard.booking
          : initialBooking;
      const resolved =
        currentDisplayed.status === "cancelled" && nextBooking.status !== "cancelled"
          ? currentDisplayed
          : nextBooking;
      setOverrideState({ forInitial: initialBooking, booking: resolved });
      if (resolved.status === "cancelled") {
        setCancelledGuard({ bookingId: resolved.id, booking: resolved });
      }
      setRefreshMeta({ forInitial: initialBooking, state: "idle" });
      if (resolved.status === "pending_payment" && resolved.lockedUntil) {
        const nextDeadline = Date.parse(resolved.lockedUntil);
        if (Number.isFinite(nextDeadline)) {
          setRemainingState({
            forKey: `${resolved.id}:${resolved.lockedUntil}`,
            ms: Math.max(0, nextDeadline - getAnchoredNowMs()),
          });
        } else {
          setRemainingState(null);
        }
      } else {
        setRemainingState(null);
      }
    },
    [cancelledGuard, getAnchoredNowMs, initialBooking, invalidatePendingStatusReads, overrideState]
  );

  const handleSessionChanged = useCallback(() => {
    invalidatePendingStatusReads();
    setClearedForInitial(initialBooking);
    setOverrideState(null);
    setCancelledGuard(null);
    setRefreshMeta({ forInitial: initialBooking, state: "idle" });
    router.refresh();
  }, [initialBooking, invalidatePendingStatusReads, router]);

  const refreshAuthoritativeStatus = useCallback(async () => {
    if (!booking) return;
    invalidatePendingStatusReads();
    const gen = statusReadGenRef.current;
    const controller = new AbortController();
    statusAbortRef.current = controller;
    setRefreshMeta({ forInitial: initialBooking, state: "pending" });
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
        setRefreshMeta({ forInitial: initialBooking, state: "failed" });
        return;
      }
      applyAuthoritativeBooking(res.data);
      setRefreshMeta({ forInitial: initialBooking, state: "complete" });
    } catch (err) {
      if (
        (err instanceof Error && err.name === "AbortError") ||
        !isMountedRef.current ||
        statusReadGenRef.current !== gen
      ) {
        return;
      }
      setRefreshMeta({ forInitial: initialBooking, state: "failed" });
    } finally {
      if (statusReadGenRef.current === gen && statusAbortRef.current === controller) {
        statusAbortRef.current = null;
      }
    }
  }, [applyAuthoritativeBooking, booking, handleSessionChanged, initialBooking, invalidatePendingStatusReads]);

  useEffect(() => {
    refreshStatusRef.current = refreshAuthoritativeStatus;
  }, [refreshAuthoritativeStatus]);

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
        invalidatePendingStatusReads();
        setClearedForInitial(initialBooking);
        setOverrideState(null);
        setCancelledGuard(null);
        router.refresh();
      }
    };
    return () => {
      ch.close();
    };
  }, [initialBooking, invalidatePendingStatusReads, router]);

  // Absolute deadline countdown (syncs once per deadline key, updates 1s interval, reconciles on visibilitychange)
  useEffect(() => {
    if (!hasValidDeadline) {
      countdownInitKeyRef.current = null;
      return;
    }
    const updateTick = () => {
      const current = getAnchoredNowMs();
      const next = Math.max(0, deadlineMs - current);
      setClockState((prev) =>
        prev.forInitialNow === initialNowMs && prev.value === current
          ? prev
          : { forInitialNow: initialNowMs, value: current }
      );
      setRemainingState((prev) =>
        prev?.forKey === remainingKey && prev.ms === next
          ? prev
          : { forKey: remainingKey, ms: next }
      );
      if (next <= 0 && booking?.lockedUntil && expiryReconciledRef.current !== booking.lockedUntil) {
        expiryReconciledRef.current = booking.lockedUntil;
        void refreshStatusRef.current();
      }
    };

    const initKey = `${remainingKey}:${deadlineMs}`;
    let initTimer: number | null = null;
    if (countdownInitKeyRef.current !== initKey) {
      countdownInitKeyRef.current = initKey;
      initTimer = window.setTimeout(updateTick, 0);
    }
    const interval = window.setInterval(updateTick, 1000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        updateTick();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (initTimer !== null) window.clearTimeout(initTimer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [
    booking?.lockedUntil,
    deadlineMs,
    getAnchoredNowMs,
    hasValidDeadline,
    initialNowMs,
    remainingKey,
  ]);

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
      : isClient && hasValidDeadline && effectiveReferenceNowMs !== null
      ? formatCountdownMmSs(Math.max(0, deadlineMs - effectiveReferenceNowMs))
      : "--:--";

  return (
    <div className="mx-auto max-w-[46rem] space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-bold text-[var(--sf-action)]">
            {isPending ? copy.statusPageEyebrow : copy.statusPageNeutralEyebrow}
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

      {/* Player 4b — Accessible booking cancellation & confirmation dialog (never on list!) */}
      <BookingCancelSection
        locale={locale}
        booking={booking}
        pitchSchedule={pitchSchedule}
        referenceNowMs={effectiveReferenceNowMs}
        getNowMs={getAnchoredNowMs}
        isRefreshingStatus={refreshState === "pending"}
        onRefreshStatus={refreshAuthoritativeStatus}
        onBookingUpdated={applyAuthoritativeBooking}
        onSessionChanged={handleSessionChanged}
        onClockSync={() => {
          syncClockNow();
        }}
        cancelActionOverride={cancelBookingOverride}
      />

      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={resolvedBackToListHref}
          className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-4 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
        >
          {listCopy.backToListCta}
        </Link>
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
