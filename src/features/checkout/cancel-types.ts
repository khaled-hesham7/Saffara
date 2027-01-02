/**
 * Pure, browser-safe types and validation helpers for Player 4b booking cancellation.
 * Zero server-only imports, zero storage/URL persistence helpers.
 */

import type { PlayerBooking, PlayerBookingStatus } from "./adapters/booking-adapter";

export const MAX_CANCEL_REASON_LENGTH = 255;

// Disallow ASCII control characters (0x00-0x1F except tab/newline? reject all control chars for safety)
const DISALLOWED_CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

export type CancelReasonValidation =
  | { readonly ok: true; readonly value: string | null }
  | { readonly ok: false; readonly reason: "too_long" | "invalid_chars" };

/**
 * Validates and trims an optional cancellation reason.
 * Blank reasons normalize to `null` (omitted from payload so Laravel supplies default).
 */
export function normalizeCancelReason(raw: unknown): CancelReasonValidation {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw !== "string") {
    return { ok: false, reason: "invalid_chars" };
  }
  if (DISALLOWED_CONTROL_RE.test(raw)) {
    return { ok: false, reason: "invalid_chars" };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }
  if (trimmed.length > MAX_CANCEL_REASON_LENGTH) {
    return { ok: false, reason: "too_long" };
  }
  return { ok: true, value: trimmed };
}

export interface CancelBookingPaymentSnapshot {
  readonly paymentType: string;
  readonly paymentMethod: string;
  readonly status: string;
  readonly amountMinorUnits: number;
  readonly currency: string;
  readonly precision: number;
  readonly isPaid: boolean;
}

export interface CancelBookingPeriodSnapshot {
  readonly id: number;
  readonly operatingDate: string;
  readonly startTime: string;
  readonly endTime: string;
  readonly durationMinutes: number;
  readonly priceMinorUnits: number;
}

export interface CancelBookingSnapshot {
  readonly bookingId: number;
  readonly pitchId: number;
  readonly status: PlayerBookingStatus;
  readonly currency: string;
  readonly totalMinorUnits: number;
  readonly depositMinorUnits: number;
  readonly paidMinorUnits: number;
  readonly remainingMinorUnits: number;
  readonly slotIds: readonly number[];
  readonly periods: readonly CancelBookingPeriodSnapshot[];
  /** Distinguishes unloaded payments (`false`, `payments: null`) from empty (`true`, `payments: []`). */
  readonly paymentsLoaded: boolean;
  /** Normalized non-sensitive payment state controlling warnings (e.g. pending transfer / cash). */
  readonly payments: readonly CancelBookingPaymentSnapshot[] | null;
}

function normalizePaymentSnapshotEntry(p: {
  readonly paymentType: string;
  readonly paymentMethod: string;
  readonly status: string;
  readonly amountMinorUnits: number;
  readonly currency: string;
  readonly precision: number;
  readonly isPaid: boolean;
}): CancelBookingPaymentSnapshot {
  return {
    paymentType: p.paymentType.trim().toLowerCase(),
    paymentMethod: p.paymentMethod.trim().toLowerCase(),
    status: p.status.trim().toLowerCase(),
    amountMinorUnits: p.amountMinorUnits,
    currency: p.currency.trim().toUpperCase(),
    precision: p.precision,
    isPaid: p.isPaid,
  };
}

function sortPaymentSnapshots(
  entries: readonly CancelBookingPaymentSnapshot[]
): CancelBookingPaymentSnapshot[] {
  return [...entries].sort((a, b) => {
    const ka = `${a.paymentType}|${a.paymentMethod}|${a.status}|${a.currency}|${a.precision}|${a.amountMinorUnits}|${a.isPaid ? 1 : 0}`;
    const kb = `${b.paymentType}|${b.paymentMethod}|${b.status}|${b.currency}|${b.precision}|${b.amountMinorUnits}|${b.isPaid ? 1 : 0}`;
    return ka.localeCompare(kb);
  });
}

function normalizeBookingPaymentsForSnapshot(
  payments: PlayerBooking["payments"]
): readonly CancelBookingPaymentSnapshot[] | null {
  if (!payments) {
    return null;
  }
  return sortPaymentSnapshots(
    payments.map((p) =>
      normalizePaymentSnapshotEntry({
        paymentType: p.paymentType,
        paymentMethod: p.paymentMethod,
        status: p.status,
        amountMinorUnits: p.amountMinorUnits,
        currency: p.currency,
        precision: p.precision,
        isPaid: p.paidAt !== null,
      })
    )
  );
}

export function buildCancelBookingSnapshot(booking: PlayerBooking): CancelBookingSnapshot {
  const normalizedPayments = normalizeBookingPaymentsForSnapshot(booking.payments);
  return {
    bookingId: booking.id,
    pitchId: booking.pitch.id,
    status: booking.status,
    currency: booking.currency,
    totalMinorUnits: booking.totalMinorUnits,
    depositMinorUnits: booking.depositMinorUnits,
    paidMinorUnits: booking.paidMinorUnits,
    remainingMinorUnits: booking.remainingMinorUnits,
    slotIds: booking.slotIds,
    periods: booking.slots.map((s) => ({
      id: s.id,
      operatingDate: s.operatingDate,
      startTime: s.startTime,
      endTime: s.endTime,
      durationMinutes: s.durationMinutes,
      priceMinorUnits: s.priceMinorUnits,
    })),
    paymentsLoaded: normalizedPayments !== null,
    payments: normalizedPayments,
  };
}

function normalizeHm(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const m = raw.trim().match(/^([01]\d|2[0-3]):([0-5]\d)/);
  return m ? `${m[1]}:${m[2]}` : null;
}

export function doesCancelSnapshotMatchBooking(
  snapshot: unknown,
  booking: PlayerBooking
): boolean {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return false;
  }
  const s = snapshot as Record<string, unknown>;
  if (
    s.bookingId !== booking.id ||
    s.pitchId !== booking.pitch.id ||
    s.status !== booking.status ||
    typeof s.currency !== "string" ||
    s.currency.trim().toUpperCase() !== booking.currency ||
    s.totalMinorUnits !== booking.totalMinorUnits ||
    s.depositMinorUnits !== booking.depositMinorUnits ||
    s.paidMinorUnits !== booking.paidMinorUnits ||
    s.remainingMinorUnits !== booking.remainingMinorUnits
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
    const exp = booking.slots[i];
    const raw = s.periods[i];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      return false;
    }
    const p = raw as Record<string, unknown>;
    if (
      p.id !== exp.id ||
      typeof p.operatingDate !== "string" ||
      p.operatingDate.trim() !== exp.operatingDate ||
      normalizeHm(p.startTime) !== normalizeHm(exp.startTime) ||
      normalizeHm(p.endTime) !== normalizeHm(exp.endTime) ||
      p.durationMinutes !== exp.durationMinutes ||
      p.priceMinorUnits !== exp.priceMinorUnits
    ) {
      return false;
    }
  }
  // P4b-A: Strictly require normalized payment state (distinguishing unloaded null from empty []).
  if (typeof s.paymentsLoaded !== "boolean") {
    return false;
  }
  const expectedPayments = normalizeBookingPaymentsForSnapshot(booking.payments);
  if (expectedPayments === null) {
    if (s.paymentsLoaded !== false || s.payments !== null) {
      return false;
    }
  } else {
    if (
      s.paymentsLoaded !== true ||
      !Array.isArray(s.payments) ||
      s.payments.length !== expectedPayments.length
    ) {
      return false;
    }
    const parsedIncoming: CancelBookingPaymentSnapshot[] = [];
    for (const raw of s.payments) {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        return false;
      }
      const p = raw as Record<string, unknown>;
      if (
        typeof p.paymentType !== "string" ||
        typeof p.paymentMethod !== "string" ||
        typeof p.status !== "string" ||
        typeof p.amountMinorUnits !== "number" ||
        !Number.isSafeInteger(p.amountMinorUnits) ||
        typeof p.currency !== "string" ||
        typeof p.precision !== "number" ||
        !Number.isInteger(p.precision) ||
        typeof p.isPaid !== "boolean"
      ) {
        return false;
      }
      parsedIncoming.push(
        normalizePaymentSnapshotEntry({
          paymentType: p.paymentType,
          paymentMethod: p.paymentMethod,
          status: p.status,
          amountMinorUnits: p.amountMinorUnits,
          currency: p.currency,
          precision: p.precision,
          isPaid: p.isPaid,
        })
      );
    }
    const sortedIncoming = sortPaymentSnapshots(parsedIncoming);
    for (let i = 0; i < expectedPayments.length; i++) {
      const a = sortedIncoming[i];
      const b = expectedPayments[i];
      if (
        a.paymentType !== b.paymentType ||
        a.paymentMethod !== b.paymentMethod ||
        a.status !== b.status ||
        a.amountMinorUnits !== b.amountMinorUnits ||
        a.currency !== b.currency ||
        a.precision !== b.precision ||
        a.isPaid !== b.isPaid
      ) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Returns true ONLY when the authoritative payments list is loaded and contains
 * a completed non-refund cash payment (which Laravel blocks from online player cancellation).
 */
export function hasCompletedCashPayment(booking: PlayerBooking): boolean {
  if (!booking.payments) return false;
  return booking.payments.some(
    (p) =>
      p.paymentType !== "refund" &&
      p.paymentMethod === "cash" &&
      p.status === "completed"
  );
}
