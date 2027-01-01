/**
 * Pure, browser-safe comparison helpers shared by server checkout adapters and
 * client UI recovery paths (Player 2 / P2-G / P2-I).
 * Zero server-only imports or transport dependencies.
 */

export type BookingQuoteMismatchField =
  | "pitch"
  | "slot_ids"
  | "period_count"
  | "duration_minutes"
  | "currency"
  | "total_price"
  | "deposit_amount"
  | "slot_prices"
  | "slot_times"
  | "slot_dates";

export interface ComparablePeriodSchedule {
  readonly id: number;
  readonly operatingDate: string;
  readonly startTime: string;
  readonly endTime: string;
  readonly durationMinutes: number;
}

export interface ComparableQuoteItem extends ComparablePeriodSchedule {
  readonly priceMinorUnits: number;
}

export interface ComparableQuoteSummary {
  readonly slotIds: readonly number[];
  readonly periodCount: number;
  readonly durationMinutes: number | null;
  readonly currency: string;
  readonly totalMinorUnits: number;
  readonly depositMinorUnits: number;
  readonly slots: readonly ComparableQuoteItem[] | null;
}

export interface ComparableBookingSummary {
  readonly pitch: { readonly id: number };
  readonly slotIds: readonly number[];
  readonly periodCount: number;
  readonly durationMinutes: number;
  readonly currency: string;
  readonly totalMinorUnits: number;
  readonly depositMinorUnits: number;
  readonly slots: readonly ComparableQuoteItem[];
}

function normalizeHm(clock: string): string {
  return clock.trim().slice(0, 5);
}

/**
 * Checks whether a quote response strictly matches the player's currently verified
 * period selection (ordered IDs, operating date, normalized HH:mm start/end times,
 * and durations). Used for BOTH initial A45 quotes and `review_changed` quotes (P2-G).
 */
export function doesQuoteMatchSelection(
  quote: {
    readonly slotIds?: readonly number[];
    readonly periodCount?: number;
    readonly durationMinutes?: number | null;
    readonly hasGroupedBreakdown?: boolean;
    readonly slots?: readonly ComparablePeriodSchedule[] | null;
  },
  expectedSelection: readonly ComparablePeriodSchedule[]
): boolean {
  if (expectedSelection.length === 0) return false;

  const expectedIds = expectedSelection.map((s) => s.id);
  const expectedTotalDuration = expectedSelection.reduce(
    (sum, s) => sum + s.durationMinutes,
    0
  );

  if (quote.slotIds) {
    if (
      quote.slotIds.length !== expectedIds.length ||
      quote.slotIds.some((id, idx) => id !== expectedIds[idx])
    ) {
      return false;
    }
  } else if (expectedSelection.length > 1) {
    return false;
  }

  if (
    quote.periodCount !== undefined &&
    quote.periodCount !== expectedSelection.length
  ) {
    return false;
  }

  if (
    quote.durationMinutes !== undefined &&
    quote.durationMinutes !== null &&
    quote.durationMinutes !== expectedTotalDuration
  ) {
    return false;
  }

  if (expectedSelection.length > 1) {
    if (quote.hasGroupedBreakdown === false || !quote.slots) {
      return false;
    }
  }

  if (quote.slots) {
    if (quote.slots.length !== expectedSelection.length) {
      return false;
    }
    for (let i = 0; i < expectedSelection.length; i++) {
      const exp = expectedSelection[i];
      const got = quote.slots[i];
      if (
        got.id !== exp.id ||
        got.operatingDate !== exp.operatingDate ||
        normalizeHm(got.startTime) !== normalizeHm(exp.startTime) ||
        normalizeHm(got.endTime) !== normalizeHm(exp.endTime) ||
        got.durationMinutes !== exp.durationMinutes
      ) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Compares a created or recovered booking against a previously reviewed quote baseline.
 * Shared identically by server checkout creation and client manual recovery (P2-I).
 */
export function compareBookingAgainstQuote(
  booking: ComparableBookingSummary,
  quote: ComparableQuoteSummary,
  expectedPitchId: number
): BookingQuoteMismatchField[] {
  const mismatches: BookingQuoteMismatchField[] = [];
  if (booking.pitch.id !== expectedPitchId) mismatches.push("pitch");
  if (
    booking.slotIds.length !== quote.slotIds.length ||
    booking.slotIds.some((id, idx) => id !== quote.slotIds[idx])
  ) {
    mismatches.push("slot_ids");
  }
  if (booking.periodCount !== quote.periodCount) mismatches.push("period_count");
  if (
    quote.durationMinutes !== null &&
    booking.durationMinutes !== quote.durationMinutes
  ) {
    mismatches.push("duration_minutes");
  }
  if (booking.currency !== quote.currency) mismatches.push("currency");
  if (booking.totalMinorUnits !== quote.totalMinorUnits) mismatches.push("total_price");
  if (booking.depositMinorUnits !== quote.depositMinorUnits) {
    mismatches.push("deposit_amount");
  }
  if (
    quote.slots &&
    (quote.slots.length !== booking.slots.length ||
      quote.slots.some((qs, idx) => qs.priceMinorUnits !== booking.slots[idx]?.priceMinorUnits))
  ) {
    mismatches.push("slot_prices");
  }
  if (quote.slots && quote.slots.length === booking.slots.length) {
    const hasTimeMismatch = quote.slots.some((qs, idx) => {
      const bs = booking.slots[idx];
      if (!bs) return true;
      return (
        normalizeHm(qs.startTime) !== normalizeHm(bs.startTime) ||
        normalizeHm(qs.endTime) !== normalizeHm(bs.endTime) ||
        qs.durationMinutes !== bs.durationMinutes
      );
    });
    if (hasTimeMismatch) {
      mismatches.push("slot_times");
    }
    const hasDateMismatch = quote.slots.some(
      (qs, idx) => qs.operatingDate !== booking.slots[idx]?.operatingDate
    );
    if (hasDateMismatch) {
      mismatches.push("slot_dates");
    }
  }
  return mismatches;
}
