"use server";

import { getCurrentUser } from "@/data/identity/get-current-user";
import { listPlayerBookings } from "@/data/checkout/list-player-bookings";
import {
  compareBookingToReviewedQuote,
  fetchCreateCheckout,
  findUniqueMatchingHold,
  type BookingQuoteMismatchField,
  type ExpectedHoldPeriod,
  type PlayerBooking,
} from "@/features/checkout/adapters/booking-adapter";
import {
  fetchSlotQuote,
  validateQuoteSlotSelection,
  type PlayerSlotQuote,
} from "@/features/checkout/adapters/quote-adapter";
import { localizePath } from "@/features/discovery/utils";
import type { Locale } from "@/i18n/config";
import { revalidatePitchAfterCheckout } from "@/revalidate/discovery";
import { verifyServerActionOrigin } from "@/server/csrf";
import { resolveServerApiConfig } from "@/server/env";
import { readServerSession } from "@/server/session";

export interface ReviewedQuotePeriod {
  readonly id: number;
  readonly operatingDate: string;
  readonly startTime: string;
  readonly endTime: string;
  readonly durationMinutes: number;
  readonly priceMinorUnits: number;
}

export interface ReviewedQuoteBaseline {
  readonly currency: string;
  readonly precision: number;
  readonly totalMinorUnits: number;
  readonly depositMinorUnits: number;
  readonly remainingMinorUnits: number;
  readonly cancellationDeadlineHours: number;
  readonly slotPricesMinorUnits: readonly number[];
  /** Exact reviewed period schedule (dates, normalized HH:mm times, durations, prices). */
  readonly slots: readonly ReviewedQuotePeriod[];
}

export interface CreateCheckoutInput {
  readonly locale: Locale;
  readonly pitchId: number;
  readonly operatingDate: string;
  readonly orderedSlotIds: readonly number[];
  readonly reviewedQuote: ReviewedQuoteBaseline;
}

export type CreateCheckoutActionResult =
  | {
      readonly status: "created" | "recovered";
      readonly booking: PlayerBooking;
      readonly quoteMismatches: readonly BookingQuoteMismatchField[];
      readonly redirectPath: string;
    }
  | {
      readonly status: "review_changed";
      readonly freshQuote: PlayerSlotQuote;
    }
  | {
      readonly status: "ambiguous";
      readonly attemptStartedAtMs: number;
    }
  | {
      readonly status: "error";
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
      readonly statusCode: number;
    };

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK_HM_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;
const MAX_RECONCILE_PAGES = 3;
const RECONCILE_PER_PAGE = 50;

function normalizeHm(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const m = raw.trim().match(CLOCK_HM_RE);
  if (!m) return null;
  return `${m[1]}:${m[2]}`;
}

function isValidBaseline(
  baseline: unknown,
  orderedIds: readonly number[],
  operatingDate: string
): baseline is ReviewedQuoteBaseline {
  if (!baseline || typeof baseline !== "object" || Array.isArray(baseline)) {
    return false;
  }
  const b = baseline as Record<string, unknown>;
  if (typeof b.currency !== "string" || !/^[A-Z]{3}$/.test(b.currency.trim().toUpperCase())) {
    return false;
  }
  if (typeof b.precision !== "number" || (b.precision !== 2 && b.precision !== 3)) {
    return false;
  }
  if (
    typeof b.totalMinorUnits !== "number" ||
    !Number.isSafeInteger(b.totalMinorUnits) ||
    b.totalMinorUnits <= 0 ||
    typeof b.depositMinorUnits !== "number" ||
    !Number.isSafeInteger(b.depositMinorUnits) ||
    b.depositMinorUnits <= 0 ||
    b.depositMinorUnits > b.totalMinorUnits ||
    typeof b.remainingMinorUnits !== "number" ||
    !Number.isSafeInteger(b.remainingMinorUnits) ||
    b.remainingMinorUnits < 0 ||
    b.depositMinorUnits + b.remainingMinorUnits !== b.totalMinorUnits ||
    typeof b.cancellationDeadlineHours !== "number" ||
    !Number.isSafeInteger(b.cancellationDeadlineHours) ||
    b.cancellationDeadlineHours < 0
  ) {
    return false;
  }

  // Require exact reviewed period details (P2-A: fail closed on missing times/dates/durations).
  if (!Array.isArray(b.slots) || b.slots.length !== orderedIds.length) {
    return false;
  }
  let sumPrices = 0;
  for (let i = 0; i < orderedIds.length; i++) {
    const item = b.slots[i] as Record<string, unknown> | null;
    if (!item || typeof item !== "object") return false;
    if (item.id !== orderedIds[i]) return false;
    if (typeof item.operatingDate !== "string" || item.operatingDate.trim() !== operatingDate) {
      return false;
    }
    if (!normalizeHm(item.startTime) || !normalizeHm(item.endTime)) {
      return false;
    }
    if (
      typeof item.durationMinutes !== "number" ||
      !Number.isSafeInteger(item.durationMinutes) ||
      item.durationMinutes <= 0
    ) {
      return false;
    }
    if (
      typeof item.priceMinorUnits !== "number" ||
      !Number.isSafeInteger(item.priceMinorUnits) ||
      item.priceMinorUnits < 0
    ) {
      return false;
    }
    sumPrices += item.priceMinorUnits;
  }
  if (sumPrices !== b.totalMinorUnits) {
    return false;
  }

  if (orderedIds.length > 1) {
    if (
      !Array.isArray(b.slotPricesMinorUnits) ||
      b.slotPricesMinorUnits.length !== orderedIds.length ||
      b.slotPricesMinorUnits.some(
        (p, idx) =>
          typeof p !== "number" ||
          !Number.isSafeInteger(p) ||
          p !== (b.slots as ReviewedQuotePeriod[])[idx].priceMinorUnits
      )
    ) {
      return false;
    }
  }
  return true;
}

function buildBookingRedirect(
  locale: Locale,
  bookingId: number,
  hasMismatches: boolean
): string {
  const base = localizePath(locale, `/bookings/${bookingId}`);
  return hasMismatches ? `${base}?notice=price_mismatch` : base;
}

function hasQuoteChanged(
  fresh: PlayerSlotQuote,
  baseline: ReviewedQuoteBaseline,
  expectedSlotIds: readonly number[]
): boolean {
  if (fresh.currency !== baseline.currency.trim().toUpperCase()) return true;
  if (fresh.totalMinorUnits !== baseline.totalMinorUnits) return true;
  if (fresh.depositMinorUnits !== baseline.depositMinorUnits) return true;
  if (fresh.remainingMinorUnits !== baseline.remainingMinorUnits) return true;
  if (fresh.cancellationDeadlineHours !== baseline.cancellationDeadlineHours) {
    return true;
  }
  if (
    fresh.slotIds.length !== expectedSlotIds.length ||
    fresh.slotIds.some((id, idx) => id !== expectedSlotIds[idx])
  ) {
    return true;
  }

  // P2-A: Always verify exact dates, normalized start/end times, durations, and prices!
  if (!fresh.slots || fresh.slots.length !== baseline.slots.length) {
    // Legacy single-period response lacks period schedule details -> fail closed unless multi (handled earlier)
    return true;
  }

  for (let i = 0; i < baseline.slots.length; i++) {
    const exp = baseline.slots[i];
    const got = fresh.slots[i];
    if (
      got.id !== exp.id ||
      got.operatingDate !== exp.operatingDate ||
      normalizeHm(got.startTime) !== normalizeHm(exp.startTime) ||
      normalizeHm(got.endTime) !== normalizeHm(exp.endTime) ||
      got.durationMinutes !== exp.durationMinutes ||
      got.priceMinorUnits !== exp.priceMinorUnits
    ) {
      return true;
    }
  }

  const expectedDurationSum = baseline.slots.reduce(
    (acc, s) => acc + s.durationMinutes,
    0
  );
  if (fresh.durationMinutes !== null && fresh.durationMinutes !== expectedDurationSum) {
    return true;
  }

  return false;
}

async function reconcileAcrossRecentPages(criteria: {
  readonly pitchId: number;
  readonly orderedSlotIds: readonly number[];
  readonly expectedSlots: readonly ExpectedHoldPeriod[];
  readonly attemptStartedAtMs: number;
}): Promise<
  | { readonly status: "unique"; readonly booking: PlayerBooking }
  | { readonly status: "ambiguous" | "not_found" | "error" }
> {
  const candidates: PlayerBooking[] = [];
  for (let page = 1; page <= MAX_RECONCILE_PAGES; page++) {
    const listRes = await listPlayerBookings({
      page,
      perPage: RECONCILE_PER_PAGE,
    });
    if (!listRes.ok) {
      return { status: "error" };
    }
    candidates.push(...listRes.data.items);
    const match = findUniqueMatchingHold(candidates, criteria);
    if (match.status === "unique") {
      return match;
    }
    if (match.status === "ambiguous") {
      return { status: "ambiguous" };
    }
    if (page >= listRes.data.lastPage) {
      break;
    }
  }
  return findUniqueMatchingHold(candidates, criteria);
}

/**
 * D33 Server Action for Player 2 — Temporary Checkout Hold Creation.
 *
 * Security & correctness guarantees:
 * 1. Verifies same-origin CSRF boundary.
 * 2. Requires server-verified active player session (rejects restricted/non-player/expired).
 * 3. Validates exact ordered IDs, operating date, AND period schedule times/durations/prices.
 * 4. Re-fetches authoritative A45 quote immediately before writing; refuses legacy 1-slot
 *    responses for multi-period requests; fails closed on ANY drift in time, date, duration,
 *    price, deposit, currency, cancellation hours, or slot order (P2-A).
 * 5. Sends EXACTLY ONE `POST /api/v1/player/slots/{anchor}/checkout` with `{"slot_ids": [...]}`
 *    only (zero deposit, payment, recurring, or customer fields; zero automatic retries).
 * 6. Invalidates the pitch's D33 cache tag on confirmed creation.
 * 7. Reconciles ambiguous outcomes across bounded A47 pages verifying exact times/dates/pitch (P2-F).
 */
export async function createCheckoutAction(
  input: CreateCheckoutInput
): Promise<CreateCheckoutActionResult> {
  if (!(await verifyServerActionOrigin())) {
    return { status: "error", code: "forbidden_origin", statusCode: 403 };
  }

  const locale: Locale = input?.locale === "en" ? "en" : "ar";
  const operatingDate = typeof input?.operatingDate === "string" ? input.operatingDate.trim() : "";
  if (
    !input ||
    typeof input.pitchId !== "number" ||
    !Number.isSafeInteger(input.pitchId) ||
    input.pitchId <= 0 ||
    !ISO_DATE_RE.test(operatingDate)
  ) {
    return { status: "error", code: "invalid_request", statusCode: 400 };
  }

  const selectionRes = validateQuoteSlotSelection(
    input.orderedSlotIds?.[0] ?? 0,
    input.orderedSlotIds
  );
  if (!selectionRes.ok) {
    return { status: "error", code: "invalid_request", statusCode: 400 };
  }
  const orderedIds = selectionRes.data;

  if (!isValidBaseline(input.reviewedQuote, orderedIds, operatingDate)) {
    return { status: "error", code: "invalid_request", statusCode: 400 };
  }

  const userState = await getCurrentUser();
  if (userState.status === "anonymous" || userState.status === "expired") {
    return { status: "error", code: "unauthorized", statusCode: 401 };
  }
  if (
    userState.status === "restricted_checkout" ||
    (userState.status === "authenticated" &&
      (userState.identity.role !== "player" || userState.identity.status !== "active"))
  ) {
    return { status: "error", code: "forbidden", statusCode: 403 };
  }
  if (userState.status !== "authenticated") {
    return {
      status: "error",
      code: userState.reason === "config_error" ? "config_error" : "unauthorized",
      statusCode: userState.reason === "config_error" ? 503 : 401,
    };
  }

  const session = await readServerSession();
  if (!session || session.m !== "live" || session.k !== "account") {
    return { status: "error", code: "unauthorized", statusCode: 401 };
  }

  const configRes = resolveServerApiConfig();
  if (!configRes.ok) {
    return { status: "error", code: "config_error", statusCode: 503 };
  }

  const expectedSlots: ExpectedHoldPeriod[] = input.reviewedQuote.slots.map((s) => ({
    id: s.id,
    operatingDate: s.operatingDate,
    startTime: normalizeHm(s.startTime)!,
    endTime: normalizeHm(s.endTime)!,
    durationMinutes: s.durationMinutes,
  }));

  // Mandatory pre-write quote re-check (never trust client-supplied numbers or times!)
  const quoteRes = await fetchSlotQuote(orderedIds[0], session.t, {
    config: configRes.data,
    expectedSlotIds: orderedIds,
  });

  if (!quoteRes.ok) {
    const rawCode = quoteRes.error.code;
    const isLegacyMulti =
      orderedIds.length > 1 &&
      rawCode === "invalid_response" &&
      quoteRes.error.message.toLowerCase().includes("legacy single-period");
    if (isLegacyMulti) {
      return {
        status: "error",
        code: "grouped_quote_unsupported",
        statusCode: 422,
      };
    }
    const mapped =
      rawCode === "unauthorized" ||
      rawCode === "forbidden" ||
      rawCode === "not_found" ||
      rawCode === "validation_error" ||
      rawCode === "rate_limited" ||
      rawCode === "config_error"
        ? rawCode
        : "upstream_error";
    return {
      status: "error",
      code: mapped,
      statusCode: quoteRes.error.status ?? 502,
    };
  }

  const freshQuote = quoteRes.data;
  if (hasQuoteChanged(freshQuote, input.reviewedQuote, orderedIds)) {
    return {
      status: "review_changed",
      freshQuote,
    };
  }

  // Exactly ONE non-retried POST checkout call
  const attemptStartedAtMs = Date.now();
  const checkoutRes = await fetchCreateCheckout(orderedIds, session.t, {
    config: configRes.data,
  });

  if (checkoutRes.ok) {
    const booking = checkoutRes.data;
    revalidatePitchAfterCheckout(input.pitchId);
    const quoteMismatches = compareBookingToReviewedQuote(
      booking,
      freshQuote,
      input.pitchId
    );
    return {
      status: "created",
      booking,
      quoteMismatches,
      redirectPath: buildBookingRedirect(locale, booking.id, quoteMismatches.length > 0),
    };
  }

  // Clear deterministic rejections (zero hold created)
  const errCode = checkoutRes.error.code;
  if (
    errCode === "unauthorized" ||
    errCode === "forbidden" ||
    errCode === "not_found" ||
    errCode === "validation_error" ||
    errCode === "rate_limited" ||
    errCode === "invalid_request"
  ) {
    return {
      status: "error",
      code: errCode,
      statusCode: checkoutRes.error.status ?? 422,
    };
  }

  // Ambiguous outcome (timeout / network drop / malformed 201 / 5xx):
  // Reconcile read-only across bounded A47 pages — NEVER repeat the POST!
  const match = await reconcileAcrossRecentPages({
    pitchId: input.pitchId,
    orderedSlotIds: orderedIds,
    expectedSlots,
    attemptStartedAtMs,
  });
  if (match.status === "unique") {
    revalidatePitchAfterCheckout(input.pitchId);
    const quoteMismatches = compareBookingToReviewedQuote(
      match.booking,
      freshQuote,
      input.pitchId
    );
    return {
      status: "recovered",
      booking: match.booking,
      quoteMismatches,
      redirectPath: buildBookingRedirect(
        locale,
        match.booking.id,
        quoteMismatches.length > 0
      ),
    };
  }

  return {
    status: "ambiguous",
    attemptStartedAtMs,
  };
}
