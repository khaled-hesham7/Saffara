/**
 * Pure, browser-safe types and validation helpers for Player 3 transfer reference submission.
 * Zero server-only imports, zero fake recipient data, zero persistence helpers.
 */

export const SUPPORTED_TRANSFER_METHODS = [
  "instapay",
  "bank_transfer",
  "vodafone_cash",
] as const;

export type SupportedTransferMethod = (typeof SUPPORTED_TRANSFER_METHODS)[number];

const TRANSFER_METHOD_SET = new Set<string>(SUPPORTED_TRANSFER_METHODS);

export function isSupportedTransferMethod(
  value: unknown
): value is SupportedTransferMethod {
  return typeof value === "string" && TRANSFER_METHOD_SET.has(value);
}

export const MAX_TRANSACTION_REFERENCE_LENGTH = 100;

export type TransactionReferenceValidation =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly reason: "required" | "too_long" | "invalid_chars" };

// Disallow ASCII control characters (0x00-0x1F, 0x7F)
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;

/**
 * Validates and trims a player-entered transfer reference without logging or persisting it.
 */
export function normalizeTransactionReference(
  raw: unknown
): TransactionReferenceValidation {
  if (typeof raw !== "string") {
    return { ok: false, reason: "required" };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, reason: "required" };
  }
  if (CONTROL_CHARS_RE.test(trimmed)) {
    return { ok: false, reason: "invalid_chars" };
  }
  if (trimmed.length > MAX_TRANSACTION_REFERENCE_LENGTH) {
    return { ok: false, reason: "too_long" };
  }
  return { ok: true, value: trimmed };
}

export interface VerifiedTransferRecipient {
  readonly method: SupportedTransferMethod;
  readonly currency: string;
  readonly recipientScope: "platform" | "venue";
  readonly accountLabel: string;
  readonly destinationValue: string;
  readonly bankName?: string | null;
}

export interface ReviewedBookingPeriodSnapshot {
  readonly id: number;
  readonly operatingDate: string;
  readonly startTime: string;
  readonly endTime: string;
  readonly durationMinutes: number;
  readonly priceMinorUnits: number;
}

export interface ReviewedBookingPaymentSnapshot {
  readonly currency: string;
  readonly totalMinorUnits: number;
  readonly depositMinorUnits: number;
  readonly slotIds: readonly number[];
  readonly operatingDate: string;
  readonly periods: readonly ReviewedBookingPeriodSnapshot[];
}

export function findVerifiedRecipient(
  recipients: readonly VerifiedTransferRecipient[],
  method: SupportedTransferMethod,
  currency: string
): VerifiedTransferRecipient | null {
  const normCurrency = currency.trim().toUpperCase();
  return (
    recipients.find(
      (r) => r.method === method && r.currency.trim().toUpperCase() === normCurrency
    ) ?? null
  );
}
