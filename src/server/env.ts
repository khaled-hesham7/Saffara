import { createApiError, err, ok, type Result } from "@/lib/results";
import { assertServerOnly } from "./assert-server";

export interface ServerApiConfig {
  /** Normalized upstream origin without trailing slash, path, query, or hash. */
  readonly apiOrigin: string;
  /** Per-attempt timeout in milliseconds. */
  readonly timeoutMs: number;
  /** Maximum retries for pure, side-effect-free GET reads only (0 or 1). */
  readonly maxSafeReadRetries: number;
}

const DEFAULT_TIMEOUT_MS = 8_000;
const MIN_TIMEOUT_MS = 500;
const MAX_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_SAFE_READ_RETRIES = 1;
const MAX_ALLOWED_RETRIES = 1;

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export type ServerEnvSource = Readonly<Record<string, string | undefined>>;

function parseBoundedInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (!raw || !raw.trim()) {
    return fallback;
  }
  if (!/^\d+$/.test(raw.trim())) {
    return fallback;
  }
  const value = Number(raw.trim());
  if (!Number.isSafeInteger(value)) {
    return fallback;
  }
  return Math.min(Math.max(value, min), max);
}

/**
 * Validates and normalizes the upstream Laravel API origin configuration.
 * Fails closed on missing values, credentials in URL, paths/queries/fragments,
 * non-HTTP(S) schemes, or plaintext HTTP to non-loopback hosts.
 */
export function resolveServerApiConfig(
  env: ServerEnvSource = process.env
): Result<ServerApiConfig> {
  assertServerOnly("src/server/env.ts");

  const rawOrigin = env.SUFFARA_API_ORIGIN?.trim();
  if (!rawOrigin) {
    return err(
      createApiError({
        code: "config_error",
        message: "Server API origin is not configured.",
      })
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(rawOrigin);
  } catch {
    return err(
      createApiError({
        code: "config_error",
        message: "Server API origin is not a valid absolute URL.",
      })
    );
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return err(
      createApiError({
        code: "config_error",
        message: "Server API origin must use http or https.",
      })
    );
  }

  if (parsed.username || parsed.password) {
    return err(
      createApiError({
        code: "config_error",
        message: "Server API origin must not contain embedded credentials.",
      })
    );
  }

  if (
    (parsed.pathname && parsed.pathname !== "/") ||
    parsed.search ||
    parsed.hash
  ) {
    return err(
      createApiError({
        code: "config_error",
        message: "Server API origin must not include a path, query, or fragment.",
      })
    );
  }

  const isLoopback = LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  const allowInsecureLocal =
    env.SUFFARA_ALLOW_INSECURE_LOCAL_API === "true" && isLoopback;
  const isProd = env.NODE_ENV === "production";

  if (parsed.protocol === "http:" && !(isLoopback && (!isProd || allowInsecureLocal))) {
    return err(
      createApiError({
        code: "config_error",
        message:
          "Server API origin must use HTTPS outside explicit loopback development.",
      })
    );
  }

  return ok({
    apiOrigin: parsed.origin,
    timeoutMs: parseBoundedInt(
      env.SUFFARA_API_TIMEOUT_MS,
      DEFAULT_TIMEOUT_MS,
      MIN_TIMEOUT_MS,
      MAX_TIMEOUT_MS
    ),
    maxSafeReadRetries: parseBoundedInt(
      env.SUFFARA_API_MAX_RETRIES,
      DEFAULT_MAX_SAFE_READ_RETRIES,
      0,
      MAX_ALLOWED_RETRIES
    ),
  });
}
