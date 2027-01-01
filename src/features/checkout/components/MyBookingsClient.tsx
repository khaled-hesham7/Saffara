"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, EmptyState, InlineAlert, LoadingRegion } from "@/components/suffara";
import { MixedTitle } from "@/features/discovery/components/MixedTitle";
import { localizePath } from "@/features/discovery/utils";
import { formatCurrency, formatDate, formatTime } from "@/lib/format";
import type { Locale } from "@/i18n/config";
import {
  classifyBookingPayments,
  type PlayerBooking,
  type PlayerBookingsPage,
} from "../adapters/booking-adapter";
import {
  buildBookingDetailHref,
  buildBookingsListHref,
  resolveBookingPeriodDates,
  type BookingPitchSchedule,
} from "../booking-dates";
import { getBookingsListCopy } from "../bookings-list-copy";
import { fetchPlayerBookingsPageClient } from "../client/booking-api";

export interface MyBookingsClientProps {
  locale: Locale;
  requestedPage: number;
  initialPage: PlayerBookingsPage;
  /** Verified pitch hours (A43) keyed by string pitch ID (deduped server-side; never blocks list). */
  pitchSchedules: Readonly<Record<string, BookingPitchSchedule>>;
}

export function MyBookingsClient({
  locale,
  requestedPage,
  initialPage,
  pitchSchedules,
}: MyBookingsClientProps) {
  const router = useRouter();
  const copy = getBookingsListCopy(locale);

  // Pure snapshot-keyed client state (P4a-A / P4a-B):
  // Any fresh server render (new `initialPage` or `pitchSchedules` reference)
  // automatically retires prior rows, clears `sessionChanged`, and resets refresh status —
  // even when locale, page number, and React key are unchanged.
  const [clearedForSnapshot, setClearedForSnapshot] = useState<{
    readonly page: PlayerBookingsPage;
    readonly schedules: Readonly<Record<string, BookingPitchSchedule>>;
  } | null>(null);
  const [clientOverride, setClientOverride] = useState<{
    readonly forPage: PlayerBookingsPage;
    readonly forSchedules: Readonly<Record<string, BookingPitchSchedule>>;
    readonly data: PlayerBookingsPage;
  } | null>(null);
  const [refreshMeta, setRefreshMeta] = useState<{
    readonly forPage: PlayerBookingsPage;
    readonly forSchedules: Readonly<Record<string, BookingPitchSchedule>>;
    readonly status: "idle" | "pending" | "error" | "offline" | "rate_limited";
  }>({ forPage: initialPage, forSchedules: pitchSchedules, status: "idle" });

  const sessionChanged =
    clearedForSnapshot !== null &&
    clearedForSnapshot.page === initialPage &&
    clearedForSnapshot.schedules === pitchSchedules;

  const pageData: PlayerBookingsPage | null = sessionChanged
    ? null
    : clientOverride &&
      clientOverride.forPage === initialPage &&
      clientOverride.forSchedules === pitchSchedules
    ? clientOverride.data
    : initialPage;

  const refreshState =
    refreshMeta.forPage === initialPage && refreshMeta.forSchedules === pitchSchedules
      ? refreshMeta.status
      : "idle";

  const mountedRef = useRef(true);
  const readGenRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const invalidateReads = useCallback(() => {
    readGenRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      readGenRef.current += 1;
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, []);

  // Abort any in-flight client A47 read whenever a fresh server snapshot arrives
  useEffect(() => {
    invalidateReads();
  }, [initialPage, pitchSchedules, invalidateReads]);

  // Immediately wipe private bookings on cross-tab sign-out OR sign-in
  useEffect(() => {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
      return;
    }
    const ch = new BroadcastChannel("suffara_auth_events");
    ch.onmessage = (evt) => {
      if (evt?.data?.type === "signed_out" || evt?.data?.type === "signed_in") {
        invalidateReads();
        setClearedForSnapshot({ page: initialPage, schedules: pitchSchedules });
        setClientOverride(null);
        setRefreshMeta({ forPage: initialPage, forSchedules: pitchSchedules, status: "idle" });
        router.refresh();
      }
    };
    return () => {
      ch.close();
    };
  }, [initialPage, pitchSchedules, invalidateReads, router]);

  const handleRefresh = useCallback(async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setRefreshMeta({ forPage: initialPage, forSchedules: pitchSchedules, status: "offline" });
      return;
    }
    invalidateReads();
    const gen = readGenRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    setRefreshMeta({ forPage: initialPage, forSchedules: pitchSchedules, status: "pending" });

    try {
      const res = await fetchPlayerBookingsPageClient({
        page: requestedPage,
        perPage: initialPage.perPage,
        signal: controller.signal,
      });
      if (!mountedRef.current || readGenRef.current !== gen) return;
      if (!res.ok) {
        if (res.error.status === 401 || res.error.status === 403) {
          invalidateReads();
          setClearedForSnapshot({ page: initialPage, schedules: pitchSchedules });
          setClientOverride(null);
          setRefreshMeta({ forPage: initialPage, forSchedules: pitchSchedules, status: "idle" });
          router.refresh();
          return;
        }
        setRefreshMeta({
          forPage: initialPage,
          forSchedules: pitchSchedules,
          status:
            res.error.status === 429
              ? "rate_limited"
              : res.error.code === "network_error"
              ? "offline"
              : "error",
        });
        return;
      }
      setClientOverride({ forPage: initialPage, forSchedules: pitchSchedules, data: res.data });
      setRefreshMeta({ forPage: initialPage, forSchedules: pitchSchedules, status: "idle" });
    } catch (err) {
      if (
        (err instanceof Error && err.name === "AbortError") ||
        !mountedRef.current ||
        readGenRef.current !== gen
      ) {
        return;
      }
      setRefreshMeta({ forPage: initialPage, forSchedules: pitchSchedules, status: "error" });
    } finally {
      if (readGenRef.current === gen && abortRef.current === controller) {
        abortRef.current = null;
      }
    }
  }, [initialPage, invalidateReads, pitchSchedules, requestedPage, router]);

  if (sessionChanged || !pageData) {
    return (
      <div className="mx-auto max-w-[40rem] space-y-4 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6 text-center">
        <InlineAlert tone="info" title={copy.sessionChangedNotice} />
        <Link
          href={localizePath(locale, "/explore")}
          className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-5 text-sm font-bold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
        >
          {copy.exploreCta}
        </Link>
      </div>
    );
  }

  const isFirstPageEmpty = requestedPage === 1 && pageData.items.length === 0 && pageData.total === 0;
  const isOutOfRange =
    requestedPage > 1 &&
    (requestedPage > pageData.lastPage || pageData.items.length === 0);

  const formatMoney = (booking: PlayerBooking, decimalStr: string) =>
    formatCurrency(Number(decimalStr), locale, booking.currency, booking.precision);

  const renderStatusPill = (booking: PlayerBooking) => {
    const tone =
      booking.status === "confirmed" || booking.status === "completed"
        ? "bg-[#EAF5F0] text-[var(--sf-action)]"
        : booking.status === "cancelled" || booking.status === "no_show"
        ? "bg-[var(--sf-danger)]/10 text-[var(--sf-danger)]"
        : "bg-[#FEF6E6] text-[#9A5B00]";
    return (
      <span
        className={`inline-flex shrink-0 items-center rounded-full px-3 py-1 text-xs font-extrabold ${tone}`}
      >
        {copy.statusLabels[booking.status]}
      </span>
    );
  };

  return (
    <div className="mx-auto max-w-[56rem] space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-bold text-[var(--sf-action)]">{copy.eyebrow}</p>
          <h1 className="text-2xl font-extrabold text-[var(--sf-text)] sm:text-3xl">
            {copy.pageTitle}
          </h1>
          <p className="text-sm text-[var(--sf-text-secondary)]">{copy.pageSubtitle}</p>
        </div>

        <Button
          type="button"
          variant="outline"
          isPending={refreshState === "pending"}
          onClick={() => void handleRefresh()}
          className="min-h-[42px] px-4 text-xs"
        >
          {refreshState === "pending" ? copy.refreshingLabel : copy.refreshCta}
        </Button>
      </div>

      {refreshState === "pending" ? (
        <LoadingRegion label={copy.refreshingLabel} />
      ) : refreshState === "offline" ? (
        <InlineAlert
          tone="warning"
          title={copy.offlineTitle}
          description={copy.offlineBody}
        />
      ) : refreshState === "rate_limited" ? (
        <InlineAlert
          tone="warning"
          title={copy.rateLimitedTitle}
          description={copy.rateLimitedBody}
        />
      ) : refreshState === "error" ? (
        <InlineAlert
          tone="danger"
          title={copy.unavailableTitle}
          description={copy.unavailableBody}
        />
      ) : null}

      {isFirstPageEmpty ? (
        <div className="rounded-[1rem] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-8 text-center">
          <EmptyState title={copy.emptyTitle} description={copy.emptyBody} />
          <Link
            href={localizePath(locale, "/explore")}
            className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-6 text-sm font-bold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
          >
            {copy.exploreCta}
          </Link>
        </div>
      ) : isOutOfRange ? (
        <div className="rounded-[1rem] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-8 text-center">
          <EmptyState
            title={copy.outOfRangeTitle}
            description={copy.outOfRangeBody(requestedPage, Math.max(1, pageData.lastPage))}
          />
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link
              href={buildBookingsListHref(locale, 1)}
              className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-5 text-sm font-bold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
            >
              {copy.goToPageOneCta}
            </Link>
            {pageData.lastPage > 1 ? (
              <Link
                href={buildBookingsListHref(locale, pageData.lastPage)}
                className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-5 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
              >
                {copy.goToLastPageCta(pageData.lastPage)}
              </Link>
            ) : null}
          </div>
        </div>
      ) : (
        <>
          <ul aria-label={copy.listAriaLabel} className="space-y-3.5">
            {pageData.items.map((booking) => {
              const schedule = pitchSchedules[String(booking.pitch.id)] ?? null;
              const dates = resolveBookingPeriodDates(booking, schedule);
              const classified = classifyBookingPayments(booking.payments);
              const activePendingClaim =
                classified.activeNonCashClaim?.status === "pending"
                  ? classified.activeNonCashClaim
                  : null;
              const failedClaim =
                !classified.activeNonCashClaim ? classified.latestFailedNonCashClaim : null;
              const latestRefund =
                classified.refunds.length > 0
                  ? classified.refunds[classified.refunds.length - 1]
                  : null;
              const isCancelled = booking.status === "cancelled";
              const detailHref = buildBookingDetailHref(
                locale,
                booking.id,
                pageData.currentPage
              );

              return (
                <li
                  key={booking.id}
                  className="rounded-[1rem] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-4 transition-colors hover:border-[var(--sf-action)]/40 sm:p-5"
                >
                  <article className="space-y-3.5">
                    {/* Header: Pitch + Venue + Status pills */}
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-0.5">
                        <h2 className="text-base font-extrabold leading-snug text-[var(--sf-text)]">
                          <MixedTitle
                            text={booking.pitch.name ?? booking.venue.name ?? booking.bookingCode}
                          />
                        </h2>
                        {booking.venue.name && booking.pitch.name && !booking.pitch.name.includes(booking.venue.name) ? (
                          <p className="text-xs font-medium text-[var(--sf-text-secondary)]">
                            <MixedTitle text={booking.venue.name} />
                            {booking.venue.city ? ` · ${booking.venue.city}` : ""}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {renderStatusPill(booking)}
                        {activePendingClaim ? (
                          <span className="inline-flex items-center rounded-full bg-[#EBF3FE] px-2.5 py-1 text-[11px] font-bold text-[#1B4E9B]">
                            {copy.claimUnderReviewBadge}
                          </span>
                        ) : failedClaim ? (
                          <span className="inline-flex items-center rounded-full bg-[var(--sf-danger)]/10 px-2.5 py-1 text-[11px] font-bold text-[var(--sf-danger)]">
                            {copy.claimRejectedBadge}
                          </span>
                        ) : null}
                        {latestRefund ? (
                          <span className="inline-flex items-center rounded-full border border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-2.5 py-1 text-[11px] font-bold text-[var(--sf-text)]">
                            {copy.refundStatusBadges[latestRefund.status]}
                          </span>
                        ) : null}
                        {!classified.loaded ? (
                          <span className="inline-flex items-center rounded-full border border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--sf-text-secondary)]">
                            {copy.paymentsUnknownBadge}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {/* Schedule & Booking code */}
                    <div className="grid grid-cols-1 gap-2 rounded-[0.75rem] bg-[var(--sf-canvas)] p-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                      <div className="min-w-0">
                        <span className="block text-[11px] text-[var(--sf-text-secondary)]">
                          {dates.startActualDate ? copy.actualDateLabel : copy.operatingDateLabel}
                        </span>
                        <span className="mt-0.5 block font-bold text-[var(--sf-text)]">
                          {dates.startActualDate ? (
                            <>
                              {formatDate(dates.startActualDate, locale, {
                                weekday: "short",
                                day: "numeric",
                                month: "short",
                                numberingSystem: "latn",
                              })}
                              {dates.endActualDate && dates.endActualDate !== dates.startActualDate
                                ? ` (${copy.endsNextDayPrefix} ${formatDate(dates.endActualDate, locale, {
                                    weekday: "short",
                                    day: "numeric",
                                    month: "short",
                                    numberingSystem: "latn",
                                  })})`
                                : ""}
                            </>
                          ) : (
                            <>
                              {booking.slot.operatingDate
                                ? formatDate(booking.slot.operatingDate, locale, {
                                    weekday: "short",
                                    day: "numeric",
                                    month: "short",
                                    numberingSystem: "latn",
                                  })
                                : "—"}
                              <span className="block text-[11px] font-semibold text-[var(--sf-warning)]">
                                {copy.operatingDateUnverifiedSuffix}
                              </span>
                            </>
                          )}
                        </span>
                      </div>

                      <div className="min-w-0">
                        <span className="block text-[11px] text-[var(--sf-text-secondary)]">
                          {copy.timeLabel}
                        </span>
                        <span className="mt-0.5 block font-bold text-[var(--sf-text)]">
                          {booking.slot.startTime && booking.slot.endTime ? (
                            <bdi dir="ltr" className="sf-tabular">
                              {formatTime(booking.slot.startTime, locale, "player")} –{" "}
                              {formatTime(booking.slot.endTime, locale, "player")}
                            </bdi>
                          ) : (
                            "—"
                          )}
                          <span className="font-semibold text-[var(--sf-text-secondary)]">
                            {" · "}
                            <span className="sf-tabular">
                              {booking.durationMinutes} {copy.minutesUnit}
                            </span>
                            {booking.periodCount > 1
                              ? ` · ${copy.formatPeriodsCount(booking.periodCount)}`
                              : ""}
                          </span>
                        </span>
                      </div>

                      <div className="min-w-0 sm:col-span-2 lg:col-span-1">
                        <span className="block text-[11px] text-[var(--sf-text-secondary)]">
                          {copy.bookingCodeLabel}
                        </span>
                        <bdi
                          dir="ltr"
                          className="sf-tabular mt-0.5 block break-all font-mono text-xs font-extrabold text-[var(--sf-text)]"
                        >
                          {booking.bookingCode}
                        </bdi>
                      </div>
                    </div>

                    {/* Balances + Primary View Details action */}
                    <div className="flex flex-col gap-3 border-t border-[var(--sf-divider)] pt-3 sm:flex-row sm:items-center sm:justify-between">
                      <dl className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
                        <div>
                          <dt className="text-[11px] text-[var(--sf-text-secondary)]">
                            {copy.totalLabel} ({booking.currency})
                          </dt>
                          <dd className="sf-tabular font-extrabold text-[var(--sf-text)]">
                            <bdi dir="ltr">{formatMoney(booking, booking.totalPrice)}</bdi>
                          </dd>
                        </div>

                        {isCancelled && booking.depositMinorUnits > 0 ? (
                          <div>
                            <dt className="text-[11px] text-[var(--sf-text-secondary)]">
                              {copy.historicalDepositLabel}
                            </dt>
                            <dd className="sf-tabular font-semibold text-[var(--sf-text-secondary)]">
                              <bdi dir="ltr">{formatMoney(booking, booking.depositAmount)}</bdi>
                            </dd>
                          </div>
                        ) : null}

                        <div>
                          <dt className="text-[11px] text-[var(--sf-text-secondary)]">
                            {copy.paidLabel}
                          </dt>
                          <dd className="sf-tabular font-bold text-[var(--sf-text)]">
                            <bdi dir="ltr">{formatMoney(booking, booking.paidAmount)}</bdi>
                          </dd>
                        </div>

                        <div>
                          <dt className="text-[11px] text-[var(--sf-text-secondary)]">
                            {copy.unpaidLabel}
                          </dt>
                          <dd className="sf-tabular font-extrabold text-[var(--sf-text)]">
                            {isCancelled ? (
                              <span className="text-[var(--sf-text-secondary)]">
                                {copy.noBalanceDueLabel}
                              </span>
                            ) : (
                              <bdi dir="ltr">{formatMoney(booking, booking.remainingAmount)}</bdi>
                            )}
                          </dd>
                        </div>
                      </dl>

                      <Link
                        href={detailHref}
                        className="inline-flex min-h-[42px] w-full shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-5 text-sm font-bold text-[var(--sf-on-action)] transition-colors hover:bg-[var(--sf-action-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sf-action)] sm:w-auto"
                      >
                        {copy.viewDetailsCta}
                      </Link>
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>

          {/* Server-driven pagination */}
          {pageData.lastPage > 1 ? (
            <nav
              aria-label={copy.paginationNavAria}
              className="flex flex-wrap items-center justify-between gap-3 rounded-[1rem] border border-[var(--sf-divider)] bg-[var(--sf-surface)] px-4 py-3"
            >
              <span className="text-xs font-semibold text-[var(--sf-text-secondary)]">
                {copy.pageSummary(pageData.currentPage, pageData.lastPage)}
              </span>

              <div className="flex items-center gap-2">
                {pageData.currentPage > 1 ? (
                  <Link
                    href={buildBookingsListHref(locale, pageData.currentPage - 1)}
                    className="inline-flex min-h-[40px] items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-4 text-xs font-bold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
                  >
                    {copy.previousPageCta}
                  </Link>
                ) : (
                  <span
                    aria-disabled="true"
                    className="inline-flex min-h-[40px] items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] px-4 text-xs font-bold text-[var(--sf-text-secondary)]/60"
                  >
                    {copy.previousPageCta}
                  </span>
                )}

                {pageData.currentPage < pageData.lastPage ? (
                  <Link
                    href={buildBookingsListHref(locale, pageData.currentPage + 1)}
                    className="inline-flex min-h-[40px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-4 text-xs font-bold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
                  >
                    {copy.nextPageCta}
                  </Link>
                ) : (
                  <span
                    aria-disabled="true"
                    className="inline-flex min-h-[40px] items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] px-4 text-xs font-bold text-[var(--sf-text-secondary)]/60"
                  >
                    {copy.nextPageCta}
                  </span>
                )}
              </div>
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
