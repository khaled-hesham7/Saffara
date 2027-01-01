import {
  classifyBookingPayments,
  fetchPlayerBookingDetail,
  type PlayerBooking,
} from "../adapters/booking-adapter";
import {
  fetchSubmitPaymentReference,
  type SubmittedPaymentClaim,
} from "../adapters/payment-adapter";
import {
  findVerifiedRecipient,
  isSupportedTransferMethod,
  normalizeTransactionReference,
  type ReviewedBookingPaymentSnapshot,
  type SupportedTransferMethod,
  type VerifiedTransferRecipient,
} from "../payment-types";
import { getVerifiedTransferRecipientsForBooking } from "../transfer-recipients";
import type { Locale } from "@/i18n/config";
import type { Result } from "@/lib/results";

const CURRENCY_CODE_RE = /^[A-Z]{3}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK_HM_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

export interface SubmitPaymentReferenceInput {
  readonly locale: Locale;
  readonly bookingId: number;
  readonly paymentMethod: SupportedTransferMethod;
  readonly transactionId: string;
  readonly reviewedSnapshot: ReviewedBookingPaymentSnapshot;
  /** True only when the user explicitly acknowledged a price/terms mismatch banner. */
  readonly priceMismatchAcknowledged?: boolean;
  /** Indicates whether the UI displayed the informational price_mismatch query notice. */
  readonly hadPriceMismatchHint?: boolean;
}

export type SubmitPaymentActionResult =
  | {
      readonly status: "submitted" | "replayed";
      readonly claim: {
        readonly paymentCode: string;
        readonly amount: string;
        readonly currency: string;
        readonly status: SubmittedPaymentClaim["status"];
      };
      readonly booking: PlayerBooking;
    }
  | {
      readonly status: "recipient_unavailable";
      readonly booking: PlayerBooking | null;
    }
  | {
      readonly status: "already_submitted";
      readonly booking: PlayerBooking;
    }
  | {
      readonly status: "review_changed";
      readonly booking: PlayerBooking;
    }
  | {
      readonly status: "hold_expired";
      readonly booking: PlayerBooking;
    }
  | {
      readonly status: "payments_unloaded";
      readonly booking: PlayerBooking;
    }
  | {
      readonly status: "ambiguous";
      readonly booking: PlayerBooking | null;
    }
  | {
      readonly status: "error";
      readonly code:
        | "forbidden_origin"
        | "unauthorized"
        | "forbidden"
        | "invalid_request"
        | "not_found"
        | "conflict"
        | "validation_error"
        | "rate_limited"
        | "config_error"
        | "mismatch_ack_required"
        | "upstream_error";
      readonly statusCode: number;
    };

export interface SubmitPaymentActionDeps {
  verifyOrigin(): Promise<boolean>;
  readActivePlayerToken(): Promise<
    | { readonly status: "ok"; readonly token: string }
    | { readonly status: "unauthorized" }
    | { readonly status: "forbidden" }
  >;
  isApiConfigured(): boolean;
  getBooking(bookingId: number, token: string): Promise<Result<PlayerBooking>>;
  getVerifiedRecipients(
    booking: Pick<PlayerBooking, "id" | "currency" | "venue">
  ): readonly VerifiedTransferRecipient[];
  submitPayment(
    input: {
      readonly bookingId: number;
      readonly paymentMethod: SupportedTransferMethod;
      readonly transactionId: string;
    },
    token: string
  ): Promise<Result<SubmittedPaymentClaim>>;
  revalidatePublicPitch(pitchId: number): void;
  nowMs(): number;
}

function normalizeHm(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const m = raw.trim().match(CLOCK_HM_RE);
  if (!m) return null;
  return `${m[1]}:${m[2]}`;
}

function doesSnapshotMatchBooking(
  snapshot: unknown,
  booking: PlayerBooking
): boolean {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return false;
  }
  const s = snapshot as Record<string, unknown>;
  if (typeof s.currency !== "string" || !CURRENCY_CODE_RE.test(s.currency.trim().toUpperCase())) {
    return false;
  }
  if (s.currency.trim().toUpperCase() !== booking.currency) {
    return false;
  }
  if (
    typeof s.totalMinorUnits !== "number" ||
    s.totalMinorUnits !== booking.totalMinorUnits ||
    typeof s.depositMinorUnits !== "number" ||
    s.depositMinorUnits !== booking.depositMinorUnits
  ) {
    return false;
  }
  if (
    typeof s.operatingDate !== "string" ||
    !ISO_DATE_RE.test(s.operatingDate.trim()) ||
    s.operatingDate.trim() !== (booking.slot.operatingDate ?? booking.slots[0]?.operatingDate)
  ) {
    return false;
  }
  if (!Array.isArray(s.slotIds) || s.slotIds.length !== booking.slotIds.length) {
    return false;
  }
  if (s.slotIds.some((id, idx) => id !== booking.slotIds[idx])) {
    return false;
  }
  if (!Array.isArray(s.periods) || s.periods.length !== booking.slots.length) {
    return false;
  }
  for (let i = 0; i < booking.slots.length; i++) {
    const expected = booking.slots[i];
    const raw = s.periods[i];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return false;
    }
    const p = raw as Record<string, unknown>;
    if (
      p.id !== expected.id ||
      typeof p.operatingDate !== "string" ||
      p.operatingDate.trim() !== expected.operatingDate ||
      normalizeHm(p.startTime) !== normalizeHm(expected.startTime) ||
      normalizeHm(p.endTime) !== normalizeHm(expected.endTime) ||
      p.durationMinutes !== expected.durationMinutes ||
      p.priceMinorUnits !== expected.priceMinorUnits
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Pure server-side execution core for Player 3 transfer reference submission.
 * Always called through the thin `"use server"` wrapper without client-supplied overrides.
 */
export async function runSubmitPaymentReference(
  input: SubmitPaymentReferenceInput,
  deps: SubmitPaymentActionDeps
): Promise<SubmitPaymentActionResult> {
  // 1. CSRF / Origin check
  if (!(await deps.verifyOrigin())) {
    return { status: "error", code: "forbidden_origin", statusCode: 403 };
  }

  // 2. Active player authentication check
  const auth = await deps.readActivePlayerToken();
  if (auth.status === "unauthorized") {
    return { status: "error", code: "unauthorized", statusCode: 401 };
  }
  if (auth.status === "forbidden") {
    return { status: "error", code: "forbidden", statusCode: 403 };
  }

  // 3. Input shape validation
  if (!Number.isSafeInteger(input.bookingId) || input.bookingId <= 0) {
    return { status: "error", code: "invalid_request", statusCode: 400 };
  }
  if (!isSupportedTransferMethod(input.paymentMethod)) {
    return { status: "error", code: "validation_error", statusCode: 422 };
  }
  const refCheck = normalizeTransactionReference(input.transactionId);
  if (!refCheck.ok) {
    return { status: "error", code: "validation_error", statusCode: 422 };
  }

  // 4. Require explicit acknowledgment when the informational price_mismatch notice was shown
  if (input.hadPriceMismatchHint && !input.priceMismatchAcknowledged) {
    return { status: "error", code: "mismatch_ack_required", statusCode: 409 };
  }

  if (!deps.isApiConfigured()) {
    return { status: "error", code: "config_error", statusCode: 503 };
  }

  // 5. Re-read authoritative private booking (A48) before ANY write
  const freshRes = await deps.getBooking(input.bookingId, auth.token);
  if (!freshRes.ok) {
    if (freshRes.error.status === 401) {
      return { status: "error", code: "unauthorized", statusCode: 401 };
    }
    if (freshRes.error.status === 403) {
      return { status: "error", code: "forbidden", statusCode: 403 };
    }
    if (freshRes.error.status === 404) {
      return { status: "error", code: "not_found", statusCode: 404 };
    }
    if (freshRes.error.status === 429) {
      return { status: "error", code: "rate_limited", statusCode: 429 };
    }
    return { status: "error", code: "upstream_error", statusCode: freshRes.error.status || 502 };
  }
  const freshBooking = freshRes.data;

  // 6. Verify reviewed amounts, currency, dates, and exact periods match fresh A48
  if (!doesSnapshotMatchBooking(input.reviewedSnapshot, freshBooking)) {
    return { status: "review_changed", booking: freshBooking };
  }

  // 7. Never assume missing payments means no prior claim
  const classified = classifyBookingPayments(freshBooking.payments);
  if (!classified.loaded) {
    return { status: "payments_unloaded", booking: freshBooking };
  }

  // 8. If an active non-cash claim already exists, return it instead of re-posting
  if (classified.activeNonCashClaim) {
    return { status: "already_submitted", booking: freshBooking };
  }

  // 9. Verify booking eligibility and active deadline
  if (
    freshBooking.status !== "pending_payment" ||
    freshBooking.paidMinorUnits !== 0 ||
    freshBooking.depositMinorUnits <= 0 ||
    freshBooking.depositMinorUnits > freshBooking.totalMinorUnits
  ) {
    return { status: "hold_expired", booking: freshBooking };
  }
  if (!freshBooking.lockedUntil) {
    return { status: "hold_expired", booking: freshBooking };
  }
  const deadlineMs = Date.parse(freshBooking.lockedUntil);
  if (!Number.isFinite(deadlineMs) || deadlineMs <= deps.nowMs()) {
    return { status: "hold_expired", booking: freshBooking };
  }

  // 10. Enforce verified transfer recipient server-side (ZERO A49 writes without it!)
  const verifiedRecipients = deps.getVerifiedRecipients(freshBooking);
  const recipient = findVerifiedRecipient(
    verifiedRecipients,
    input.paymentMethod,
    freshBooking.currency
  );
  if (!recipient) {
    return { status: "recipient_unavailable", booking: freshBooking };
  }

  // 11. Submit ONCE (strictly non-retryable, never logs transaction_id)
  const submitRes = await deps.submitPayment(
    {
      bookingId: freshBooking.id,
      paymentMethod: input.paymentMethod,
      transactionId: refCheck.value,
    },
    auth.token
  );

  if (!submitRes.ok) {
    const code = submitRes.error.code;
    const status = submitRes.error.status ?? 0;

    if (
      code === "timeout" ||
      code === "network_error" ||
      code === "invalid_response" ||
      status >= 500 ||
      status === 0
    ) {
      // Read-only reconciliation via fresh A48 — NEVER retry the POST!
      const checkRes = await deps.getBooking(freshBooking.id, auth.token);
      if (checkRes.ok) {
        const afterClassified = classifyBookingPayments(checkRes.data.payments);
        const found = afterClassified.loaded ? afterClassified.activeNonCashClaim : null;
        if (
          found &&
          found.currency === freshBooking.currency &&
          found.amountMinorUnits === freshBooking.depositMinorUnits
        ) {
          return {
            status: "replayed",
            claim: {
              paymentCode: found.paymentCode,
              amount: found.amount,
              currency: found.currency,
              status: found.status,
            },
            booking: checkRes.data,
          };
        }
        return { status: "ambiguous", booking: checkRes.data };
      }
      return { status: "ambiguous", booking: null };
    }

    if (status === 401) return { status: "error", code: "unauthorized", statusCode: 401 };
    if (status === 403) return { status: "error", code: "forbidden", statusCode: 403 };
    if (status === 404) return { status: "error", code: "not_found", statusCode: 404 };
    if (status === 409) return { status: "error", code: "conflict", statusCode: 409 };
    if (status === 422) return { status: "error", code: "validation_error", statusCode: 422 };
    if (status === 429) return { status: "error", code: "rate_limited", statusCode: 429 };
    return { status: "error", code: "upstream_error", statusCode: status || 502 };
  }

  // 12. Re-read authoritative A48 (since submit() does NOT eager-load payments!)
  const reloadedRes = await deps.getBooking(freshBooking.id, auth.token);
  const authoritativeBooking = reloadedRes.ok ? reloadedRes.data : submitRes.data.booking;

  // Revalidate only the applicable public pitch availability tag (never cache private data)
  deps.revalidatePublicPitch(authoritativeBooking.pitch.id);

  return {
    status: submitRes.data.wasCreated ? "submitted" : "replayed",
    claim: {
      paymentCode: submitRes.data.paymentCode,
      amount: submitRes.data.amount,
      currency: submitRes.data.currency,
      status: submitRes.data.status,
    },
    booking: authoritativeBooking,
  };
}

/** Default production dependency wiring (used strictly by the Server Action wrapper). */
export const defaultSubmitPaymentDeps: Omit<
  SubmitPaymentActionDeps,
  "verifyOrigin" | "readActivePlayerToken" | "isApiConfigured" | "revalidatePublicPitch"
> = {
  getBooking: (bookingId, token) => fetchPlayerBookingDetail(bookingId, token),
  getVerifiedRecipients: (booking) => getVerifiedTransferRecipientsForBooking(booking),
  submitPayment: (input, token) => fetchSubmitPaymentReference(input, token),
  nowMs: () => Date.now(),
};
