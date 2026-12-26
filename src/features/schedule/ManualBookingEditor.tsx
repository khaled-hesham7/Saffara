"use client";

import { useEffect, useRef, useState } from "react";
import {
  Button,
  InlineAlert,
  MoneyField,
  PhoneField,
  RadioChoiceGroup,
  TextField,
} from "@/components/suffara";
import { formatDate, formatTime } from "@/lib/format";
import { parseExactDecimalInput } from "@/lib/money";
import type { Locale } from "@/i18n/config";
import type { ScheduleCopy } from "./schedule-copy";
import type {
  ConflictSimulationMode,
  ManualBookingDraft,
  PaymentIntent,
  ResolvedScheduleSlot,
  SchedulePitchRef,
} from "./schedule-types";
import {
  evaluateManualBookingDraft,
  formatMinorCurrency,
} from "./schedule-utils";

export interface ManualBookingEditorProps {
  locale: Locale;
  copy: ScheduleCopy;
  venueName: string;
  pitch: SchedulePitchRef;
  slot: ResolvedScheduleSlot;
  conflictMode: ConflictSimulationMode;
  /** Live permission + schedule-freshness gate checked at handler time as well as render time. */
  canSubmit?: boolean;
  /** Incremented on every schedule refresh (header Refresh or conflict recovery). */
  refreshVersion?: number;
  autoFocusFirstField?: boolean;
  onCancel: () => void;
  onRefreshSchedule: () => void;
  onConflictConsumed?: () => void;
  onPriceAccepted?: (slotId: number, newPriceMinor: number) => void;
  onDraftValidated: (summaryMessage: string) => void;
  hideHeader?: boolean;
}

const SIMULATED_NEW_PRICE_MINOR = 45_000; // EGP 450 when demonstrating price change conflict

function parseMinor(raw: string | number | null | undefined): number {
  const parsed = parseExactDecimalInput(String(raw ?? ""), { maxDecimals: 2 });
  return parsed.status === "valid" ? parsed.minorUnits : 0;
}

export function ManualBookingEditor({
  locale,
  copy,
  venueName,
  pitch,
  slot,
  conflictMode,
  canSubmit = true,
  refreshVersion = 0,
  autoFocusFirstField = false,
  onCancel,
  onRefreshSchedule,
  onConflictConsumed,
  onPriceAccepted,
  onDraftValidated,
  hideHeader = false,
}: ManualBookingEditorProps) {
  const serverPriceMinor = parseMinor(slot.raw.manual_price);
  const [draft, setDraft] = useState<ManualBookingDraft>({
    customerName: "",
    customerPhone: "",
    paymentIntent: "", // NEVER preselected per spec!
    depositInput: "",
    notes: "",
  });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submittedOnce, setSubmittedOnce] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [acknowledgedPriceMinor, setAcknowledgedPriceMinor] = useState<number>(
    () => serverPriceMinor
  );
  const [localOverrideMinor, setLocalOverrideMinor] = useState<number | null>(
    null
  );
  const [activeConflict, setActiveConflict] =
    useState<ConflictSimulationMode>("none");
  const [seenRefreshVersion, setSeenRefreshVersion] = useState(refreshVersion);
  const [previewSuccess, setPreviewSuccess] = useState<string | null>(null);

  // Clear stale conflict/success state whenever the schedule refreshes (main or recovery button)
  if (refreshVersion !== seenRefreshVersion) {
    setSeenRefreshVersion(refreshVersion);
    setActiveConflict("none");
    setLocalOverrideMinor(null);
    setPreviewSuccess(null);
    setIsPending(false);
  }

  // Always prefer authoritative schedule price when parent owns state via onPriceAccepted
  const activePriceMinor = onPriceAccepted
    ? serverPriceMinor
    : localOverrideMinor ?? serverPriceMinor;
  const hasUnconfirmedPriceChange =
    onPriceAccepted !== undefined && serverPriceMinor !== acknowledgedPriceMinor;

  const nameRef = useRef<HTMLInputElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const depositRef = useRef<HTMLInputElement>(null);
  const paymentGroupRef = useRef<HTMLDivElement>(null);
  const pendingTimerRef = useRef<number | null>(null);
  const canSubmitRef = useRef(canSubmit);
  const hasUnconfirmedPriceChangeRef = useRef(hasUnconfirmedPriceChange);

  useEffect(() => {
    canSubmitRef.current = canSubmit;
    hasUnconfirmedPriceChangeRef.current = hasUnconfirmedPriceChange;
    if ((!canSubmit || hasUnconfirmedPriceChange) && pendingTimerRef.current !== null) {
      window.clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
  }, [canSubmit, hasUnconfirmedPriceChange]);

  // Cancel any pending local validation callback on unmount
  useEffect(() => {
    return () => {
      if (pendingTimerRef.current !== null) {
        window.clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
    };
  }, []);

  // Move focus cleanly into desktop editor when opened (so Escape works immediately)
  useEffect(() => {
    if (!autoFocusFirstField) {
      return;
    }
    const timer = window.setTimeout(() => {
      nameRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [autoFocusFirstField]);

  const effectiveManualPriceStr = (activePriceMinor / 100).toFixed(2);
  const evaluation = evaluateManualBookingDraft(
    draft,
    effectiveManualPriceStr,
    locale
  );

  const showError = (field: keyof typeof evaluation.errors) =>
    submittedOnce ||
    touched[field] ||
    (field === "depositInput" && hasUnconfirmedPriceChange)
      ? evaluation.errors[field]
      : undefined;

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
  const operatingDateLabel = formatDate(slot.operatingDate, locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    numberingSystem: "latn",
  });

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (isPending || !canSubmitRef.current || hasUnconfirmedPriceChangeRef.current) {
      return;
    }
    setSubmittedOnce(true);
    setPreviewSuccess(null);

    if (!evaluation.isValid) {
      if (evaluation.errors.customerName) {
        nameRef.current?.focus();
      } else if (evaluation.errors.customerPhone) {
        phoneRef.current?.focus();
      } else if (evaluation.errors.paymentIntent) {
        paymentGroupRef.current?.querySelector<HTMLInputElement>("input")?.focus();
      } else if (evaluation.errors.depositInput) {
        depositRef.current?.focus();
      }
      return;
    }

    setIsPending(true);
    const snapshotPaidMinor = evaluation.paidMinor;
    const snapshotRemainingMinor = evaluation.remainingMinor;
    const snapshotConflict = conflictMode;
    const snapshotPriceMinor = activePriceMinor;

    pendingTimerRef.current = window.setTimeout(() => {
      pendingTimerRef.current = null;
      if (!canSubmitRef.current || hasUnconfirmedPriceChangeRef.current) {
        setIsPending(false);
        return;
      }
      setIsPending(false);

      // Consume conflict only once resolved; avoid repeating 450 -> 450
      if (
        snapshotConflict === "price_changed" &&
        snapshotPriceMinor !== SIMULATED_NEW_PRICE_MINOR
      ) {
        setActiveConflict("price_changed");
        return;
      }
      if (
        snapshotConflict !== "none" &&
        snapshotConflict !== "price_changed"
      ) {
        setActiveConflict(snapshotConflict);
        return;
      }

      const paidText = formatMinorCurrency(snapshotPaidMinor, locale);
      const dueText = formatMinorCurrency(snapshotRemainingMinor, locale);
      const msg =
        locale === "ar"
          ? `تم التحقق محلياً (${paidText} مدفوع / ${dueText} متبقي) — لم يُنشأ حجز فعلي.`
          : `Validated locally (${paidText} paid / ${dueText} remaining) — no real booking created.`;
      setPreviewSuccess(msg);
      onDraftValidated(msg);
    }, 280);
  };

  const acceptPriceChange = () => {
    setAcknowledgedPriceMinor(SIMULATED_NEW_PRICE_MINOR);
    if (!onPriceAccepted) {
      setLocalOverrideMinor(SIMULATED_NEW_PRICE_MINOR);
    }
    setActiveConflict("none");
    setPreviewSuccess(null);
    onPriceAccepted?.(slot.id, SIMULATED_NEW_PRICE_MINOR);
    onConflictConsumed?.();
  };

  const confirmRefreshedPrice = () => {
    setAcknowledgedPriceMinor(serverPriceMinor);
    setPreviewSuccess(null);
  };

  const handleRefreshAndRecover = () => {
    onRefreshSchedule();
    setActiveConflict("none");
    setPreviewSuccess(null);
    onConflictConsumed?.();
  };

  const handleRetryFailed = () => {
    setActiveConflict("none");
    setPreviewSuccess(null);
    onConflictConsumed?.();
  };

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      {!hideHeader ? (
        <div className="border-b border-[var(--sf-divider)] pb-3">
          <h3 className="text-base font-bold text-[var(--sf-text)]">
            {copy.editorTitle}
          </h3>
          <p className="mt-1 text-xs font-medium text-[var(--sf-warning)]">
            {copy.editorDraftOnlyWarning}
          </p>
        </div>
      ) : (
        <p className="text-xs font-medium text-[var(--sf-warning)]">
          {copy.editorDraftOnlyWarning}
        </p>
      )}

      {/* Persistent Anchor Summary (keeps venue, pitch, actual date, time & manual price visible) */}
      <div className="rounded-[var(--sf-radius-control)] border-2 border-[var(--sf-action)] bg-[var(--sf-surface-selected)] p-3 text-xs space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-[var(--sf-text)]">
            {venueName} · {pitch.name}
          </span>
          <span className="sf-bidi-isolate sf-tabular rounded-[var(--sf-radius-xs)] bg-[var(--sf-surface)] px-2 py-0.5 font-bold text-[var(--sf-action)]">
            {formatMinorCurrency(activePriceMinor, locale)}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[var(--sf-text)]">
          <span>
            <strong>{copy.detailActualDate}:</strong> {actualDateLabel}
          </span>
          <span className="font-semibold">
            <bdi dir="ltr" className="sf-tabular inline-block">
              {startLabel}–{endLabel}
            </bdi>
          </span>
          {slot.durationMinutes ? (
            <span className="sf-tabular text-[var(--sf-text-secondary)]">
              ({slot.durationMinutes} {copy.detailMinutesUnit})
            </span>
          ) : null}
        </div>
        {slot.isOvernightRollover ? (
          <p className="text-[11px] font-medium text-[var(--sf-text-secondary)]">
            {copy.detailOperatingDate}: {operatingDateLabel}
          </p>
        ) : null}
      </div>

      {/* Refreshed Authoritative Price Change Reconfirmation */}
      {hasUnconfirmedPriceChange ? (
        <div className="space-y-2">
          <InlineAlert
            tone="warning"
            title={copy.refreshPriceChangedTitle}
            description={copy.refreshPriceChangedBody
              .replace("{newPrice}", formatMinorCurrency(serverPriceMinor, locale))
              .replace(
                "{oldPrice}",
                formatMinorCurrency(acknowledgedPriceMinor, locale)
              )}
          />
          <Button variant="primary" fullWidth onClick={confirmRefreshedPrice}>
            {copy.conflictAcceptNewPrice}
          </Button>
        </div>
      ) : null}

      {/* Active Conflict Recovery Alerts */}
      {activeConflict === "slot_unavailable" ? (
        <div className="space-y-2">
          <InlineAlert
            tone="danger"
            title={copy.conflictUnavailableTitle}
            description={copy.conflictUnavailableBody}
          />
          <Button variant="outline" fullWidth onClick={handleRefreshAndRecover}>
            {copy.conflictReloadLabel}
          </Button>
        </div>
      ) : null}

      {activeConflict === "price_changed" ? (
        <div className="space-y-2">
          <InlineAlert
            tone="warning"
            title={copy.conflictPriceTitle}
            description={copy.conflictPriceBody
              .replace(
                "{newPrice}",
                formatMinorCurrency(SIMULATED_NEW_PRICE_MINOR, locale)
              )
              .replace(
                "{oldPrice}",
                formatMinorCurrency(activePriceMinor, locale)
              )}
          />
          <Button variant="primary" fullWidth onClick={acceptPriceChange}>
            {copy.conflictAcceptNewPrice}
          </Button>
        </div>
      ) : null}

      {activeConflict === "slot_locked" ? (
        <div className="space-y-2">
          <InlineAlert
            tone="warning"
            title={copy.conflictLockedTitle}
            description={copy.conflictLockedBody}
          />
          <Button variant="outline" fullWidth onClick={handleRefreshAndRecover}>
            {copy.conflictReloadLabel}
          </Button>
        </div>
      ) : null}

      {activeConflict === "operation_failed" ? (
        <div className="space-y-2">
          <InlineAlert
            tone="danger"
            title={copy.conflictFailedTitle}
            description={copy.conflictFailedBody}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={handleRetryFailed}>
              {copy.conflictRetryLabel}
            </Button>
            <Button variant="quiet" onClick={handleRefreshAndRecover}>
              {copy.conflictReloadLabel}
            </Button>
          </div>
        </div>
      ) : null}

      {previewSuccess ? (
        <InlineAlert
          tone="info"
          title={copy.editorPreviewSuccessTitle}
          description={copy.editorPreviewSuccessBody}
        />
      ) : null}

      {/* Form Inputs */}
      <TextField
        ref={nameRef}
        label={copy.editorCustomerName}
        required
        value={draft.customerName}
        error={showError("customerName")}
        onChange={(e) => {
          setDraft((d) => ({ ...d, customerName: e.target.value }));
          setPreviewSuccess(null);
        }}
        onBlur={() => setTouched((t) => ({ ...t, customerName: true }))}
        placeholder={
          locale === "ar" ? "مثال: محمد عبد الرحمن" : "e.g. Mohamed Abdelrahman"
        }
      />

      <PhoneField
        ref={phoneRef}
        label={copy.editorCustomerPhone}
        required
        value={draft.customerPhone}
        error={showError("customerPhone")}
        onChange={(e) => {
          setDraft((d) => ({ ...d, customerPhone: e.target.value }));
          setPreviewSuccess(null);
        }}
        onBlur={() => setTouched((t) => ({ ...t, customerPhone: true }))}
        placeholder="01000000000"
      />

      {/* Explicit Payment Intent (NO preselection!) */}
      <div ref={paymentGroupRef}>
        <RadioChoiceGroup
          name={`payment-intent-${slot.id}`}
          legend={copy.editorPaymentLegend}
          value={draft.paymentIntent}
          error={showError("paymentIntent")}
          onChange={(val) => {
            const nextIntent = val as PaymentIntent;
            setDraft((d) => ({
              ...d,
              paymentIntent: nextIntent,
              depositInput: nextIntent === "deposit" ? d.depositInput : "",
            }));
            setTouched((t) => ({ ...t, paymentIntent: true }));
            setPreviewSuccess(null);
          }}
          options={[
            {
              value: "unpaid",
              label: copy.editorPaymentUnpaid,
              description: copy.editorPaymentUnpaidDesc,
            },
            {
              value: "deposit",
              label: copy.editorPaymentDeposit,
              description: copy.editorPaymentDepositDesc,
            },
            {
              value: "full",
              label: copy.editorPaymentFull,
              description: copy.editorPaymentFullDesc,
            },
          ]}
        />
      </div>

      {draft.paymentIntent === "deposit" ? (
        <MoneyField
          ref={depositRef}
          label={copy.editorDepositLabel}
          currencyUnit={locale === "ar" ? "ج.م" : "EGP"}
          required
          hint={
            activePriceMinor === 40000
              ? copy.editorDepositHint
              : locale === "ar"
              ? `مثال لـ ${Math.floor(activePriceMinor / 100)}: أدخل 100 ليبقى ${Math.floor(Math.max(0, activePriceMinor - 10000) / 100)} متبقياً.`
              : `Example for ${Math.floor(activePriceMinor / 100)}: enter 100 to leave ${Math.floor(Math.max(0, activePriceMinor - 10000) / 100)} remaining.`
          }
          value={draft.depositInput}
          error={showError("depositInput")}
          onChange={(e) => {
            setDraft((d) => ({ ...d, depositInput: e.target.value }));
            setPreviewSuccess(null);
          }}
          onBlur={() => setTouched((t) => ({ ...t, depositInput: true }))}
          placeholder="100"
        />
      ) : null}

      {/* Exact Balance Breakdown */}
      {draft.paymentIntent !== "" && evaluation.remainingMinor !== null ? (
        <div
          aria-live="polite"
          className="rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-3 text-xs space-y-2"
        >
          <p className="font-semibold text-[var(--sf-text-secondary)]">
            {copy.editorBalanceLabel}
          </p>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <span className="block text-[var(--sf-text-secondary)]">
                {copy.colManualPrice}
              </span>
              <span className="sf-bidi-isolate sf-tabular font-bold text-[var(--sf-text)]">
                {formatMinorCurrency(activePriceMinor, locale)}
              </span>
            </div>
            <div>
              <span className="block text-[var(--sf-text-secondary)]">
                {copy.editorPaidNowLabel}
              </span>
              <span className="sf-bidi-isolate sf-tabular font-bold text-[var(--sf-success)]">
                {formatMinorCurrency(evaluation.paidMinor, locale)}
              </span>
            </div>
            <div>
              <span className="block text-[var(--sf-text-secondary)]">
                {copy.editorRemainingLabel}
              </span>
              <span className="sf-bidi-isolate sf-tabular font-bold text-[var(--sf-text)]">
                {formatMinorCurrency(evaluation.remainingMinor, locale)}
              </span>
            </div>
          </div>
        </div>
      ) : null}

      <div className="pb-4">
        <TextField
          label={copy.editorNotesLabel}
          hint={copy.editorNotesHint}
          value={draft.notes}
          onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
        />
      </div>

      {/* Sticky Reachable Actions */}
      <div className="sticky bottom-0 flex flex-col gap-2 border-t border-[var(--sf-divider)] bg-[var(--sf-surface)] pb-1 pt-3">
        <Button
          type="submit"
          variant="primary"
          fullWidth
          isPending={isPending}
          pendingLabel={copy.editorSubmittingLabel}
          disabled={
            !canSubmit ||
            hasUnconfirmedPriceChange ||
            activeConflict === "slot_unavailable" ||
            activeConflict === "slot_locked"
          }
        >
          {copy.editorSubmitLabel}
        </Button>
        <Button type="button" variant="outline" fullWidth onClick={onCancel}>
          {copy.editorCancelLabel}
        </Button>
      </div>
    </form>
  );
}
