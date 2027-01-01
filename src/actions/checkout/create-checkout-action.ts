"use server";

import { getCurrentUser } from "@/data/identity/get-current-user";
import { listPlayerBookings } from "@/data/checkout/list-player-bookings";
import {
  compareBookingToReviewedQuote,
  fetchCreateCheckout,
  findUniqueMatchingHold,
  type BookingQuoteMismatchField,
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

export interface ReviewedQuoteBaseline {
  readonly currency: string;
  readonly precision: number;
  readonly totalMinorUnits: number;
  readonly depositMinorUnits: number;
  readonly remainingMinorUnits: number;
  readonly cancellationDeadlineHours: number;
  readonly slotPricesMinorUnits: readonly number[];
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

function isValidBaseline(
  baseline: unknown,
  slotCount: number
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
  if (slotCount > 1) {
    if (
      !Array.isArray(b.slotPricesMinorUnits) ||
      b.slotPricesMinorUnits.length !== slotCount ||
      b.slotPricesMinorUnits.some(
        (p) => typeof p !== "number" || !Number.isSafeInteger(p) || p < 0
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
  if (expectedSlotIds.length > 1) {
    if (!fresh.hasGroupedBreakdown || !fresh.slots) return true;
    if (
      fresh.slots.length !== baseline.slotPricesMinorUnits.length ||
      fresh.slots.some(
        (item, idx) => item.priceMinorUnits !== baseline.slotPricesMinorUnits[idx]
      )
    ) {
      return true;
    }
  } else if (fresh.slots && fresh.slots.length === 1 && baseline.slotPricesMinorUnits.length === 1) {
    if (fresh.slots[0].priceMinorUnits !== baseline.slotPricesMinorUnits[0]) {
      return true;
    }
  }
  return false;
}

/**
 * D33 Server Action for Player 2 — Temporary Checkout Hold Creation.
 *
 * Security & correctness guarantees:
 * 1. Verifies same-origin CSRF boundary.
 * 2. Requires server-verified active player session (rejects restricted/non-player/expired).
 * 3. Rejects invalid, duplicate, non-anchor-first, or >1440 slot selections before any call.
 * 4. Re-fetches authoritative A45 quote immediately before writing; refuses legacy 1-slot
 *    responses for multi-period requests; stops on ANY price/deposit/currency/terms/period drift.
 * 5. Sends EXACTLY ONE `POST /api/v1/player/slots/{anchor}/checkout` with `{"slot_ids": [...]}`
 *    only (zero deposit, payment, recurring, or customer fields; zero automatic retries).
 * 6. Invalidates the pitch's D33 cache tag on confirmed creation.
 * 7. Reconciles ambiguous timeout/network/malformed responses against A47 without repeating POST.
 */
export async function createCheckoutAction(
  input: CreateCheckoutInput
): Promise<CreateCheckoutActionResult> {
  if (!(await verifyServerActionOrigin())) {
    return { status: "error", code: "forbidden_origin", statusCode: 403 };
  }

  const locale: Locale = input?.locale === "en" ? "en" : "ar";
  if (
    !input ||
    typeof input.pitchId !== "number" ||
    !Number.isSafeInteger(input.pitchId) ||
    input.pitchId <= 0 ||
    typeof input.operatingDate !== "string" ||
    !ISO_DATE_RE.test(input.operatingDate.trim())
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

  if (!isValidBaseline(input.reviewedQuote, orderedIds.length)) {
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

  // Mandatory pre-write quote re-check (never trust client-supplied numbers!)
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

  // Verify returned grouped slot operating dates match the reviewed operating day
  if (
    freshQuote.slots &&
    freshQuote.slots.some((s) => s.operatingDate !== input.operatingDate.trim())
  ) {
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
  // Reconcile strictly via read-only user-scoped A47 list — NEVER repeat the POST!
  const listRes = await listPlayerBookings({ page: 1, perPage: 15 });
  if (listRes.ok) {
    const match = findUniqueMatchingHold(listRes.data.items, {
      pitchId: input.pitchId,
      orderedSlotIds: orderedIds,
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
  }

  return {
    status: "ambiguous",
    attemptStartedAtMs,
  };
}
