export interface ClientSlotQuoteItem {
  readonly id: number;
  readonly operatingDate: string;
  readonly startTime: string;
  readonly endTime: string;
  readonly durationMinutes: number;
  readonly price: string;
  readonly priceMinorUnits: number;
}

export interface ClientSlotQuote {
  readonly slotId: number;
  readonly slotIds: readonly number[];
  readonly periodCount: number;
  readonly durationMinutes: number | null;
  readonly slots: readonly ClientSlotQuoteItem[] | null;
  readonly hasGroupedBreakdown: boolean;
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
  | "grouped_quote_unsupported"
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
  "grouped_quote_unsupported",
  "rate_limited",
  "timeout",
  "network_error",
  "malformed_response",
  "config_error",
  "upstream_error",
]);

function isValidClientQuote(
  v: unknown,
  expectedSlotIds: readonly number[]
): v is ClientSlotQuote {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const q = v as Record<string, unknown>;
  const isMulti = expectedSlotIds.length > 1;
  const baseValid =
    q.slotId === expectedSlotIds[0] &&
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
    q.cancellationDeadlineHours >= 0;

  if (!baseValid) return false;

  // Accept legacy single-period shape (no grouped fields) ONLY for 1-period requests.
  if (q.hasGroupedBreakdown === undefined && !isMulti) {
    return true;
  }

  if (q.hasGroupedBreakdown === false && !isMulti) {
    return q.periodCount === 1;
  }

  if (
    q.hasGroupedBreakdown !== true ||
    !Array.isArray(q.slotIds) ||
    q.slotIds.length !== expectedSlotIds.length ||
    q.periodCount !== expectedSlotIds.length ||
    typeof q.durationMinutes !== "number" ||
    !Number.isSafeInteger(q.durationMinutes) ||
    q.durationMinutes <= 0 ||
    !Array.isArray(q.slots) ||
    q.slots.length !== expectedSlotIds.length
  ) {
    return false;
  }

  let sumMinor = 0;
  let sumDuration = 0;
  for (let i = 0; i < expectedSlotIds.length; i++) {
    if (q.slotIds[i] !== expectedSlotIds[i]) return false;
    const item = q.slots[i] as Record<string, unknown> | null;
    if (
      !item ||
      item.id !== expectedSlotIds[i] ||
      typeof item.operatingDate !== "string" ||
      typeof item.startTime !== "string" ||
      typeof item.endTime !== "string" ||
      typeof item.durationMinutes !== "number" ||
      !Number.isSafeInteger(item.durationMinutes) ||
      item.durationMinutes <= 0 ||
      typeof item.price !== "string" ||
      typeof item.priceMinorUnits !== "number" ||
      !Number.isSafeInteger(item.priceMinorUnits) ||
      item.priceMinorUnits < 0
    ) {
      return false;
    }
    sumMinor += item.priceMinorUnits;
    sumDuration += item.durationMinutes;
  }

  return sumMinor === q.totalMinorUnits && sumDuration === q.durationMinutes;
}

/**
 * Browser client helper calling the authenticated, uncached Next BFF route.
 * Sends one grouped GET with `slot_ids[]` when reviewing multiple consecutive periods.
 * Never touches bearer tokens or calls Laravel directly.
 */
export async function fetchSlotQuoteClient(
  slotId: number,
  options?: {
    readonly slotIds?: readonly number[];
    readonly signal?: AbortSignal;
  }
): Promise<FetchSlotQuoteClientResult> {
  const orderedIds = options?.slotIds ? [...options.slotIds] : [slotId];
  if (
    orderedIds.length === 0 ||
    orderedIds[0] !== slotId ||
    orderedIds.length > 1440
  ) {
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
  const seen = new Set<number>();
  for (const id of orderedIds) {
    if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) {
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
    seen.add(id);
  }

  const basePath = `/api/player/slots/${encodeURIComponent(String(slotId))}/quote`;
  let url = basePath;
  if (orderedIds.length > 1) {
    const params = new URLSearchParams();
    for (const id of orderedIds) {
      params.append("slot_ids[]", String(id));
    }
    url = `${basePath}?${params.toString()}`;
  }

  let response: Response;
  try {
    response = await fetch(url, {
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
    if (!isValidClientQuote(data, orderedIds)) {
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
