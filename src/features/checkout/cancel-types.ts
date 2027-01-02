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
}

export function buildCancelBookingSnapshot(booking: PlayerBooking): CancelBookingSnapshot {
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
