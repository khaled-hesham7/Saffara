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
  type SafeLogger,
} from "./redact";

export type QueryParamScalar = string | number | boolean | null | undefined;
export type QueryParamValue =
  | QueryParamScalar
  | readonly (string | number | boolean)[];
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
  /**
   * Server-only bearer credential for `access: "self"` operations (A04, A05).
   * Never logged, cached, or serialized to client code.
   */
  readonly authToken?: string;
}

export interface JsonRequestBody {
  readonly json: Readonly<Record<string, unknown>>;
}

export interface ExecuteOperationInput<ID extends OperationId> {
  readonly operationId: ID;
  readonly pathParams: PathParamsMap[ID];
  readonly query?: ValidatedQueryParams;
  /** Optional multipart FormData or JSON body for approved POST operations. */
  readonly body?: FormData | JsonRequestBody;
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
      if (Array.isArray(value)) {
        for (const entry of value) {
          if (typeof entry === "boolean") {
            url.searchParams.append(key, entry ? "1" : "0");
          } else {
            url.searchParams.append(key, String(entry));
          }
        }
      } else if (typeof value === "boolean") {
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
    let accountStatus: string | null = null;
    let rejectionReason: string | null = null;
    if (payload && typeof payload === "object" && !Array.isArray(payload)) {
      const rec = payload as Record<string, unknown>;
      if (typeof rec.status === "string" && rec.status.trim()) {
        accountStatus = rec.status.trim().slice(0, 40);
      }
      if (typeof rec.rejection_reason === "string" && rec.rejection_reason.trim()) {
        rejectionReason = redactString(rec.rejection_reason.trim().slice(0, 500));
      }
    }
    return createApiError({
      code: "forbidden",
      status,
      message: extractSafeMessage(payload, "Access to this resource is denied."),
      operationId,
      ...(accountStatus ? { accountStatus } : {}),
      ...(rejectionReason ? { rejectionReason } : {}),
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

function raceWithAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) {
    return Promise.reject(signal.reason ?? new Error("Aborted"));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(signal.reason ?? new Error("Aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      }
    );
  });
}

type FetchBodyOutcome =
  | {
      readonly kind: "response";
      readonly status: number;
      readonly ok: boolean;
      readonly retryAfterMs: number | null;
      readonly rawText: string;
    }
  | {
      readonly kind: "redirect";
      readonly status: number;
    }
  | { readonly kind: "timeout" }
  | { readonly kind: "cancelled" }
  | { readonly kind: "network"; readonly message: string };

/**
 * Covers the ENTIRE request AND response-body consumption lifecycle with one
 * timeout timer and external abort listener, cleaning up on every exit path.
 */
async function fetchAndReadBodyOnce(
  fetchImpl: FetchLike,
  url: string,
  method: AllowedHttpMethod,
  timeoutMs: number,
  externalSignal?: AbortSignal,
  body?: FormData | JsonRequestBody,
  authToken?: string
): Promise<FetchBodyOutcome> {
  if (externalSignal?.aborted) {
    return { kind: "cancelled" };
  }

  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    const errObj = new Error("Request timeout");
    errObj.name = "TimeoutError";
    controller.abort(errObj);
  }, timeoutMs);

  const onExternalAbort = () => {
    const errObj = new Error("Request cancelled");
    errObj.name = "AbortError";
    controller.abort(externalSignal?.reason ?? errObj);
  };
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });

  try {
    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }

    const init: RequestInit = {
      method,
      headers,
      redirect: "manual",
      cache: "no-store",
      signal: controller.signal,
    };
    if (body !== undefined && method === "POST") {
      if (body instanceof FormData) {
        // Never set Content-Type manually for FormData so fetch assigns multipart boundary
        init.body = body;
      } else {
        headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(body.json);
      }
    }

    const response = await raceWithAbort(fetchImpl(url, init), controller.signal);

    const status = response.status;
    if (status >= 300 && status < 400) {
      return { kind: "redirect", status };
    }

    const retryAfterMs = parseRetryAfterMs(response.headers.get("retry-after"));
    const rawText = await raceWithAbort(response.text(), controller.signal);

    return {
      kind: "response",
      status,
      ok: response.ok,
      retryAfterMs,
      rawText,
    };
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

  // 2b. Enforce bearer credential presence on authenticated (`self`) operations
  let validatedAuthToken: string | undefined;
  if (spec.access === "self") {
    const rawToken = options.authToken?.trim();
    if (!rawToken || /[\r\n]/.test(rawToken)) {
      emitSafeLog(logger, "warn", "api.auth_token_missing", {
        operationId: spec.id,
      });
      return err(
        createApiError({
          code: "unauthorized",
          status: 401,
          message: "Authentication credential is required.",
          operationId: spec.id,
        })
      );
    }
    validatedAuthToken = rawToken;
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
  const queryKeys = input.query
    ? Object.keys(input.query)
        .filter((k) => {
          const v = input.query?.[k];
          return v !== undefined && v !== null && v !== "";
        })
        .sort()
    : [];
  // Log ONLY operation metadata and static route template — never raw URLs or query values
  const safeLogMeta = {
    operationId: spec.id,
    method: spec.method,
    routeTemplate: spec.routeTemplate,
    hasQuery: queryKeys.length > 0,
    queryParamKeys: queryKeys,
  };

  // 5. Reject if already stale before issuing a network call
  if (isStale(staleGuard, requestToken)) {
    emitSafeLog(logger, "info", "api.stale_discarded", {
      ...safeLogMeta,
      phase: "preflight",
    });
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
    // Recheck cancellation and stale tokens immediately before every attempt
    if (isStale(staleGuard, requestToken)) {
      emitSafeLog(logger, "info", "api.stale_discarded", {
        ...safeLogMeta,
        attempt,
        phase: "before_attempt",
      });
      return err(
        createApiError({
          code: "stale_response",
          message: "Superseded request was skipped before retry.",
          operationId: spec.id,
        })
      );
    }
    if (signal?.aborted) {
      emitSafeLog(logger, "info", "api.cancelled", {
        ...safeLogMeta,
        attempt,
        phase: "before_attempt",
      });
      return err(
        createApiError({
          code: "cancelled",
          message: "Request was cancelled.",
          operationId: spec.id,
        })
      );
    }

    const startMs = Date.now();
    const outcome = await fetchAndReadBodyOnce(
      fetchImpl,
      url,
      spec.method,
      effectiveTimeoutMs,
      signal,
      input.body,
      validatedAuthToken
    );
    const durationMs = Date.now() - startMs;

    if (isStale(staleGuard, requestToken)) {
      emitSafeLog(logger, "info", "api.stale_discarded", {
        ...safeLogMeta,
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
        ...safeLogMeta,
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
        ...safeLogMeta,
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
        ...safeLogMeta,
        attempt,
        durationMs,
        error: outcome.message,
      });
    } else if (outcome.kind === "redirect") {
      const redirectError = normalizeHttpError(
        outcome.status,
        null,
        null,
        spec.id,
        spec.retryable
      );
      emitSafeLog(logger, "warn", "api.unexpected_redirect", {
        ...safeLogMeta,
        status: outcome.status,
        attempt,
        durationMs,
      });
      return err(redirectError);
    } else {
      const { status, ok: responseOk, retryAfterMs, rawText } = outcome;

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

      if (!responseOk) {
        lastError = normalizeHttpError(
          status,
          isValidJson ? parsedBody : null,
          retryAfterMs,
          spec.id,
          spec.retryable
        );
        emitSafeLog(logger, status >= 500 ? "error" : "warn", "api.http_error", {
          ...safeLogMeta,
          status,
          code: lastError.code,
          attempt,
          durationMs,
        });
      } else if (!isValidJson) {
        emitSafeLog(logger, "error", "api.invalid_json", {
          ...safeLogMeta,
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
            ...safeLogMeta,
            status,
            attempt,
            durationMs,
          });
          return err(businessErr);
        }

        emitSafeLog(logger, "info", "api.success", {
          ...safeLogMeta,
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
    const retryAfterBudgetExceeded =
      lastError !== null &&
      lastError.retryAfterMs !== null &&
      lastError.retryAfterMs > MAX_RETRY_DELAY_MS;

    const canRetry =
      spec.retryable &&
      attempt < maxAttempts &&
      lastError !== null &&
      lastError.retryable &&
      !retryAfterBudgetExceeded &&
      !signal?.aborted &&
      !isStale(staleGuard, requestToken);

    if (!canRetry) {
      if (isStale(staleGuard, requestToken)) {
        return err(
          createApiError({
            code: "stale_response",
            message: "Delayed response was discarded because a newer request superseded it.",
            operationId: spec.id,
          })
        );
      }
      if (signal?.aborted) {
        return err(
          createApiError({
            code: "cancelled",
            message: "Request was cancelled.",
            operationId: spec.id,
          })
        );
      }
      return err(
        lastError ??
          createApiError({
            code: "upstream_error",
            message: "Request failed.",
            operationId: spec.id,
          })
      );
    }

    // Never retry earlier than upstream Retry-After instruction
    const waitMs =
      lastError?.retryAfterMs !== null && lastError?.retryAfterMs !== undefined
        ? lastError.retryAfterMs
        : DEFAULT_RETRY_DELAY_MS;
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
