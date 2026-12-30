export interface ClientSlotQuote {
  readonly slotId: number;
  readonly currency: string;
  readonly precision: number;
  readonly totalPrice: string;
  readonly depositAmount: string;
  readonly remainingAmount: string;
  readonly totalMinorUnits: number;
  readonly depositMinorUnits: number;
  readonly remainingMinorUnits: number;
  readonly isFullPaymentDue: boolean;
  readonly cancellationDeadlineHours: number;
}

export type QuoteClientErrorCode =
  | "unauthorized"
  | "forbidden"
  | "invalid_request"
  | "not_found"
  | "validation_error"
  | "rate_limited"
  | "timeout"
  | "network_error"
  | "malformed_response"
  | "config_error"
  | "upstream_error";

export interface ClientQuoteError {
  readonly code: QuoteClientErrorCode;
  readonly status: number;
  readonly retryable: boolean;
  readonly retryAfterMs: number | null;
}

export type FetchSlotQuoteClientResult =
  | { readonly ok: true; readonly data: ClientSlotQuote }
  | { readonly ok: false; readonly error: ClientQuoteError };

const VALID_ERROR_CODES = new Set<QuoteClientErrorCode>([
  "unauthorized",
  "forbidden",
  "invalid_request",
  "not_found",
  "validation_error",
  "rate_limited",
  "timeout",
  "network_error",
  "malformed_response",
  "config_error",
  "upstream_error",
]);

function isValidClientQuote(v: unknown, expectedSlotId: number): v is ClientSlotQuote {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const q = v as Record<string, unknown>;
  return (
    q.slotId === expectedSlotId &&
    typeof q.currency === "string" &&
    typeof q.precision === "number" &&
    typeof q.totalPrice === "string" &&
    typeof q.depositAmount === "string" &&
    typeof q.remainingAmount === "string" &&
    typeof q.totalMinorUnits === "number" &&
    Number.isSafeInteger(q.totalMinorUnits) &&
    q.totalMinorUnits > 0 &&
    typeof q.depositMinorUnits === "number" &&
    Number.isSafeInteger(q.depositMinorUnits) &&
    q.depositMinorUnits > 0 &&
    q.depositMinorUnits <= q.totalMinorUnits &&
    typeof q.remainingMinorUnits === "number" &&
    Number.isSafeInteger(q.remainingMinorUnits) &&
    q.remainingMinorUnits >= 0 &&
    q.depositMinorUnits + q.remainingMinorUnits === q.totalMinorUnits &&
    typeof q.isFullPaymentDue === "boolean" &&
    typeof q.cancellationDeadlineHours === "number" &&
    Number.isSafeInteger(q.cancellationDeadlineHours) &&
    q.cancellationDeadlineHours >= 0
  );
}

/**
 * Browser client helper calling the authenticated, uncached Next BFF route.
 * Never touches bearer tokens or calls Laravel directly.
 */
export async function fetchSlotQuoteClient(
  slotId: number,
  options?: { readonly signal?: AbortSignal }
): Promise<FetchSlotQuoteClientResult> {
  if (!Number.isSafeInteger(slotId) || slotId <= 0) {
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

  let response: Response;
  try {
    response = await fetch(`/api/player/slots/${encodeURIComponent(String(slotId))}/quote`, {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
      signal: options?.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw err;
    }
    return {
      ok: false,
      error: {
        code: "network_error",
        status: 0,
        retryable: true,
        retryAfterMs: null,
      },
    };
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    return {
      ok: false,
      error: {
        code: "malformed_response",
        status: response.status,
        retryable: false,
        retryAfterMs: null,
      },
    };
  }

  if (response.ok && body && typeof body === "object" && (body as { ok?: unknown }).ok === true) {
    const data = (body as { data?: unknown }).data;
    if (!isValidClientQuote(data, slotId)) {
      return {
        ok: false,
        error: {
          code: "malformed_response",
          status: response.status,
          retryable: false,
          retryAfterMs: null,
        },
      };
    }
    return { ok: true, data };
  }

  const rawErr =
    body && typeof body === "object"
      ? ((body as { error?: Record<string, unknown> }).error ?? null)
      : null;
  const candidateCode =
    rawErr && typeof rawErr.code === "string" && VALID_ERROR_CODES.has(rawErr.code as QuoteClientErrorCode)
      ? (rawErr.code as QuoteClientErrorCode)
      : response.status === 401
      ? "unauthorized"
      : response.status === 403
      ? "forbidden"
      : response.status === 404
      ? "not_found"
      : response.status === 422
      ? "validation_error"
      : response.status === 429
      ? "rate_limited"
      : "upstream_error";

  return {
    ok: false,
    error: {
      code: candidateCode,
      status: response.status,
      retryable:
        rawErr && typeof rawErr.retryable === "boolean"
          ? rawErr.retryable
          : candidateCode === "network_error" ||
            candidateCode === "timeout" ||
            candidateCode === "upstream_error",
      retryAfterMs:
        rawErr && typeof rawErr.retryAfterMs === "number" ? rawErr.retryAfterMs : null,
    },
  };
}
