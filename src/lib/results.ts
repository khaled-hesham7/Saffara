/**
 * Shared typed Result and normalized API error structures for Suffara.
 * Pure TypeScript — safe to share between server adapters and UI mappers
 * (contains zero secrets, raw server responses, or network logic).
 */

export type ApiErrorCode =
  | "config_error"
  | "invalid_request"
  | "disallowed_operation"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "validation_error"
  | "payload_too_large"
  | "rate_limited"
  | "unexpected_redirect"
  | "upstream_error"
  | "network_error"
  | "timeout"
  | "cancelled"
  | "invalid_response"
  | "stale_response";

export type ApiFieldErrors = Readonly<Record<string, readonly string[]>>;

export interface ApiError {
  readonly code: ApiErrorCode;
  readonly status: number | null;
  readonly message: string;
  readonly fieldErrors: ApiFieldErrors | null;
  readonly retryable: boolean;
  readonly retryAfterMs: number | null;
  readonly operationId: string | null;
  /** Safe domain status hint extracted from auth refusals (e.g. pending, rejected). */
  readonly accountStatus?: string | null;
  /** Safe rejection reason shown only on rejected venue-owner login refusal. */
  readonly rejectionReason?: string | null;
}

export type Result<T, E = ApiError> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: E };

export function ok<T>(data: T): Result<T, never> {
  return { ok: true, data };
}

export function err<E>(error: E): Result<never, E> {
  return { ok: false, error };
}

export function createApiError(
  partial: Partial<ApiError> & Pick<ApiError, "code" | "message">
): ApiError {
  return {
    code: partial.code,
    status: partial.status ?? null,
    message: partial.message,
    fieldErrors: partial.fieldErrors ?? null,
    retryable: partial.retryable ?? false,
    retryAfterMs: partial.retryAfterMs ?? null,
    operationId: partial.operationId ?? null,
    ...(partial.accountStatus !== undefined ? { accountStatus: partial.accountStatus } : {}),
    ...(partial.rejectionReason !== undefined ? { rejectionReason: partial.rejectionReason } : {}),
  };
}

/**
 * Parses an HTTP Retry-After header (delta-seconds or HTTP-date) safely into milliseconds,
 * capped to prevent runaway waits.
 */
export function parseRetryAfterMs(
  headerValue: string | null | undefined,
  nowMs: number = Date.now(),
  maxMs: number = 86_400_000
): number | null {
  if (!headerValue) {
    return null;
  }
  const trimmed = headerValue.trim();
  if (!trimmed) {
    return null;
  }
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (!Number.isFinite(seconds) || seconds < 0) {
      return null;
    }
    return Math.min(seconds * 1000, maxMs);
  }
  const parsedDateMs = Date.parse(trimmed);
  if (Number.isNaN(parsedDateMs)) {
    return null;
  }
  const delta = Math.max(0, parsedDateMs - nowMs);
  return Math.min(delta, maxMs);
}

/**
 * Stale-response guard preventing delayed responses from overwriting newer requests.
 */
export interface StaleResponseGuard {
  nextToken(): number;
  isCurrent(token: number): boolean;
  invalidate(): void;
}

export function createStaleResponseGuard(): StaleResponseGuard {
  let activeToken = 0;
  return {
    nextToken(): number {
      activeToken += 1;
      return activeToken;
    },
    isCurrent(token: number): boolean {
      return token === activeToken;
    },
    invalidate(): void {
      activeToken += 1;
    },
  };
}
