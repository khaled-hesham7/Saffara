import { getCurrentUser } from "@/data/identity/get-current-user";
import {
  fetchSlotQuote,
  validateQuoteSlotSelection,
  type ExpectedQuoteSlot,
  type PlayerSlotQuote,
} from "@/features/checkout/adapters/quote-adapter";
import { createApiError, err, type Result } from "@/lib/results";
import { assertServerOnly } from "@/server/assert-server";
import { resolveServerApiConfig } from "@/server/env";
import { readServerSession } from "@/server/session";

export type QuoteErrorCode =
  | "unauthorized"
  | "forbidden"
  | "invalid_request"
  | "not_found"
  | "validation_error"
  | "grouped_quote_unsupported"
  | "rate_limited"
  | "timeout"
  | "network_error"
  | "malformed_response"
  | "config_error"
  | "upstream_error";

export type QuoteReadOutcome =
  | { readonly ok: true; readonly data: PlayerSlotQuote }
  | {
      readonly ok: false;
      readonly error: {
        readonly code: QuoteErrorCode;
        readonly status: number;
        readonly retryable: boolean;
        readonly retryAfterMs: number | null;
      };
    };

function mapErrorStatus(code: string, upstreamStatus: number | null): number {
  if (upstreamStatus && upstreamStatus >= 400 && upstreamStatus < 600) {
    return upstreamStatus;
  }
  switch (code) {
    case "unauthorized":
      return 401;
    case "forbidden":
      return 403;
    case "invalid_request":
      return 400;
    case "not_found":
      return 404;
    case "validation_error":
      return 422;
    case "grouped_quote_unsupported":
      return 422;
    case "rate_limited":
      return 429;
    case "timeout":
      return 504;
    case "config_error":
      return 503;
    default:
      return 502;
  }
}

/**
 * Private, uncached server-only reader for Player 1 (`GET /api/v1/player/slots/{slot}/quote`).
 *
 * - Supports both single-period and grouped consecutive-period selections (`slot_ids[]`).
 * - Strictly requires a server-verified active player session via A04 (`getCurrentUser`).
 * - Never accepts or forwards `subscription_checkout` credentials.
 * - Never uses shared caches or cache tags.
 * - Never exposes raw upstream messages, tokens, or commission fields.
 */
export async function getSlotQuote(
  slotId: number,
  options?: {
    readonly slotIds?: readonly number[];
    readonly expectedSlots?: readonly ExpectedQuoteSlot[];
    readonly signal?: AbortSignal;
  }
): Promise<QuoteReadOutcome> {
  assertServerOnly("src/data/checkout/get-slot-quote.ts");

  const selectionRes = validateQuoteSlotSelection(slotId, options?.slotIds);
  if (!selectionRes.ok) {
    return {
      ok: false,
      error: {
        code: "invalid_request",
        status: 400,
        retryable: false,
        retryAfterMs: null,
      },
    };
  }
  const slotIds = selectionRes.data;

  const userState = await getCurrentUser();
  if (userState.status === "anonymous" || userState.status === "expired") {
    return {
      ok: false,
      error: {
        code: "unauthorized",
        status: 401,
        retryable: false,
        retryAfterMs: null,
      },
    };
  }
  if (
    userState.status === "restricted_checkout" ||
    (userState.status === "authenticated" &&
      (userState.identity.role !== "player" || userState.identity.status !== "active"))
  ) {
    return {
      ok: false,
      error: {
        code: "forbidden",
        status: 403,
        retryable: false,
        retryAfterMs: null,
      },
    };
  }
  if (userState.status !== "authenticated") {
    return {
      ok: false,
      error: {
        code: userState.reason === "config_error" ? "config_error" : "unauthorized",
        status: userState.reason === "config_error" ? 503 : 401,
        retryable: false,
        retryAfterMs: null,
      },
    };
  }

  const session = await readServerSession();
  if (!session || session.m !== "live" || session.k !== "account") {
    return {
      ok: false,
      error: {
        code: "unauthorized",
        status: 401,
        retryable: false,
        retryAfterMs: null,
      },
    };
  }

  const configRes = resolveServerApiConfig();
  if (!configRes.ok) {
    return {
      ok: false,
      error: {
        code: "config_error",
        status: 503,
        retryable: false,
        retryAfterMs: null,
      },
    };
  }

  const result: Result<PlayerSlotQuote> = await fetchSlotQuote(slotIds[0], session.t, {
    config: configRes.data,
    signal: options?.signal,
    expectedSlotIds: slotIds,
    expectedSlots: options?.expectedSlots,
  });

  if (result.ok) {
    return { ok: true, data: result.data };
  }

  const rawCode = result.error.code;
  const isLegacyMultiMismatch =
    slotIds.length > 1 &&
    rawCode === "invalid_response" &&
    result.error.message.toLowerCase().includes("legacy single-period");

  const safeCode: QuoteErrorCode = isLegacyMultiMismatch
    ? "grouped_quote_unsupported"
    : rawCode === "invalid_response"
    ? "malformed_response"
    : rawCode === "unauthorized" ||
      rawCode === "forbidden" ||
      rawCode === "invalid_request" ||
      rawCode === "not_found" ||
      rawCode === "validation_error" ||
      rawCode === "rate_limited" ||
      rawCode === "timeout" ||
      rawCode === "network_error" ||
      rawCode === "config_error"
    ? rawCode
    : "upstream_error";

  return {
    ok: false,
    error: {
      code: safeCode,
      status: isLegacyMultiMismatch ? 422 : mapErrorStatus(safeCode, result.error.status),
      retryable:
        safeCode === "network_error" ||
        safeCode === "timeout" ||
        safeCode === "upstream_error",
      retryAfterMs: result.error.retryAfterMs,
    },
  };
}

export function createInvalidSlotQuoteResult(): Result<never> {
  return err(
    createApiError({
      code: "invalid_request",
      message: "Invalid slot identifier.",
      operationId: "A45",
    })
  );
}
