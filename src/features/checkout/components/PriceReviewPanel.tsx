"use client";

import Link from "next/link";
import { Button, InlineAlert, LoadingRegion } from "@/components/suffara";
import { MixedTitle } from "@/features/discovery/components/MixedTitle";
import {
  formatCurrency,
  formatDate,
  formatTime,
  getCurrencyFractionDigits,
} from "@/lib/format";
import { parseExactDecimalInput } from "@/lib/money";
import type { Locale } from "@/i18n/config";
import type {
  ClientQuoteError,
  ClientSlotQuote,
} from "../client/quote-api";
import { getCheckoutCopy } from "../checkout-copy";
import { getPriceReviewCopy } from "../copy";

export type CheckoutUiNotice =
  | { readonly kind: "review_changed" }
  | { readonly kind: "schedule_changed" }
  | {
      readonly kind: "confirmed";
      readonly bookingCode: string;
      readonly redirectPath: string;
    }
  | {
      readonly kind: "ambiguous";
      readonly checkState: "idle" | "checking" | "not_found" | "ambiguous" | "error";
    }
  | {
      readonly kind: "error";
      readonly code:
        | "forbidden_origin"
        | "unauthorized"
        | "forbidden"
        | "invalid_request"
        | "not_found"
        | "validation_error"
        | "grouped_quote_unsupported"
        | "rate_limited"
        | "config_error"
        | "upstream_error";
    };

export interface PriceReviewSlotItem {
  readonly id: number;
  readonly operatingDate: string;
  readonly actualDate: string;
  readonly endActualDate: string;
  readonly startTime: string;
  readonly endTime: string;
  readonly durationMinutes: number;
  readonly previousPrice: number | null | undefined;
  readonly previousCurrency: string;
}

export interface PriceReviewSlotContext {
  readonly pitchName: string;
  readonly venueName: string | null;
  readonly periodCount: number;
  readonly actualDate: string;
  readonly endActualDate: string;
  readonly operatingDate: string;
  readonly isOvernightRollover: boolean;
  readonly startTime: string;
  readonly endTime: string;
  readonly durationMinutes: number;
  readonly previousTotalPrice: number | null | undefined;
  readonly previousCurrency: string;
  readonly items: readonly PriceReviewSlotItem[];
}

export interface PriceReviewPanelProps {
  locale: Locale;
  slot: PriceReviewSlotContext;
  status: "loading" | "ready" | "error";
  quote: ClientSlotQuote | null;
  error: ClientQuoteError | null;
  signInHref?: string;
  onBeforeSignIn?: () => void;
  onRefreshQuote: () => void;
  onChangeTime: () => void;
  onRefreshTimes: () => void;
  onStartCheckout?: () => void;
  onCheckAmbiguousStatus?: () => void;
  isStartingCheckout?: boolean;
  checkoutNotice?: CheckoutUiNotice | null;
}

function formatExactQuoteAmount(
  decimalStr: string,
  currency: string,
  locale: Locale,
  precision?: number
): string {
  const scale = precision ?? getCurrencyFractionDigits(currency);
  const parsed = parseExactDecimalInput(decimalStr, {
    maxDecimals: scale,
    allowNegative: false,
  });
  if (parsed.status === "valid") {
    const numeric = Number(parsed.normalized);
    if (Number.isFinite(numeric)) {
      return formatCurrency(numeric, locale, currency, scale);
    }
  }
  return `${decimalStr} ${currency}`;
}

interface ChangedItemNotice {
  readonly id: number;
  readonly windowLabel: string;
  readonly oldFormatted: string;
  readonly newFormatted: string;
}

/**
 * Integrated single- or grouped-period price review card (Player 1).
 * - Displays exact server total, per-period breakdown (when > 1 period), amount due
 *   at booking, remaining balance (0 valid), currency, and neutral cancellation window.
 * - Flags both total changes AND individual item price changes (even if total is unchanged).
 * - Keeps ONE clear "Change time" action and preserves visible phone fallback.
 * - Never holds any slot, creates a booking, starts payment, or exposes commissions.
 */
export function PriceReviewPanel({
  locale,
  slot,
  status,
  quote,
  error,
  signInHref,
  onBeforeSignIn,
  onRefreshQuote,
  onChangeTime,
  onRefreshTimes,
  onStartCheckout,
  onCheckAmbiguousStatus,
  isStartingCheckout = false,
  checkoutNotice = null,
}: PriceReviewPanelProps) {
  const copy = getPriceReviewCopy(locale);
  const checkoutCopy = getCheckoutCopy(locale);

  const pitchDisplay =
    slot.venueName && !slot.pitchName.includes(slot.venueName)
      ? `${slot.pitchName} · ${slot.venueName}`
      : slot.pitchName;

  // Detect exact total AND per-period price/currency changes using minor-unit arithmetic.
  let hasTotalChanged = false;
  let previousTotalFormatted = "";
  let currentTotalFormatted = "";
  const changedItems: ChangedItemNotice[] = [];

  if (status === "ready" && quote) {
    currentTotalFormatted = formatExactQuoteAmount(
      quote.totalPrice,
      quote.currency,
      locale,
      quote.precision
    );
    const prevCurr = slot.previousCurrency.trim().toUpperCase();
    if (
      typeof slot.previousTotalPrice === "number" &&
      Number.isFinite(slot.previousTotalPrice)
    ) {
      const prevScale = getCurrencyFractionDigits(prevCurr || quote.currency);
      const prevParsed = parseExactDecimalInput(String(slot.previousTotalPrice), {
        maxDecimals: Math.max(prevScale, quote.precision),
        allowNegative: false,
      });
      previousTotalFormatted = formatCurrency(
        slot.previousTotalPrice,
        locale,
        prevCurr,
        prevScale
      );
      if (
        prevCurr !== quote.currency ||
        prevParsed.status !== "valid" ||
        prevParsed.minorUnits !== quote.totalMinorUnits
      ) {
        hasTotalChanged = true;
      }
    }

    if (quote.slots && quote.slots.length === slot.items.length) {
      for (let i = 0; i < quote.slots.length; i++) {
        const quotedItem = quote.slots[i];
        const ctxItem = slot.items[i];
        if (
          typeof ctxItem.previousPrice === "number" &&
          Number.isFinite(ctxItem.previousPrice)
        ) {
          const itemPrevCurr = ctxItem.previousCurrency.trim().toUpperCase();
          const itemPrevScale = getCurrencyFractionDigits(
            itemPrevCurr || quote.currency
          );
          const itemPrevParsed = parseExactDecimalInput(
            String(ctxItem.previousPrice),
            {
              maxDecimals: Math.max(itemPrevScale, quote.precision),
              allowNegative: false,
            }
          );
          if (
            itemPrevCurr !== quote.currency ||
            itemPrevParsed.status !== "valid" ||
            itemPrevParsed.minorUnits !== quotedItem.priceMinorUnits
          ) {
            changedItems.push({
              id: quotedItem.id,
              windowLabel: `${formatTime(quotedItem.startTime, locale, "player")} – ${formatTime(
                quotedItem.endTime,
                locale,
                "player"
              )}`,
              oldFormatted: formatCurrency(
                ctxItem.previousPrice,
                locale,
                itemPrevCurr,
                itemPrevScale
              ),
              newFormatted: formatExactQuoteAmount(
                quotedItem.price,
                quote.currency,
                locale,
                quote.precision
              ),
            });
          }
        }
      }
    }
  }

  const slotRemoved =
    error?.code === "not_found" || error?.code === "validation_error";
  const changedItemIds = new Set(changedItems.map((c) => c.id));
  const showBreakdown =
    status === "ready" &&
    quote !== null &&
    quote.slots !== null &&
    quote.periodCount > 1;
  const totalDuration =
    status === "ready" && quote?.durationMinutes
      ? quote.durationMinutes
      : slot.durationMinutes;

  return (
    <section
      id="s04-price-review"
      aria-label={copy.panelTitle}
      className="space-y-3 rounded-[0.875rem] border border-[var(--sf-action)]/35 bg-[var(--sf-surface)] p-3.5 text-xs shadow-[0_6px_20px_rgba(6,35,32,0.06)] sm:p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--sf-divider)] pb-2.5">
        <div className="space-y-0.5">
          <p className="text-[11px] font-bold text-[var(--sf-action)]">
            {copy.panelEyebrow}
          </p>
          <h3 className="text-sm font-extrabold text-[var(--sf-text)]">
            {copy.panelTitle}
          </h3>
        </div>
        <button
          type="button"
          onClick={onChangeTime}
          className="inline-flex min-h-[32px] items-center rounded-[8px] px-2 text-xs font-bold text-[var(--sf-action)] underline-offset-4 hover:bg-[var(--sf-surface-selected)] hover:underline"
        >
          {copy.changeTimeButton}
        </button>
      </div>

      {/* Period & Venue context — stacked rows for narrow side panels and mobile */}
      <dl className="grid grid-cols-1 gap-2.5 rounded-[0.75rem] bg-[var(--sf-canvas)] p-3">
        <div>
          <dt className="text-[11px] text-[var(--sf-text-secondary)]">
            {copy.pitchLabel}
          </dt>
          <dd className="mt-0.5 text-xs font-bold leading-snug text-[var(--sf-text)]">
            <MixedTitle text={pitchDisplay} />
          </dd>
        </div>

        {slot.periodCount > 1 ? (
          <div>
            <dt className="text-[11px] text-[var(--sf-text-secondary)]">
              {copy.periodsCountLabel}
            </dt>
            <dd className="mt-0.5 font-bold text-[var(--sf-action)]">
              {copy.formatPeriodsCount(slot.periodCount)}
            </dd>
          </div>
        ) : null}

        <div>
          <dt className="text-[11px] text-[var(--sf-text-secondary)]">
            {copy.actualDateLabel}
          </dt>
          <dd className="mt-0.5 font-bold leading-snug text-[var(--sf-text)]">
            {formatDate(slot.actualDate, locale, {
              weekday: "short",
              day: "numeric",
              month: "short",
              numberingSystem: "latn",
            })}
            {slot.endActualDate !== slot.actualDate
              ? ` (${copy.endsNextDayPrefix} ${formatDate(slot.endActualDate, locale, {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  numberingSystem: "latn",
                })})`
              : ""}
          </dd>
        </div>

        <div>
          <dt className="text-[11px] text-[var(--sf-text-secondary)]">
            {copy.timeLabel}
          </dt>
          <dd className="mt-0.5 font-bold leading-snug text-[var(--sf-text)]">
            <bdi dir="ltr" className="sf-tabular">
              {formatTime(slot.startTime, locale, "player")} –{" "}
              {formatTime(slot.endTime, locale, "player")}
            </bdi>
            <span className="font-semibold text-[var(--sf-text-secondary)]">
              {" · "}
              <span className="sf-tabular">
                {totalDuration} {copy.minutesUnit}
              </span>
            </span>
          </dd>
        </div>

        {slot.isOvernightRollover ? (
          <div>
            <dt className="text-[11px] text-[var(--sf-text-secondary)]">
              {copy.operatingDateLabel}
            </dt>
            <dd className="mt-0.5 font-semibold text-[var(--sf-text)]">
              {formatDate(slot.operatingDate, locale, {
                weekday: "short",
                day: "numeric",
                month: "short",
                numberingSystem: "latn",
              })}
            </dd>
          </div>
        ) : null}
      </dl>

      {status === "loading" ? (
        <LoadingRegion label={copy.loadingQuoteLabel} />
      ) : null}

      {status === "error" && error ? (
        <div className="space-y-2.5">
          <InlineAlert
            tone={slotRemoved ? "danger" : "warning"}
            title={copy.errorTitle}
            description={copy.errorMessages[error.code]}
          />
          <div className="flex flex-wrap items-center gap-2">
            {error.code === "unauthorized" && signInHref ? (
              <Link
                href={signInHref}
                onClick={onBeforeSignIn}
                className="inline-flex min-h-[38px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-4 text-xs font-bold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
              >
                {copy.signInAgainCta}
              </Link>
            ) : error.code === "grouped_quote_unsupported" ? null : slotRemoved ? (
              <Button
                type="button"
                className="min-h-[38px] px-3.5 text-xs"
                onClick={onRefreshTimes}
              >
                {copy.refreshTimesCta}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="min-h-[38px] px-3.5 text-xs"
                onClick={onRefreshQuote}
              >
                {copy.refreshQuoteButton}
              </Button>
            )}
          </div>
        </div>
      ) : null}

      {status === "ready" && quote ? (
        <div className="space-y-3">
          {hasTotalChanged ? (
            <InlineAlert
              tone="warning"
              title={copy.priceChangedTitle}
              description={copy.priceChangedBody(
                previousTotalFormatted,
                currentTotalFormatted
              )}
            />
          ) : null}

          {changedItems.length > 0 ? (
            <InlineAlert
              tone="warning"
              title={copy.itemPricesChangedTitle}
              description={
                hasTotalChanged
                  ? changedItems
                      .map((c) =>
                        copy.itemPriceChangedDetail(
                          c.windowLabel,
                          c.oldFormatted,
                          c.newFormatted
                        )
                      )
                      .join(" · ")
                  : `${copy.itemPricesChangedSameTotalBody} ${changedItems
                      .map((c) =>
                        copy.itemPriceChangedDetail(
                          c.windowLabel,
                          c.oldFormatted,
                          c.newFormatted
                        )
                      )
                      .join(" · ")}`
              }
            />
          ) : null}

          {showBreakdown && quote.slots ? (
            <div className="space-y-1.5 rounded-[0.75rem] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-2.5">
              <p className="text-[11px] font-bold text-[var(--sf-text-secondary)]">
                {copy.breakdownHeading}
              </p>
              <ul className="divide-y divide-[var(--sf-divider)]">
                {quote.slots.map((item, idx) => {
                  const ctxItem = slot.items[idx];
                  const itemChanged = changedItemIds.has(item.id);
                  return (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-1.5 first:pt-0.5 last:pb-0.5"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <span className="block font-bold text-[var(--sf-text)]">
                          <bdi dir="ltr" className="sf-tabular">
                            {formatTime(item.startTime, locale, "player")} –{" "}
                            {formatTime(item.endTime, locale, "player")}
                          </bdi>
                        </span>
                        <span className="block text-[10.5px] text-[var(--sf-text-secondary)]">
                          {formatDate(ctxItem?.actualDate ?? item.operatingDate, locale, {
                            weekday: "short",
                            day: "numeric",
                            month: "short",
                            numberingSystem: "latn",
                          })}
                          {" · "}
                          <span className="sf-tabular">
                            {item.durationMinutes} {copy.minutesUnit}
                          </span>
                        </span>
                      </div>
                      <span
                        className={`sf-bidi-isolate sf-tabular shrink-0 font-bold ${
                          itemChanged
                            ? "text-[var(--sf-warning)]"
                            : "text-[var(--sf-text)]"
                        }`}
                      >
                        <bdi dir="ltr">
                          {formatExactQuoteAmount(
                            item.price,
                            quote.currency,
                            locale,
                            quote.precision
                          )}
                        </bdi>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          {quote.isFullPaymentDue ? (
            <div className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[var(--sf-surface-selected)] px-3 py-1 text-[11px] font-bold text-[var(--sf-action)]">
              <span>{copy.fullPaymentBadge}</span>
            </div>
          ) : null}

          {/* Exact server monetary breakdown (RTL-safe isolated amounts) */}
          <dl className="divide-y divide-[var(--sf-divider)] rounded-[0.75rem] border border-[var(--sf-divider)] bg-[var(--sf-surface)]">
            <div className="flex items-center justify-between gap-3 px-3 py-2.5">
              <dt className="font-semibold text-[var(--sf-text-secondary)]">
                {copy.totalLabel}
              </dt>
              <dd className="sf-bidi-isolate sf-tabular text-sm font-extrabold text-[var(--sf-text)]">
                <bdi dir="ltr">
                  {formatExactQuoteAmount(
                    quote.totalPrice,
                    quote.currency,
                    locale,
                    quote.precision
                  )}
                </bdi>
              </dd>
            </div>

            <div className="flex items-center justify-between gap-3 bg-[var(--sf-surface-selected)]/65 px-3 py-2.5">
              <dt className="font-bold text-[var(--sf-text)]">
                {copy.dueAtBookingLabel}
              </dt>
              <dd className="sf-bidi-isolate sf-tabular text-sm font-extrabold text-[var(--sf-action)]">
                <bdi dir="ltr">
                  {formatExactQuoteAmount(
                    quote.depositAmount,
                    quote.currency,
                    locale,
                    quote.precision
                  )}
                </bdi>
              </dd>
            </div>

            <div className="flex items-center justify-between gap-3 px-3 py-2.5">
              <dt className="font-semibold text-[var(--sf-text-secondary)]">
                {copy.remainingLabel}
              </dt>
              <dd className="sf-bidi-isolate sf-tabular text-sm font-bold text-[var(--sf-text)]">
                <bdi dir="ltr">
                  {formatExactQuoteAmount(
                    quote.remainingAmount,
                    quote.currency,
                    locale,
                    quote.precision
                  )}
                </bdi>
              </dd>
            </div>

            <div className="flex items-center justify-between gap-3 px-3 py-2">
              <dt className="text-[var(--sf-text-secondary)]">
                {copy.currencyLabel}
              </dt>
              <dd className="font-mono text-xs font-bold text-[var(--sf-text)]">
                {quote.currency}
              </dd>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <dt className="text-[var(--sf-text-secondary)]">
                {copy.cancellationLabel}
              </dt>
              <dd className="font-bold text-[var(--sf-text)]">
                {quote.cancellationDeadlineHours === 0
                  ? copy.cancellationZero
                  : copy.cancellationHours(quote.cancellationDeadlineHours)}
              </dd>
            </div>
          </dl>

          {quote.isFullPaymentDue ? (
            <p className="text-[11px] font-medium text-[var(--sf-text-secondary)]">
              {copy.fullPaymentNote}
            </p>
          ) : null}

          {checkoutNotice?.kind === "confirmed" ? (
            <div className="space-y-2 rounded-[0.75rem] border border-[var(--sf-action)]/40 bg-[var(--sf-surface-selected)]/65 p-3">
              <InlineAlert
                tone="success"
                title={checkoutCopy.confirmedHoldTitle}
                description={checkoutCopy.confirmedHoldBody(checkoutNotice.bookingCode)}
              />
              <Link
                href={checkoutNotice.redirectPath}
                className="inline-flex min-h-[40px] w-full items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-4 text-xs font-extrabold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
              >
                {checkoutCopy.openBookingStatusCta}
              </Link>
            </div>
          ) : checkoutNotice?.kind === "schedule_changed" ? (
            <div className="space-y-2">
              <InlineAlert
                tone="danger"
                title={checkoutCopy.scheduleChangedTitle}
                description={checkoutCopy.scheduleChangedBody}
              />
              <Button
                type="button"
                variant="outline"
                className="min-h-[38px] px-3.5 text-xs"
                onClick={onRefreshTimes}
              >
                {copy.refreshTimesCta}
              </Button>
            </div>
          ) : checkoutNotice?.kind === "review_changed" ? (
            <InlineAlert
              tone="warning"
              title={checkoutCopy.reviewChangedTitle}
              description={checkoutCopy.reviewChangedBody}
            />
          ) : checkoutNotice?.kind === "ambiguous" ? (
            <div className="space-y-2">
              <InlineAlert
                tone="warning"
                title={checkoutCopy.ambiguousTitle}
                description={
                  checkoutNotice.checkState === "not_found"
                    ? checkoutCopy.reconcileNotFoundNotice
                    : checkoutNotice.checkState === "ambiguous"
                    ? checkoutCopy.reconcileAmbiguousNotice
                    : checkoutNotice.checkState === "error"
                    ? checkoutCopy.reconcileErrorNotice
                    : checkoutCopy.ambiguousBody
                }
              />
              {onCheckAmbiguousStatus ? (
                <Button
                  type="button"
                  variant="outline"
                  isPending={checkoutNotice.checkState === "checking"}
                  disabled={checkoutNotice.checkState === "checking"}
                  className="min-h-[38px] w-full px-3.5 text-xs"
                  onClick={onCheckAmbiguousStatus}
                >
                  {checkoutNotice.checkState === "checking"
                    ? checkoutCopy.checkingBookingStatusLabel
                    : checkoutCopy.checkBookingStatusCta}
                </Button>
              ) : null}
            </div>
          ) : checkoutNotice?.kind === "error" ? (
            <div className="space-y-2">
              <InlineAlert
                tone={
                  checkoutNotice.code === "validation_error" ||
                  checkoutNotice.code === "not_found"
                    ? "danger"
                    : "warning"
                }
                title={checkoutCopy.checkoutErrorTitle}
                description={checkoutCopy.checkoutErrorMessages[checkoutNotice.code]}
              />
              {checkoutNotice.code === "unauthorized" && signInHref ? (
                <Link
                  href={signInHref}
                  onClick={onBeforeSignIn}
                  className="inline-flex min-h-[38px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-4 text-xs font-bold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
                >
                  {copy.signInAgainCta}
                </Link>
              ) : checkoutNotice.code === "validation_error" ||
                checkoutNotice.code === "not_found" ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[38px] px-3.5 text-xs"
                  onClick={onRefreshTimes}
                >
                  {copy.refreshTimesCta}
                </Button>
              ) : null}
            </div>
          ) : null}

          {onStartCheckout &&
          checkoutNotice?.kind !== "ambiguous" &&
          checkoutNotice?.kind !== "confirmed" &&
          checkoutNotice?.kind !== "schedule_changed" ? (
            <div className="space-y-2 rounded-[0.75rem] border border-[var(--sf-action)]/25 bg-[var(--sf-surface-selected)]/45 p-3">
              <p className="text-[11px] font-medium leading-relaxed text-[var(--sf-text-secondary)]">
                {checkoutCopy.holdNotice}
              </p>
              <Button
                type="button"
                className="min-h-[42px] w-full text-xs font-extrabold"
                isPending={isStartingCheckout}
                disabled={isStartingCheckout}
                onClick={onStartCheckout}
              >
                {isStartingCheckout
                  ? checkoutCopy.startingCheckoutLabel
                  : checkoutCopy.startCheckoutCta}
              </Button>
            </div>
          ) : null}

          {checkoutNotice?.kind !== "confirmed" ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={isStartingCheckout}
                className="min-h-[38px] px-3.5 text-xs"
                onClick={onRefreshQuote}
              >
                {copy.refreshQuoteButton}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      <p className="border-t border-[var(--sf-divider)] pt-2.5 text-[11px] font-semibold leading-relaxed text-[var(--sf-text-secondary)]">
        {copy.noHoldDisclaimer}
      </p>
    </section>
  );
}
