"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  Button,
  CopyControl,
  InlineAlert,
  LoadingRegion,
} from "@/components/suffara";
import { submitPaymentReferenceAction } from "@/actions/checkout/submit-payment-reference-action";
import { formatCurrency } from "@/lib/format";
import type { Locale } from "@/i18n/config";
import {
  classifyBookingPayments,
  type PlayerBooking,
  type PlayerBookingPaymentSummary,
} from "../adapters/booking-adapter";
import { getPaymentCopy } from "../payment-copy";
import {
  findVerifiedRecipient,
  normalizeTransactionReference,
  type ReviewedBookingPaymentSnapshot,
  type SupportedTransferMethod,
  type VerifiedTransferRecipient,
} from "../payment-types";
import type {
  SubmitPaymentActionResult,
  SubmitPaymentReferenceInput,
} from "../server/submit-payment-core";

export interface BookingPaymentSectionProps {
  locale: Locale;
  booking: PlayerBooking;
  verifiedRecipients: readonly VerifiedTransferRecipient[];
  priceMismatchNotice: boolean;
  isHoldExpired: boolean;
  isDeadlineMissing: boolean;
  isRefreshingStatus: boolean;
  onRefreshStatus: () => void | Promise<void>;
  onBookingUpdated: (booking: PlayerBooking) => void;
  /** Hide duplicate refresh button when parent already renders one. */
  showMissingPaymentsRefreshButton?: boolean;
  /** Cleared externally on auth transition (always resets in-memory transaction reference). */
  onSessionChanged?: () => void;
  /** Optional injection strictly for automated component tests. */
  submitActionOverride?: (
    input: SubmitPaymentReferenceInput
  ) => Promise<SubmitPaymentActionResult>;
}

function buildSnapshot(booking: PlayerBooking): ReviewedBookingPaymentSnapshot {
  return {
    currency: booking.currency,
    totalMinorUnits: booking.totalMinorUnits,
    depositMinorUnits: booking.depositMinorUnits,
    slotIds: booking.slotIds,
    operatingDate: booking.slot.operatingDate ?? booking.slots[0]?.operatingDate ?? "",
    periods: booking.slots.map((s) => ({
      id: s.id,
      operatingDate: s.operatingDate,
      startTime: s.startTime,
      endTime: s.endTime,
      durationMinutes: s.durationMinutes,
      priceMinorUnits: s.priceMinorUnits,
    })),
  };
}

function getMethodLabel(
  copy: ReturnType<typeof getPaymentCopy>,
  method: string
): string {
  if (method in copy.methodLabels) {
    return copy.methodLabels[method as keyof typeof copy.methodLabels];
  }
  return method;
}

export function BookingPaymentSection({
  locale,
  booking,
  verifiedRecipients,
  priceMismatchNotice,
  isHoldExpired,
  isDeadlineMissing,
  isRefreshingStatus,
  onRefreshStatus,
  onBookingUpdated,
  showMissingPaymentsRefreshButton = true,
  onSessionChanged,
  submitActionOverride,
}: BookingPaymentSectionProps) {
  const copy = getPaymentCopy(locale);
  const sectionId = useId();
  const refInputId = useId();
  const refErrorId = useId();
  const refHintId = useId();
  const ackId = useId();
  const ackErrorId = useId();

  const matchingRecipients = verifiedRecipients.filter(
    (r) => r.currency.trim().toUpperCase() === booking.currency
  );

  const [selectedMethod, setSelectedMethod] = useState<SupportedTransferMethod | null>(
    () => matchingRecipients[0]?.method ?? null
  );
  // Strictly in-memory only — NEVER placed in URL, localStorage, sessionStorage, or analytics.
  const [transactionRef, setTransactionRef] = useState("");
  const [refError, setRefError] = useState<string | null>(null);
  const [mismatchAck, setMismatchAck] = useState(false);
  const [mismatchAckError, setMismatchAckError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resultNotice, setResultNotice] = useState<
    | { readonly kind: "submitted" }
    | { readonly kind: "replayed" }
    | { readonly kind: "already_submitted" }
    | { readonly kind: "recipient_unavailable" }
    | { readonly kind: "review_changed" }
    | { readonly kind: "hold_expired" }
    | { readonly kind: "payments_unloaded" }
    | { readonly kind: "ambiguous" }
    | { readonly kind: "error"; readonly message: string }
    | null
  >(null);

  const inFlightRef = useRef(false);
  const attemptRef = useRef(0);
  const mountedRef = useRef(true);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      attemptRef.current += 1;
    };
  }, []);

  // Immediately wipe in-memory reference and invalidate pending submit on cross-tab auth events.
  useEffect(() => {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
      return;
    }
    const ch = new BroadcastChannel("suffara_auth_events");
    ch.onmessage = (evt) => {
      if (evt?.data?.type === "signed_out" || evt?.data?.type === "signed_in") {
        attemptRef.current += 1;
        inFlightRef.current = false;
        setTransactionRef("");
        setRefError(null);
        setMismatchAck(false);
        setResultNotice(null);
        setIsSubmitting(false);
        onSessionChanged?.();
      }
    };
    return () => {
      ch.close();
    };
  }, [onSessionChanged]);

  const formatMoney = (decimalStr: string, currency = booking.currency, precision = booking.precision) =>
    formatCurrency(Number(decimalStr), locale, currency, precision);

  const classified = classifyBookingPayments(booking.payments);
  const activeClaim = classified.activeNonCashClaim;
  const failedClaim = classified.latestFailedNonCashClaim;
  const refunds = classified.refunds;

  const isPendingBooking = booking.status === "pending_payment";
  const isCancelled = booking.status === "cancelled" || booking.status === "no_show";

  // P3-C: Clear obsolete uncertainty once an authoritative claim, failure, or cancellation arrives.
  const showAmbiguousNotice =
    resultNotice?.kind === "ambiguous" && !activeClaim && !failedClaim && !isCancelled;

  const activeMethod: SupportedTransferMethod | null =
    selectedMethod && findVerifiedRecipient(matchingRecipients, selectedMethod, booking.currency)
      ? selectedMethod
      : matchingRecipients[0]?.method ?? null;
  const activeRecipient = activeMethod
    ? findVerifiedRecipient(matchingRecipients, activeMethod, booking.currency)
    : null;

  const canShowForm =
    isPendingBooking &&
    !isHoldExpired &&
    !isDeadlineMissing &&
    classified.loaded &&
    !activeClaim &&
    resultNotice?.kind !== "ambiguous" &&
    resultNotice?.kind !== "submitted" &&
    resultNotice?.kind !== "replayed" &&
    resultNotice?.kind !== "already_submitted" &&
    resultNotice?.kind !== "recipient_unavailable" &&
    resultNotice?.kind !== "hold_expired" &&
    booking.paidMinorUnits === 0 &&
    booking.depositMinorUnits > 0 &&
    matchingRecipients.length > 0 &&
    activeRecipient !== null;

  // Hide entire section when booking is confirmed/completed and has no claim, failure, refund, or error banner to display
  if (
    !isPendingBooking &&
    !isCancelled &&
    !activeClaim &&
    !failedClaim &&
    refunds.length === 0 &&
    !resultNotice
  ) {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlightRef.current || !canShowForm || !activeMethod || !activeRecipient) {
      return;
    }

    setRefError(null);
    setMismatchAckError(null);
    setResultNotice(null);

    if (priceMismatchNotice && !mismatchAck) {
      setMismatchAckError(copy.mismatchAckRequiredError);
      return;
    }

    const refCheck = normalizeTransactionReference(transactionRef);
    if (!refCheck.ok) {
      const msg =
        refCheck.reason === "too_long"
          ? copy.validationRefTooLong
          : refCheck.reason === "invalid_chars"
          ? copy.validationRefInvalidChars
          : copy.validationRefRequired;
      setRefError(msg);
      inputRef.current?.focus();
      return;
    }

    const attemptId = ++attemptRef.current;
    inFlightRef.current = true;
    setIsSubmitting(true);

    const actionFn = submitActionOverride ?? submitPaymentReferenceAction;
    try {
      const res = await actionFn({
        locale,
        bookingId: booking.id,
        paymentMethod: activeMethod,
        transactionId: refCheck.value,
        reviewedSnapshot: buildSnapshot(booking),
        hadPriceMismatchHint: priceMismatchNotice,
        priceMismatchAcknowledged: priceMismatchNotice ? mismatchAck : undefined,
      });

      if (!mountedRef.current || attemptRef.current !== attemptId) {
        return;
      }

      if (res.status === "submitted" || res.status === "replayed") {
        setTransactionRef("");
        onBookingUpdated(res.booking);
        setResultNotice({ kind: res.status });
        return;
      }

      if (res.status === "already_submitted") {
        setTransactionRef("");
        onBookingUpdated(res.booking);
        setResultNotice({ kind: "already_submitted" });
        return;
      }

      if (res.status === "recipient_unavailable") {
        if (res.booking) onBookingUpdated(res.booking);
        setResultNotice({ kind: "recipient_unavailable" });
        return;
      }

      if (res.status === "review_changed") {
        setMismatchAck(false);
        onBookingUpdated(res.booking);
        setResultNotice({ kind: "review_changed" });
        return;
      }

      if (res.status === "hold_expired") {
        onBookingUpdated(res.booking);
        setResultNotice({ kind: "hold_expired" });
        return;
      }

      if (res.status === "payments_unloaded") {
        onBookingUpdated(res.booking);
        setResultNotice({ kind: "payments_unloaded" });
        return;
      }

      if (res.status === "ambiguous") {
        if (res.booking) onBookingUpdated(res.booking);
        setResultNotice({ kind: "ambiguous" });
        return;
      }

      if (res.status === "error") {
        if (res.code === "unauthorized" || res.code === "forbidden") {
          setTransactionRef("");
          onSessionChanged?.();
          return;
        }
        setResultNotice({
          kind: "error",
          message: copy.errorMessages[res.code],
        });
      }
    } catch {
      if (!mountedRef.current || attemptRef.current !== attemptId) {
        return;
      }
      setResultNotice({ kind: "ambiguous" });
    } finally {
      if (attemptRef.current === attemptId) {
        inFlightRef.current = false;
        setIsSubmitting(false);
      }
    }
  };

  const renderClaimCard = (
    claim: PlayerBookingPaymentSummary,
    variant: "pending" | "pending_expired" | "completed" | "failed"
  ) => {
    const tone =
      variant === "completed"
        ? "success"
        : variant === "failed"
        ? "danger"
        : variant === "pending_expired"
        ? "warning"
        : "info";
    const title =
      variant === "completed"
        ? copy.claimCompletedTitle
        : variant === "failed"
        ? copy.claimFailedTitle
        : variant === "pending_expired"
        ? copy.claimUnderReviewExpiredTitle
        : copy.claimUnderReviewTitle;
    const description =
      variant === "completed"
        ? booking.status === "confirmed" ||
          booking.status === "completed" ||
          booking.status === "cancelled" ||
          booking.status === "no_show"
          ? copy.claimCompletedBody
          : `${copy.claimCompletedBody} ${copy.claimCompletedPendingBookingNote}`
        : variant === "failed"
        ? copy.claimFailedBody
        : variant === "pending_expired"
        ? copy.claimUnderReviewExpiredBody
        : copy.claimUnderReviewBody;

    return (
      <div className="space-y-3">
        <InlineAlert tone={tone} title={title} description={description} />
        <dl className="grid grid-cols-1 gap-2.5 rounded-[0.75rem] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-3.5 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-[var(--sf-text-secondary)]">{copy.claimCodeLabel}</dt>
            <dd className="mt-0.5 font-mono font-bold text-[var(--sf-text)]">
              <bdi dir="ltr">{claim.paymentCode}</bdi>
            </dd>
          </div>
          <div>
            <dt className="text-[var(--sf-text-secondary)]">{copy.claimStatusLabel}</dt>
            <dd className="mt-0.5 font-bold text-[var(--sf-text)]">
              {copy.paymentStatusLabels[claim.status]}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--sf-text-secondary)]">{copy.claimMethodLabel}</dt>
            <dd className="mt-0.5 font-semibold text-[var(--sf-text)]">
              {getMethodLabel(copy, claim.paymentMethod)}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--sf-text-secondary)]">{copy.claimAmountLabel}</dt>
            <dd className="sf-tabular mt-0.5 font-extrabold text-[var(--sf-text)]">
              <bdi dir="ltr">{formatMoney(claim.amount, claim.currency, claim.precision)}</bdi>
            </dd>
          </div>
        </dl>
      </div>
    );
  };

  return (
    <section
      aria-labelledby={sectionId}
      className="space-y-4 rounded-[1rem] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={sectionId} className="text-base font-extrabold text-[var(--sf-text)]">
          {copy.sectionTitle}
        </h2>
      </div>

      {/* Submission result feedback */}
      {resultNotice?.kind === "submitted" ? (
        <InlineAlert tone="info" title={copy.submittedNotice} />
      ) : resultNotice?.kind === "replayed" ? (
        <InlineAlert tone="info" title={copy.replayedNotice} />
      ) : resultNotice?.kind === "already_submitted" ? (
        <InlineAlert tone="info" title={copy.alreadySubmittedNotice} />
      ) : resultNotice?.kind === "review_changed" ? (
        <InlineAlert
          tone="warning"
          title={copy.reviewChangedTitle}
          description={copy.reviewChangedBody}
        />
      ) : resultNotice?.kind === "hold_expired" ? (
        <InlineAlert
          tone="danger"
          title={copy.holdExpiredSubmitTitle}
          description={copy.holdExpiredSubmitBody}
        />
      ) : showAmbiguousNotice ? (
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
      ) : resultNotice?.kind === "error" ? (
        <InlineAlert
          tone="danger"
          title={copy.errorTitle}
          description={resultNotice.message}
        />
      ) : null}

      {/* Cancelled booking notice */}
      {isCancelled && !activeClaim && refunds.length === 0 ? (
        <InlineAlert tone="info" title={copy.cancelledBookingNote} />
      ) : null}

      {/* Authoritative incoming payment claim state */}
      {activeClaim ? (
        renderClaimCard(
          activeClaim,
          activeClaim.status === "completed"
            ? "completed"
            : isHoldExpired || isDeadlineMissing || isCancelled
            ? "pending_expired"
            : "pending"
        )
      ) : failedClaim ? (
        renderClaimCard(failedClaim, "failed")
      ) : null}

      {/* Separate Refund status block (distinct from incoming payments) */}
      {refunds.length > 0 ? (
        <div className="space-y-2 rounded-[0.75rem] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-3.5">
          <div className="space-y-0.5">
            <h3 className="text-xs font-extrabold text-[var(--sf-text)]">
              {copy.refundSectionTitle}
            </h3>
            <p className="text-[11px] text-[var(--sf-text-secondary)]">
              {copy.refundDistinctNote}
            </p>
          </div>
          <ul className="divide-y divide-[var(--sf-divider)]">
            {refunds.map((refund) => (
              <li
                key={refund.paymentCode}
                className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-1 last:pb-0 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <span className="block font-bold text-[var(--sf-text)]">
                    {copy.refundStatusLabels[refund.status]}
                  </span>
                  <span className="block font-mono text-[11px] text-[var(--sf-text-secondary)]">
                    <bdi dir="ltr">{refund.paymentCode}</bdi> ·{" "}
                    {getMethodLabel(copy, refund.paymentMethod)}
                  </span>
                </div>
                <span className="sf-tabular font-extrabold text-[var(--sf-text)]">
                  <bdi dir="ltr">
                    {formatMoney(refund.amount, refund.currency, refund.precision)}
                  </bdi>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Unknown payments list — never assume zero prior claims */}
      {isPendingBooking && !activeClaim && (!classified.loaded || resultNotice?.kind === "payments_unloaded") ? (
        <div className="space-y-2.5">
          <InlineAlert
            tone="warning"
            title={copy.paymentsUnloadedTitle}
            description={copy.paymentsUnloadedBody}
          />
          {showMissingPaymentsRefreshButton ? (
            <Button
              type="button"
              variant="outline"
              isPending={isRefreshingStatus}
              onClick={() => void onRefreshStatus()}
            >
              {copy.refreshToCheckClaimsCta}
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Missing verified recipient details — disabled in real flow without fake numbers */}
      {isPendingBooking &&
      !activeClaim &&
      classified.loaded &&
      !isHoldExpired &&
      !isDeadlineMissing &&
      (matchingRecipients.length === 0 || resultNotice?.kind === "recipient_unavailable") ? (
        <InlineAlert
          tone="warning"
          title={copy.recipientUnavailableTitle}
          description={copy.recipientUnavailableBody}
        />
      ) : null}

      {/* Submission form — rendered ONLY when verified recipients match booking currency */}
      {canShowForm && activeMethod && activeRecipient ? (
        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
          {isSubmitting ? <LoadingRegion label={copy.submittingLabel} /> : null}

          <fieldset className="space-y-2" disabled={isSubmitting}>
            <legend className="text-xs font-bold text-[var(--sf-text)]">
              {copy.methodLabel}
            </legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {matchingRecipients.map((recipient) => {
                const selected = recipient.method === activeMethod;
                return (
                  <button
                    key={recipient.method}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      setSelectedMethod(recipient.method);
                      setRefError(null);
                    }}
                    className={`min-h-[44px] rounded-[var(--sf-radius-control)] border px-3 py-2 text-xs font-bold transition-colors ${
                      selected
                        ? "border-[var(--sf-action)] bg-[var(--sf-surface-selected)] text-[var(--sf-action)]"
                        : "border-[var(--sf-border-control)] bg-[var(--sf-surface)] text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]/50"
                    }`}
                  >
                    {getMethodLabel(copy, recipient.method)}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Verified recipient details card */}
          <div className="space-y-3 rounded-[0.75rem] border border-[var(--sf-action)]/30 bg-[var(--sf-surface-selected)]/45 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-extrabold text-[var(--sf-text)]">
                {copy.recipientCardTitle}
              </p>
              <span className="inline-flex items-center rounded-full bg-[var(--sf-surface)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--sf-action)]">
                {activeRecipient.recipientScope === "platform"
                  ? copy.recipientScopePlatform
                  : copy.recipientScopeVenue}
              </span>
            </div>

            <dl className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-[var(--sf-text-secondary)]">{copy.recipientLabelField}</dt>
                <dd className="mt-0.5 font-bold text-[var(--sf-text)]">
                  {activeRecipient.bankName
                    ? `${activeRecipient.accountLabel} · ${activeRecipient.bankName}`
                    : activeRecipient.accountLabel}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--sf-text-secondary)]">
                  {copy.amountToTransferLabel}
                </dt>
                <dd className="sf-tabular mt-0.5 font-extrabold text-[var(--sf-action)]">
                  <bdi dir="ltr">{formatMoney(booking.depositAmount)}</bdi> ({booking.currency})
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-[var(--sf-text-secondary)]">
                  {copy.recipientDestinationField}
                </dt>
                <dd className="mt-1 flex flex-wrap items-center gap-2">
                  <bdi
                    dir="ltr"
                    className="sf-tabular rounded-[0.5rem] border border-[var(--sf-divider)] bg-[var(--sf-surface)] px-2.5 py-1 font-mono text-sm font-extrabold text-[var(--sf-text)]"
                  >
                    {activeRecipient.destinationValue}
                  </bdi>
                  <CopyControl
                    value={activeRecipient.destinationValue}
                    label={copy.copyDestinationLabel}
                    copiedLabel={copy.copiedLabel}
                    failedLabel={copy.copyFailedLabel}
                  />
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-[var(--sf-text-secondary)]">{copy.bookingCodeField}</dt>
                <dd className="mt-0.5 font-mono font-bold text-[var(--sf-text)]">
                  <bdi dir="ltr">{booking.bookingCode}</bdi>
                </dd>
              </div>
            </dl>

            <div className="space-y-1 border-t border-[var(--sf-divider)] pt-2.5">
              <p className="text-[11px] font-bold text-[var(--sf-text)]">
                {copy.stepsTitle}
              </p>
              <ol className="list-inside list-decimal space-y-1 text-[11px] leading-relaxed text-[var(--sf-text-secondary)]">
                {copy.steps.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>
          </div>

          <p className="text-xs font-medium leading-relaxed text-[var(--sf-text-secondary)]">
            {copy.referenceDistinctionNote}
          </p>

          <div className="space-y-1.5">
            <label
              htmlFor={refInputId}
              className="block text-xs font-bold text-[var(--sf-text)]"
            >
              {copy.transactionRefLabel}
            </label>
            <input
              ref={inputRef}
              id={refInputId}
              name="transaction_id"
              type="text"
              dir="ltr"
              autoComplete="off"
              spellCheck={false}
              maxLength={100}
              disabled={isSubmitting}
              value={transactionRef}
              onChange={(e) => {
                setTransactionRef(e.target.value);
                if (refError) setRefError(null);
              }}
              aria-invalid={refError ? true : undefined}
              aria-describedby={refError ? `${refHintId} ${refErrorId}` : refHintId}
              placeholder={copy.transactionRefPlaceholder}
              className="min-h-[44px] w-full rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-3.5 text-sm font-medium text-[var(--sf-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sf-action)]"
            />
            <p id={refHintId} className="text-[11px] text-[var(--sf-text-secondary)]">
              {copy.transactionRefHint}
            </p>
            {refError ? (
              <p
                id={refErrorId}
                role="alert"
                className="text-xs font-semibold text-[var(--sf-danger)]"
              >
                {refError}
              </p>
            ) : null}
          </div>

          {priceMismatchNotice ? (
            <div className="space-y-1.5 rounded-[0.75rem] border border-[var(--sf-warning)]/40 bg-[var(--sf-warning)]/10 p-3">
              <div className="flex items-start gap-2.5">
                <input
                  id={ackId}
                  type="checkbox"
                  checked={mismatchAck}
                  disabled={isSubmitting}
                  onChange={(e) => {
                    setMismatchAck(e.target.checked);
                    if (mismatchAckError) setMismatchAckError(null);
                  }}
                  aria-invalid={mismatchAckError ? true : undefined}
                  aria-describedby={mismatchAckError ? ackErrorId : undefined}
                  className="mt-0.5 h-4 w-4 rounded border-[var(--sf-border-control)] accent-[var(--sf-action)]"
                />
                <label htmlFor={ackId} className="text-xs font-semibold text-[var(--sf-text)]">
                  {copy.mismatchAckLabel}
                </label>
              </div>
              {mismatchAckError ? (
                <p
                  id={ackErrorId}
                  role="alert"
                  className="text-xs font-semibold text-[var(--sf-danger)]"
                >
                  {mismatchAckError}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              variant="primary"
              isPending={isSubmitting}
              disabled={isSubmitting}
            >
              {isSubmitting ? copy.submittingLabel : copy.submitCta}
            </Button>
            <p className="text-[11px] text-[var(--sf-text-secondary)]">
              {copy.privacyNote}
            </p>
          </div>
        </form>
      ) : null}
    </section>
  );
}
