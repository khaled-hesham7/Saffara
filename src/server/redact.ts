import { assertServerOnly } from "./assert-server";

export const REDACTED_MARKER = "[REDACTED]";

const SENSITIVE_KEY_RE =
  /^(authorization|proxy-authorization|cookie|set-cookie|x-csrf-token|x-xsrf-token|x-api-key|api_?key|token|access_?token|refresh_?token|password|password_confirmation|owner_password|secret|email|owner_email|phone|owner_phone|customer_phone|customer_name|owner_name|address|search|q|query|latitude|longitude|lat|lng|coords|coordinates|transaction_id)$/i;

const BEARER_RE = /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi;
const URL_CRED_RE = /(https?:\/\/)[^/@\s]+:[^/@\s]+@/gi;
const SENSITIVE_QUERY_PARAM_RE =
  /([?&](?:latitude|longitude|lat|lng|phone|email|token|password|secret|search|q|query)=)[^&#]*/gi;

const MAX_DEPTH = 6;

export function redactString(input: string): string {
  return input
    .replace(BEARER_RE, `Bearer ${REDACTED_MARKER}`)
    .replace(URL_CRED_RE, `$1${REDACTED_MARKER}@`)
    .replace(SENSITIVE_QUERY_PARAM_RE, `$1${REDACTED_MARKER}`);
}

/**
 * Recursively strips sensitive headers, tokens, contact info, and precise
 * coordinates from structured log payloads before emission.
 */
export function redactSensitiveData(value: unknown, depth: number = 0): unknown {
  assertServerOnly("src/server/redact.ts");

  if (depth > MAX_DEPTH) {
    return "[TRUNCATED]";
  }
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === "string") {
    return redactString(value);
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message),
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_RE.test(key)) {
        out[key] = REDACTED_MARKER;
      } else {
        out[key] = redactSensitiveData(entry, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

/**
 * Strips all query parameter values (encoded or unencoded) so free-text
 * searches, contact info, or coordinates can never leak into logs.
 */
export function sanitizeUrlForLog(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.searchParams.size === 0) {
      return parsed.pathname;
    }
    const keys = Array.from(new Set(parsed.searchParams.keys())).sort();
    return `${parsed.pathname}?${keys.map((k) => `${k}=${REDACTED_MARKER}`).join("&")}`;
  } catch {
    return redactString(rawUrl);
  }
}

export type LogLevel = "info" | "warn" | "error";

export interface SafeLogEntry {
  readonly level: LogLevel;
  readonly event: string;
  readonly context: Record<string, unknown>;
}

export type SafeLogger = (entry: SafeLogEntry) => void;

export function emitSafeLog(
  logger: SafeLogger | undefined,
  level: LogLevel,
  event: string,
  context: Record<string, unknown>
): void {
  if (!logger) {
    return;
  }
  const sanitized = redactSensitiveData(context) as Record<string, unknown>;
  logger({
    level,
    event,
    context: sanitized,
  });
}
