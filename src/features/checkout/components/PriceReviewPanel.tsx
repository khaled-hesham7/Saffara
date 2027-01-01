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
import { getPriceReviewCopy } from "../copy";

export interface PriceReviewSlotContext {
  readonly pitchName: string;
  readonly venueName: string | null;
  readonly actualDate: string;
  readonly endActualDate: string;
  readonly operatingDate: string;
  readonly isOvernightRollover: boolean;
  readonly startTime: string;
  readonly endTime: string;
  readonly durationMinutes: number;
  readonly previousPrice: number | null | undefined;
  readonly previousCurrency: string;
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

/**
 * Integrated single-period price review card (Player 1).
 * - Displays exact server total, amount due at booking, remaining balance (0 valid),
 *   currency, and cancellation window (0 hours valid).
 * - Never holds the slot, creates a booking, starts payment, or exposes commissions.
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
}: PriceReviewPanelProps) {
  const copy = getPriceReviewCopy(locale);

  const pitchDisplay =
    slot.venueName && !slot.pitchName.includes(slot.venueName)
      ? `${slot.pitchName} · ${slot.venueName}`
      : slot.pitchName;

  // Detect exact price/currency change between the previously displayed slot estimate
  // and the freshly returned server quote using minor-unit integer arithmetic.
  let hasPriceChanged = false;
  let previousFormatted = "";
  let currentFormatted = "";
  if (status === "ready" && quote) {
    currentFormatted = formatExactQuoteAmount(
      quote.totalPrice,
      quote.currency,
      locale,
      quote.precision
    );
    const prevCurr = slot.previousCurrency.trim().toUpperCase();
    if (
      typeof slot.previousPrice === "number" &&
      Number.isFinite(slot.previousPrice)
    ) {
      const prevScale = getCurrencyFractionDigits(prevCurr || quote.currency);
      const prevParsed = parseExactDecimalInput(String(slot.previousPrice), {
        maxDecimals: Math.max(prevScale, quote.precision),
        allowNegative: false,
      });
      previousFormatted = formatCurrency(
        slot.previousPrice,
        locale,
        prevCurr,
        prevScale
      );
      if (
        prevCurr !== quote.currency ||
        prevParsed.status !== "valid" ||
        prevParsed.minorUnits !== quote.totalMinorUnits
      ) {
        hasPriceChanged = true;
      }
    }
  }

  const slotRemoved =
    error?.code === "not_found" || error?.code === "validation_error";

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
          <dt className="text-[11px] text-[var(--sf-text-secondary)]">{copy.pitchLabel}</dt>
          <dd className="mt-0.5 text-xs font-bold leading-snug text-[var(--sf-text)]">
            <MixedTitle text={pitchDisplay} />
          </dd>
        </div>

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
          <dt className="text-[11px] text-[var(--sf-text-secondary)]">{copy.timeLabel}</dt>
          <dd className="mt-0.5 font-bold leading-snug text-[var(--sf-text)]">
            <bdi dir="ltr" className="sf-tabular">
              {formatTime(slot.startTime, locale, "player")} –{" "}
              {formatTime(slot.endTime, locale, "player")}
            </bdi>
            <span className="font-semibold text-[var(--sf-text-secondary)]">
              {" · "}
              <span className="sf-tabular">
                {slot.durationMinutes} {copy.minutesUnit}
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
            ) : slotRemoved ? (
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
          {hasPriceChanged ? (
            <InlineAlert
              tone="warning"
              title={copy.priceChangedTitle}
              description={copy.priceChangedBody(previousFormatted, currentFormatted)}
            />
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
              <dt className="text-[var(--sf-text-secondary)]">{copy.currencyLabel}</dt>
              <dd className="font-mono text-xs font-bold text-[var(--sf-text)]">
                {quote.currency}
              </dd>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <dt className="text-[var(--sf-text-secondary)]">{copy.cancellationLabel}</dt>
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

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-[38px] px-3.5 text-xs"
              onClick={onRefreshQuote}
            >
              {copy.refreshQuoteButton}
            </Button>
          </div>
        </div>
      ) : null}

      <p className="border-t border-[var(--sf-divider)] pt-2.5 text-[11px] font-semibold leading-relaxed text-[var(--sf-text-secondary)]">
        {copy.noHoldDisclaimer}
      </p>
    </section>
  );
}
