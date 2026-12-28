import crypto from "node:crypto";
import { cookies, headers } from "next/headers";
import { isReviewSurfaceEnabled } from "@/lib/review-gate";
import { assertServerOnly } from "./assert-server";

/**
 * Server-managed encrypted session cookie (M08 / D32).
 *
 * Uses Node.js 24 built-in AES-256-GCM authenticated encryption (zero extra deps):
 * - Host-only cookie name `__Host-suffara_session` over HTTPS production.
 * - `suffara_session` strictly for explicit loopback HTTP development/review.
 * - `HttpOnly`, `SameSite=Lax`, `Path=/`, NO `Domain`, 8-hour absolute TTL.
 * - Supports seamless secret rotation via `SUFFARA_SESSION_SECRET_PREVIOUS`.
 * - Fails closed in normal production if `SUFFARA_SESSION_SECRET` is missing/short.
 * - Never exposes raw bearer tokens to client JavaScript, URLs, props, or logs.
 */

export const SESSION_COOKIE_PROD = "__Host-suffara_session";
export const SESSION_COOKIE_LOCAL = "suffara_session";
export const SESSION_TTL_SECONDS = 8 * 60 * 60; // 8 hours absolute lifetime for full account sessions
export const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000;
export const CHECKOUT_SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes max per Laravel 2eaaed5

export type SessionKind = "account" | "subscription_checkout";

export interface SessionPayload {
  /** Upstream Sanctum bearer token (or isolated synthetic review token). */
  readonly t: string;
  /** Strictly separates live upstream credentials from isolated review simulations. */
  readonly m: "live" | "review_fixture";
  /** Explicit server-verified session class — never inferred from 403s or client data. */
  readonly k: SessionKind;
  /** Authenticated user ID bound to this session. */
  readonly u: number;
  /** Issued-at timestamp (ms). */
  readonly iat: number;
  /** Absolute expiry timestamp (ms). */
  readonly exp: number;
  /** Random opaque session ID (prevents identical ciphertexts & tracks replacement). */
  readonly sid: string;
  /** Required ONLY when `k === "subscription_checkout"`. */
  readonly tid?: number;
  /** Required ONLY when `k === "subscription_checkout"`. */
  readonly rs?: "awaiting_payment" | "suspended";
  /** Optional synthetic profile key ONLY when `m === "review_fixture"`. */
  readonly simKey?: string;
}

const KEY_INFO = Buffer.from("suffara-session-aes-256-gcm-v1", "utf8");
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

// Process-scoped CSPRNG fallback strictly for non-production / review loopback previews.
// Stored on globalThis so separate Next.js webpack server chunks (Server Actions vs App Router
// pages) inside the same Node.js process ALWAYS share the exact same ephemeral key!
const EPHEMERAL_KEY_SYMBOL = Symbol.for("suffara.session.ephemeralLocalKey");

function getOrCreateEphemeralKey(): Buffer {
  const store = globalThis as Record<symbol, Buffer | undefined>;
  if (!store[EPHEMERAL_KEY_SYMBOL]) {
    store[EPHEMERAL_KEY_SYMBOL] = crypto.randomBytes(32);
  }
  return store[EPHEMERAL_KEY_SYMBOL]!;
}

function deriveKey(secret: string): Buffer {
  const derived = crypto.hkdfSync("sha256", Buffer.from(secret, "utf8"), Buffer.alloc(0), KEY_INFO, 32);
  return Buffer.from(derived);
}

function getKeyring(env: NodeJS.ProcessEnv = process.env): {
  readonly current: { readonly kid: string; readonly key: Buffer };
  readonly all: readonly { readonly kid: string; readonly key: Buffer }[];
} | null {
  const primary = env.SUFFARA_SESSION_SECRET?.trim();
  const previous = env.SUFFARA_SESSION_SECRET_PREVIOUS?.trim();

  if (primary && primary.length >= 32) {
    const current = { kid: "cur", key: deriveKey(primary) };
    const all = [current];
    if (previous && previous.length >= 32) {
      all.push({ kid: "prev", key: deriveKey(previous) });
    }
    return { current, all };
  }

  // Allow ephemeral CSPRNG key ONLY in dev or explicit local review preview mode.
  const isProd = env.NODE_ENV === "production";
  if (!isProd || env.SUFFARA_ENABLE_FOUNDATION_REVIEW === "true") {
    const current = { kid: "dev", key: getOrCreateEphemeralKey() };
    return { current, all: [current] };
  }

  // Normal production without a strong secret MUST fail closed!
  return null;
}

/**
 * Preflight check used BEFORE calling upstream A01/A02 so a missing
 * SUFFARA_SESSION_SECRET produces zero upstream account creations or token revocations.
 * Never exposes any secret value.
 */
export function isSessionConfigReady(env: NodeJS.ProcessEnv = process.env): boolean {
  assertServerOnly("src/server/session.ts");
  return getKeyring(env) !== null;
}

export function sealSessionPayload(
  payload: SessionPayload,
  env: NodeJS.ProcessEnv = process.env
): string | null {
  assertServerOnly("src/server/session.ts");
  const ring = getKeyring(env);
  if (!ring) {
    return null;
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", ring.current.key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    "v1",
    ring.current.kid,
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function openSessionPayload(
  rawCookie: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
  nowMs: number = Date.now()
): SessionPayload | null {
  assertServerOnly("src/server/session.ts");
  if (!rawCookie || typeof rawCookie !== "string") {
    return null;
  }
  const parts = rawCookie.split(".");
  if (parts.length !== 5 || parts[0] !== "v1") {
    return null;
  }
  const ring = getKeyring(env);
  if (!ring) {
    return null;
  }

  let iv: Buffer;
  let tag: Buffer;
  let ciphertext: Buffer;
  try {
    iv = Buffer.from(parts[2], "base64url");
    tag = Buffer.from(parts[3], "base64url");
    ciphertext = Buffer.from(parts[4], "base64url");
  } catch {
    return null;
  }
  if (iv.byteLength !== 12 || tag.byteLength !== 16 || ciphertext.byteLength === 0) {
    return null;
  }

  for (const candidate of ring.all) {
    try {
      const decipher = crypto.createDecipheriv("aes-256-gcm", candidate.key, iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
      const parsed = JSON.parse(decrypted.toString("utf8")) as Record<string, unknown>;

      // Require explicit discriminated session kind; reject ambiguous/obsolete cookies safely!
      if (parsed.k !== "account" && parsed.k !== "subscription_checkout") {
        return null;
      }

      if (
        typeof parsed.t !== "string" ||
        !parsed.t.trim() ||
        /[\r\n]/.test(parsed.t) ||
        (parsed.m !== "live" && parsed.m !== "review_fixture") ||
        typeof parsed.u !== "number" ||
        !Number.isSafeInteger(parsed.u) ||
        parsed.u <= 0 ||
        typeof parsed.iat !== "number" ||
        !Number.isFinite(parsed.iat) ||
        typeof parsed.exp !== "number" ||
        !Number.isFinite(parsed.exp) ||
        parsed.exp <= parsed.iat ||
        typeof parsed.sid !== "string" ||
        !parsed.sid
      ) {
        return null;
      }

      // Enforce strict absolute lifetime per session class (never extend checkout TTL!)
      const maxAllowedTtl =
        parsed.k === "subscription_checkout"
          ? CHECKOUT_SESSION_TTL_MS
          : SESSION_TTL_MS;
      if (nowMs >= parsed.exp || parsed.exp - parsed.iat > maxAllowedTtl + 60_000) {
        return null;
      }

      if (parsed.k === "subscription_checkout") {
        if (
          typeof parsed.tid !== "number" ||
          !Number.isSafeInteger(parsed.tid) ||
          parsed.tid <= 0 ||
          (parsed.rs !== "awaiting_payment" && parsed.rs !== "suspended")
        ) {
          return null;
        }
      }

      // Never trust review_fixture cookies when review surface is disabled!
      if (parsed.m === "review_fixture" && !isReviewSurfaceEnabled(env)) {
        return null;
      }

      return {
        t: parsed.t,
        m: parsed.m,
        k: parsed.k,
        u: parsed.u,
        iat: parsed.iat,
        exp: parsed.exp,
        sid: parsed.sid,
        ...(parsed.k === "subscription_checkout"
          ? { tid: parsed.tid as number, rs: parsed.rs as "awaiting_payment" | "suspended" }
          : {}),
        ...(typeof parsed.simKey === "string" ? { simKey: parsed.simKey } : {}),
      };
    } catch {
      // Try next key in keyring (supports secret rotation)
      continue;
    }
  }

  return null;
}

export function createSessionPayload(input: {
  readonly token: string;
  readonly mode: "live" | "review_fixture";
  readonly userId: number;
  readonly simKey?: string;
  readonly nowMs?: number;
}): SessionPayload {
  const nowMs = input.nowMs ?? Date.now();
  return {
    t: input.token,
    m: input.mode,
    k: "account",
    u: input.userId,
    iat: nowMs,
    exp: nowMs + SESSION_TTL_MS,
    sid: crypto.randomBytes(16).toString("base64url"),
    ...(input.simKey ? { simKey: input.simKey } : {}),
  };
}

/**
 * Creates a strictly bounded restricted checkout session payload.
 * Expiry is capped at the earliest of upstream `token_expires_at`, 30 minutes
 * from issue, and the local account session limit. Never extends on refresh.
 */
export function createCheckoutSessionPayload(input: {
  readonly token: string;
  readonly mode: "live" | "review_fixture";
  readonly userId: number;
  readonly tenantId: number;
  readonly restrictedStatus: "awaiting_payment" | "suspended";
  readonly tokenExpiresAtMs: number;
  readonly simKey?: string;
  readonly nowMs?: number;
}): SessionPayload | null {
  const nowMs = input.nowMs ?? Date.now();
  if (
    !Number.isFinite(input.tokenExpiresAtMs) ||
    input.tokenExpiresAtMs <= nowMs ||
    !Number.isSafeInteger(input.tenantId) ||
    input.tenantId <= 0
  ) {
    return null;
  }
  const cappedExp = Math.min(
    input.tokenExpiresAtMs,
    nowMs + CHECKOUT_SESSION_TTL_MS,
    nowMs + SESSION_TTL_MS
  );
  return {
    t: input.token,
    m: input.mode,
    k: "subscription_checkout",
    u: input.userId,
    tid: input.tenantId,
    rs: input.restrictedStatus,
    iat: nowMs,
    exp: cappedExp,
    sid: crypto.randomBytes(16).toString("base64url"),
    ...(input.simKey ? { simKey: input.simKey } : {}),
  };
}

export async function isLocalHttpLoopbackRequest(): Promise<boolean> {
  if (process.env.NODE_ENV !== "production") {
    return true;
  }
  const allowLocal =
    process.env.SUFFARA_ALLOW_INSECURE_LOCAL_API === "true" ||
    process.env.SUFFARA_ENABLE_FOUNDATION_REVIEW === "true";
  if (!allowLocal) {
    return false;
  }
  try {
    const hdrs = await headers();
    const host = (hdrs.get("host") ?? "").split(":")[0].trim().toLowerCase();
    return LOOPBACK_HOSTS.has(host);
  } catch {
    return false;
  }
}

export function buildSessionCookieConfig(
  useSecureHostCookie: boolean,
  maxAgeSeconds: number = SESSION_TTL_SECONDS
): {
  readonly name: string;
  readonly options: {
    readonly httpOnly: true;
    readonly secure: boolean;
    readonly sameSite: "lax";
    readonly path: "/";
    readonly maxAge: number;
  };
} {
  return {
    name: useSecureHostCookie ? SESSION_COOKIE_PROD : SESSION_COOKIE_LOCAL,
    options: {
      httpOnly: true,
      secure: useSecureHostCookie,
      sameSite: "lax",
      path: "/",
      maxAge: Math.max(0, Math.floor(maxAgeSeconds)),
    },
  };
}

export async function readServerSession(): Promise<SessionPayload | null> {
  assertServerOnly("src/server/session.ts");
  const jar = await cookies();
  const raw =
    jar.get(SESSION_COOKIE_PROD)?.value ??
    jar.get(SESSION_COOKIE_LOCAL)?.value ??
    null;
  if (!raw) {
    return null;
  }
  // Never accept the non-__Host- cookie outside explicit loopback dev/review!
  if (!jar.get(SESSION_COOKIE_PROD)?.value && !(await isLocalHttpLoopbackRequest())) {
    return null;
  }
  return openSessionPayload(raw);
}

export async function writeServerSession(payload: SessionPayload): Promise<boolean> {
  assertServerOnly("src/server/session.ts");
  const sealed = sealSessionPayload(payload);
  if (!sealed) {
    return false;
  }
  const isLoopbackHttp = await isLocalHttpLoopbackRequest();
  const useSecure = !isLoopbackHttp;
  const remainingSec = Math.max(1, Math.floor((payload.exp - Date.now()) / 1000));
  const { name, options } = buildSessionCookieConfig(useSecure, remainingSec);
  const jar = await cookies();
  jar.set(name, sealed, options);
  // Ensure stale alternate cookie name cannot shadow the active session
  const otherName = useSecure ? SESSION_COOKIE_LOCAL : SESSION_COOKIE_PROD;
  if (jar.get(otherName)) {
    jar.set(otherName, "", {
      httpOnly: true,
      secure: otherName === SESSION_COOKIE_PROD,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  }
  return true;
}

export async function clearServerSession(): Promise<void> {
  assertServerOnly("src/server/session.ts");
  const jar = await cookies();
  jar.set(SESSION_COOKIE_PROD, "", {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  jar.set(SESSION_COOKIE_LOCAL, "", {
    httpOnly: true,
    secure: false,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}