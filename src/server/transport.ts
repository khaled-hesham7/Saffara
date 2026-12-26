import {
  createApiError,
  err,
  ok,
  parseRetryAfterMs,
  type ApiError,
  type ApiFieldErrors,
  type Result,
  type StaleResponseGuard,
} from "@/lib/results";
import { assertServerOnly } from "./assert-server";
import { resolveServerApiConfig, type ServerApiConfig, type ServerEnvSource } from "./env";
import {
  getOperationSpec,
  type AllowedHttpMethod,
  type OperationId,
  type PathParamsMap,
} from "./operations";
import {
  emitSafeLog,
  redactString,
  sanitizeUrlForLog,
  type SafeLogger,
} from "./redact";

export type QueryParamValue = string | number | boolean | null | undefined;
export type ValidatedQueryParams = Readonly<Record<string, QueryParamValue>>;

export type FetchLike = (
  input: string,
  init: RequestInit
) => Promise<Response>;

export interface TransportOptions {
  /** Override resolved config (used for isolated tests). */
  readonly config?: ServerApiConfig;
  /** Override env lookup (used for isolated tests). */
  readonly env?: ServerEnvSource;
  /** Override fetch implementation (used for isolated contract tests). */
  readonly fetchImpl?: FetchLike;
  /** External caller abort signal for request cancellation. */
  readonly signal?: AbortSignal;
  /** Optional stale-response guard preventing late responses from committing. */
  readonly staleGuard?: StaleResponseGuard;
  /** Pre-issued token from staleGuard.nextToken(). */
  readonly requestToken?: number;
  /** Optional per-request timeout override (capped by config). */
  readonly timeoutMs?: number;
  /** Optional retry delay hook (for instant deterministic tests). */
  readonly sleepImpl?: (ms: number, signal?: AbortSignal) => Promise<void>;
  /** Optional structured logger receiving redacted events only. */
  readonly logger?: SafeLogger;
  /** Optional explicit method assertion to catch disallowed verbs at boundary. */
  readonly method?: string;
}

export interface ExecuteOperationInput<ID extends OperationId> {
  readonly operationId: ID;
  readonly pathParams: PathParamsMap[ID];
  readonly query?: ValidatedQueryParams;
}

export interface TransportSuccess {
  readonly status: number;
  readonly body: unknown;
  readonly attempts: number;
  readonly operationId: OperationId;
}

const TRANSIENT_RETRY_STATUSES = new Set([429, 502, 503, 504]);
const MAX_RETRY_DELAY_MS = 2_000;
const DEFAULT_RETRY_DELAY_MS = 150;

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error("Aborted"));
      return;
    }
    const timer = setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    const onAbort = () => {
      cleanup();
      reject(signal?.reason ?? new Error("Aborted"));
    };
    const cleanup = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function buildValidatedUrl(
  apiOrigin: string,
  relativePath: string,
  query?: ValidatedQueryParams
): Result<string> {
  let url: URL;
  try {
    url = new URL(relativePath, apiOrigin);
  } catch {
    return err(
      createApiError({
        code: "invalid_request",
        message: "Failed to construct upstream request URL.",
      })
    );
  }

  // Strictly guarantee the final URL never escapes the configured API origin
  if (url.origin !== apiOrigin) {
    return err(
      createApiError({
        code: "invalid_request",
        message: "Upstream URL escaped configured API origin.",
      })
    );
  }

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === "") {
        continue;
      }
      if (typeof value === "boolean") {
        url.searchParams.set(key, value ? "1" : "0");
      } else {
        url.searchParams.set(key, String(value));
      }
    }
  }

  return ok(url.toString());
}

function extractFieldErrors(payload: unknown): ApiFieldErrors | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }
  const rawErrors = (payload as Record<string, unknown>).errors;
  if (!rawErrors || typeof rawErrors !== "object" || Array.isArray(rawErrors)) {
    return null;
  }
  const normalized: Record<string, readonly string[]> = {};
  for (const [field, messages] of Object.entries(
    rawErrors as Record<string, unknown>
  )) {
    if (Array.isArray(messages)) {
      const clean = messages
        .filter((m): m is string => typeof m === "string" && m.trim().length > 0)
        .map((m) => redactString(m));
      if (clean.length > 0) {
        normalized[field] = clean;
      }
    } else if (typeof messages === "string" && messages.trim().length > 0) {
      normalized[field] = [redactString(messages)];
    }
  }
  return Object.keys(normalized).length > 0 ? normalized : null;
}

function extractSafeMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const raw = (payload as Record<string, unknown>).message;
    if (typeof raw === "string" && raw.trim().length > 0) {
      return redactString(raw.trim().slice(0, 300));
    }
  }
  return fallback;
}

function normalizeHttpError(
  status: number,
  payload: unknown,
  retryAfterMs: number | null,
  operationId: OperationId,
  operationRetryable: boolean
): ApiError {
  if (status >= 300 && status < 400) {
    return createApiError({
      code: "unexpected_redirect",
      status,
      message: "Upstream server returned an unexpected redirect.",
      operationId,
    });
  }
  if (status === 401) {
    return createApiError({
      code: "unauthorized",
      status,
      message: extractSafeMessage(payload, "Authentication is required."),
      operationId,
    });
  }
  if (status === 403) {
    return createApiError({
      code: "forbidden",
      status,
      message: extractSafeMessage(payload, "Access to this resource is denied."),
      operationId,
    });
  }
  if (status === 404) {
    return createApiError({
      code: "not_found",
      status,
      message: extractSafeMessage(payload, "Requested resource was not found."),
      operationId,
    });
  }
  if (status === 413) {
    return createApiError({
      code: "payload_too_large",
      status,
      message: "Request payload exceeds the server limit.",
      operationId,
    });
  }
  if (status === 422) {
    return createApiError({
      code: "validation_error",
      status,
      message: extractSafeMessage(payload, "Submitted parameters are invalid."),
      fieldErrors: extractFieldErrors(payload),
      operationId,
    });
  }
  if (status === 429) {
    return createApiError({
      code: "rate_limited",
      status,
      message: "Too many requests. Please wait before retrying.",
      retryable: operationRetryable,
      retryAfterMs,
      operationId,
    });
  }
  if (status >= 400 && status < 500) {
    return createApiError({
      code: "invalid_request",
      status,
      message: extractSafeMessage(payload, "Request could not be processed."),
      operationId,
    });
  }
  return createApiError({
    code: "upstream_error",
    status,
    message: "Upstream service encountered an unexpected error.",
    retryable: operationRetryable && TRANSIENT_RETRY_STATUSES.has(status),
    retryAfterMs,
    operationId,
  });
}

function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "AbortError" || error.name === "TimeoutError")
  );
}

function isStale(
  guard: StaleResponseGuard | undefined,
  token: number | undefined
): boolean {
  return guard !== undefined && token !== undefined && !guard.isCurrent(token);
}

async function fetchOnce(
  fetchImpl: FetchLike,
  url: string,
  method: AllowedHttpMethod,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<
  | { readonly kind: "response"; readonly response: Response }
  | { readonly kind: "timeout" }
  | { readonly kind: "cancelled" }
  | { readonly kind: "network"; readonly message: string }
> {
  if (externalSignal?.aborted) {
    return { kind: "cancelled" };
  }

  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error("Request timeout"));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

  try {
    const response = await fetchImpl(url, {
      method,
      headers: {
        Accept: "application/json",
      },
      redirect: "manual",
      cache: "no-store",
      signal: controller.signal,
    });
    return { kind: "response", response };
  } catch (error) {
    if (timedOut) {
      return { kind: "timeout" };
    }
    if (externalSignal?.aborted || isAbortError(error)) {
      return { kind: "cancelled" };
    }
    return {
      kind: "network",
      message: error instanceof Error ? redactString(error.message) : "Network error",
    };
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

/**
 * Centralized, server-only HTTP boundary for all allowlisted Laravel operations.
 * Guarantees: origin isolation, strict method allowlist, safe path encoding,
 * manual redirect rejection, timeout + cancellation, redacted logging,
 * controlled single retry for pure reads ONLY, and stale-response rejection.
 */
export async function executeApiOperation<ID extends OperationId>(
  input: ExecuteOperationInput<ID>,
  options: TransportOptions = {}
): Promise<Result<TransportSuccess>> {
  assertServerOnly("src/server/transport.ts");

  const { logger, staleGuard, requestToken, signal } = options;

  // 1. Validate allowlisted operation
  const specRes = getOperationSpec<ID>(input.operationId);
  if (!specRes.ok) {
    emitSafeLog(logger, "warn", "api.operation_disallowed", {
      operationId: input.operationId,
    });
    return specRes;
  }
  const spec = specRes.data;

  // 2. Enforce HTTP method allowlist explicitly
  if (options.method && options.method.toUpperCase() !== spec.method) {
    const error = createApiError({
      code: "disallowed_operation",
      message: `HTTP method "${options.method}" is not permitted for operation ${spec.id}.`,
      operationId: spec.id,
    });
    emitSafeLog(logger, "warn", "api.method_disallowed", {
      operationId: spec.id,
      requestedMethod: options.method,
      allowedMethod: spec.method,
    });
    return err(error);
  }

  // 3. Resolve and validate upstream origin config
  const configRes = options.config
    ? ok(options.config)
    : resolveServerApiConfig(options.env);
  if (!configRes.ok) {
    emitSafeLog(logger, "error", "api.config_invalid", {
      operationId: spec.id,
      code: configRes.error.code,
    });
    return err({ ...configRes.error, operationId: spec.id });
  }
  const config = configRes.data;

  // 4. Safely bind path parameters & query string
  const pathRes = spec.buildPath(input.pathParams);
  if (!pathRes.ok) {
    return err({ ...pathRes.error, operationId: spec.id });
  }

  const urlRes = buildValidatedUrl(config.apiOrigin, pathRes.data, input.query);
  if (!urlRes.ok) {
    return err({ ...urlRes.error, operationId: spec.id });
  }
  const url = urlRes.data;
  const safePath = sanitizeUrlForLog(url);

  // 5. Reject if already stale before issuing a network call
  if (isStale(staleGuard, requestToken)) {
    return err(
      createApiError({
        code: "stale_response",
        message: "Superseded request was skipped.",
        operationId: spec.id,
      })
    );
  }

  const fetchImpl: FetchLike = options.fetchImpl ?? fetch;
  const sleepImpl = options.sleepImpl ?? defaultSleep;
  const effectiveTimeoutMs = Math.min(
    options.timeoutMs ?? config.timeoutMs,
    config.timeoutMs
  );
  const maxAttempts = spec.retryable ? 1 + config.maxSafeReadRetries : 1;

  let lastError: ApiError | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const startMs = Date.now();
    const outcome = await fetchOnce(
      fetchImpl,
      url,
      spec.method,
      effectiveTimeoutMs,
      signal
    );
    const durationMs = Date.now() - startMs;

    if (isStale(staleGuard, requestToken)) {
      emitSafeLog(logger, "info", "api.stale_discarded", {
        operationId: spec.id,
        path: safePath,
        attempt,
        durationMs,
      });
      return err(
        createApiError({
          code: "stale_response",
          message: "Delayed response was discarded because a newer request superseded it.",
          operationId: spec.id,
        })
      );
    }

    if (outcome.kind === "cancelled") {
      emitSafeLog(logger, "info", "api.cancelled", {
        operationId: spec.id,
        path: safePath,
        attempt,
        durationMs,
      });
      return err(
        createApiError({
          code: "cancelled",
          message: "Request was cancelled.",
          operationId: spec.id,
        })
      );
    }

    if (outcome.kind === "timeout") {
      lastError = createApiError({
        code: "timeout",
        message: "Request timed out waiting for the server.",
        retryable: spec.retryable,
        operationId: spec.id,
      });
      emitSafeLog(logger, "warn", "api.timeout", {
        operationId: spec.id,
        path: safePath,
        attempt,
        durationMs,
      });
    } else if (outcome.kind === "network") {
      lastError = createApiError({
        code: "network_error",
        message: "Could not reach the server.",
        retryable: spec.retryable,
        operationId: spec.id,
      });
      emitSafeLog(logger, "warn", "api.network_error", {
        operationId: spec.id,
        path: safePath,
        attempt,
        durationMs,
        error: outcome.message,
      });
    } else {
      const { response } = outcome;
      const status = response.status;
      const retryAfterMs = parseRetryAfterMs(response.headers.get("retry-after"));

      // Reject redirects explicitly without following upstream Location headers
      if (status >= 300 && status < 400) {
        const redirectError = normalizeHttpError(
          status,
          null,
          null,
          spec.id,
          spec.retryable
        );
        emitSafeLog(logger, "warn", "api.unexpected_redirect", {
          operationId: spec.id,
          path: safePath,
          status,
          attempt,
          durationMs,
        });
        return err(redirectError);
      }

      // Safely read and parse JSON body
      const rawText = await response.text().catch(() => "");
      if (isStale(staleGuard, requestToken)) {
        return err(
          createApiError({
            code: "stale_response",
            message: "Delayed response was discarded because a newer request superseded it.",
            operationId: spec.id,
          })
        );
      }

      let parsedBody: unknown = null;
      let isValidJson = false;
      if (rawText.trim().length > 0) {
        try {
          parsedBody = JSON.parse(rawText);
          isValidJson = true;
        } catch {
          isValidJson = false;
        }
      }

      if (!response.ok) {
        lastError = normalizeHttpError(
          status,
          isValidJson ? parsedBody : null,
          retryAfterMs,
          spec.id,
          spec.retryable
        );
        emitSafeLog(logger, status >= 500 ? "error" : "warn", "api.http_error", {
          operationId: spec.id,
          path: safePath,
          status,
          code: lastError.code,
          attempt,
          durationMs,
        });
      } else if (!isValidJson) {
        emitSafeLog(logger, "error", "api.invalid_json", {
          operationId: spec.id,
          path: safePath,
          status,
          attempt,
          durationMs,
        });
        return err(
          createApiError({
            code: "invalid_response",
            status,
            message: "Server returned an unreadable non-JSON response.",
            operationId: spec.id,
          })
        );
      } else {
        // Guard against HTTP 200 envelopes containing explicit success: false
        if (
          parsedBody &&
          typeof parsedBody === "object" &&
          !Array.isArray(parsedBody) &&
          (parsedBody as Record<string, unknown>).success === false
        ) {
          const businessErr = createApiError({
            code: "invalid_request",
            status,
            message: extractSafeMessage(
              parsedBody,
              "Server refused the request."
            ),
            fieldErrors: extractFieldErrors(parsedBody),
            operationId: spec.id,
          });
          emitSafeLog(logger, "warn", "api.business_refusal", {
            operationId: spec.id,
            path: safePath,
            status,
            attempt,
            durationMs,
          });
          return err(businessErr);
        }

        emitSafeLog(logger, "info", "api.success", {
          operationId: spec.id,
          path: safePath,
          status,
          attempt,
          durationMs,
        });
        return ok({
          status,
          body: parsedBody,
          attempts: attempt,
          operationId: spec.id,
        });
      }
    }

    // Controlled retry ONLY for pure safe reads on transient errors
    const canRetry =
      spec.retryable &&
      attempt < maxAttempts &&
      lastError !== null &&
      lastError.retryable &&
      !signal?.aborted;

    if (!canRetry) {
      return err(
        lastError ??
          createApiError({
            code: "upstream_error",
            message: "Request failed.",
            operationId: spec.id,
          })
      );
    }

    const waitMs = Math.min(
      lastError?.retryAfterMs ?? DEFAULT_RETRY_DELAY_MS,
      MAX_RETRY_DELAY_MS
    );
    try {
      await sleepImpl(waitMs, signal);
    } catch {
      return err(
        createApiError({
          code: "cancelled",
          message: "Request retry was cancelled.",
          operationId: spec.id,
        })
      );
    }
  }

  return err(
    lastError ??
      createApiError({
        code: "upstream_error",
        message: "Request failed after retry.",
        operationId: spec.id,
      })
  );
}
