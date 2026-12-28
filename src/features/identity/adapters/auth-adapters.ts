import { createApiError, err, ok, type ApiError, type Result } from "@/lib/results";
import { assertServerOnly } from "@/server/assert-server";
import { executeApiOperation, type TransportOptions } from "@/server/transport";
import type { AppRole } from "../access";
import type {
  AuthOutcomeKind,
  SafeSubscriptionSummary,
  SafeTenantSummary,
  SafeUserIdentity,
} from "../types";

/**
 * Server-only adapters for Laravel c4b9b20 authentication contracts:
 * - A01 POST /api/v1/auth/login (normal & billing-restricted 200 parsed separately!)
 * - A02 POST /api/v1/auth/register (player immediate session)
 * - A04 GET  /api/v1/auth/me (strict fail-closed verification — zero default role!)
 * - A05 POST /api/v1/auth/logout (single revocation call, honest uncertainty)
 *
 * SECURITY: Returned tokens are tagged `_serverToken` and MUST NEVER leave the server.
 */

export interface AuthTokenGrant {
  /** Upstream bearer credential — strictly server-only! */
  readonly _serverToken: string;
  readonly userId: number;
  readonly grantRoles: readonly string[] | null;
  readonly isBillingRestricted: boolean;
  readonly restrictedStatus: "awaiting_payment" | "suspended" | null;
  readonly subscription: SafeSubscriptionSummary | null;
  readonly tenant: SafeTenantSummary | null;
}

export interface AuthRefusal {
  readonly outcome: AuthOutcomeKind;
  readonly error: ApiError;
  readonly rejectionReason: string | null;
}

const AUTH_ROLES = new Set<Exclude<AppRole, "guest">>([
  "player",
  "tenant_owner",
  "tenant_staff",
  "super_admin",
]);

const VALID_USER_STATUSES = new Set(["active", "inactive", "banned"]);
const VALID_TENANT_STATUSES = new Set([
  "pending",
  "awaiting_payment",
  "active",
  "suspended",
  "rejected",
]);

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function asNullableString(v: unknown): string | null {
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : null;
}

function parseSubscription(raw: unknown): SafeSubscriptionSummary | null {
  if (!isRecord(raw)) return null;
  const price =
    typeof raw.price === "number" || typeof raw.price === "string"
      ? raw.price
      : null;
  return {
    price,
    billingPeriod: asNullableString(raw.billing_period),
    currency: asNullableString(raw.currency) ?? "EGP",
    expiresAt: asNullableString(raw.expires_at),
  };
}

function parseTenantSubscriptionFields(
  raw: Record<string, unknown>
): SafeSubscriptionSummary | null {
  const hasAny =
    "subscription_price" in raw ||
    "subscription_billing_period" in raw ||
    "subscription_expires_at" in raw;
  if (!hasAny) {
    return null;
  }
  const price =
    typeof raw.subscription_price === "number" || typeof raw.subscription_price === "string"
      ? raw.subscription_price
      : null;
  return {
    price,
    billingPeriod: asNullableString(raw.subscription_billing_period),
    currency: asNullableString(raw.currency) ?? "EGP",
    expiresAt: asNullableString(raw.subscription_expires_at),
  };
}

function parseTenantSummary(
  raw: unknown,
  subscription: SafeSubscriptionSummary | null = null
): SafeTenantSummary | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== "number" || !Number.isSafeInteger(raw.id) || raw.id <= 0) {
    return null;
  }
  const status = asNullableString(raw.status);
  if (!status || !VALID_TENANT_STATUSES.has(status)) return null;
  // Prefer fresh A04 TenantResource subscription fields when present; fall back only if absent.
  const resolvedSubscription = parseTenantSubscriptionFields(raw) ?? subscription;
  return {
    id: raw.id,
    name: asNullableString(raw.name),
    status,
    rejectionReason: asNullableString(raw.rejection_reason),
    subscription: resolvedSubscription,
  };
}

function extractValidToken(data: Record<string, unknown>): string | null {
  const token = typeof data.token === "string" ? data.token.trim() : "";
  if (!token || /[\r\n]/.test(token)) {
    return null;
  }
  return token;
}

function mapLoginHttpError(error: ApiError): AuthRefusal {
  if (error.status === 401 || error.code === "unauthorized") {
    return { outcome: "invalid_credentials", error, rejectionReason: null };
  }
  if (error.status === 422 || error.code === "validation_error") {
    return { outcome: "validation_error", error, rejectionReason: null };
  }
  if (error.status === 429 || error.code === "rate_limited") {
    return { outcome: "rate_limited", error, rejectionReason: null };
  }
  if (error.code === "config_error") {
    return { outcome: "config_error", error, rejectionReason: null };
  }
  if (error.status === 403 || error.code === "forbidden") {
    const statusHint = (error.accountStatus ?? "").toLowerCase();
    const msgLower = error.message.toLowerCase();
    if (statusHint === "pending" || /pending/i.test(msgLower)) {
      return { outcome: "pending", error, rejectionReason: null };
    }
    if (statusHint === "rejected" || /rejected/i.test(msgLower)) {
      return {
        outcome: "rejected",
        error,
        rejectionReason: error.rejectionReason ?? null,
      };
    }
    if (/banned/i.test(msgLower)) {
      return { outcome: "banned", error, rejectionReason: null };
    }
    if (/no venue affiliated/i.test(msgLower)) {
      return { outcome: "no_tenant", error, rejectionReason: null };
    }
    if (/inactive/i.test(msgLower)) {
      return { outcome: "inactive", error, rejectionReason: null };
    }
    return { outcome: "forbidden", error, rejectionReason: null };
  }
  return { outcome: "network_error", error, rejectionReason: null };
}

/**
 * A01 POST /api/v1/auth/login
 * Parses normal HTTP 200 and billing-restricted HTTP 200 (`awaiting_payment`/`suspended`)
 * separately per Laravel LoginController.php at c4b9b20.
 */
export async function loginWithPassword(
  input: { readonly login: string; readonly password: string },
  options: TransportOptions = {}
): Promise<Result<AuthTokenGrant, AuthRefusal>> {
  assertServerOnly("src/features/identity/adapters/auth-adapters.ts");

  const res = await executeApiOperation(
    {
      operationId: "A01",
      pathParams: undefined,
      body: {
        json: {
          login: input.login.trim(),
          password: input.password,
        },
      },
    },
    options
  );

  if (!res.ok) {
    return err(mapLoginHttpError(res.error));
  }

  const body = res.data.body;
  if (!isRecord(body) || body.success !== true || !isRecord(body.data)) {
    return err({
      outcome: "unverified_identity",
      error: createApiError({
        code: "invalid_response",
        message: "Unexpected login response envelope.",
        operationId: "A01",
      }),
      rejectionReason: null,
    });
  }

  const data = body.data;
  const token = extractValidToken(data);
  if (!token || !isRecord(data.user) || typeof data.user.id !== "number" || data.user.id <= 0) {
    return err({
      outcome: "unverified_identity",
      error: createApiError({
        code: "invalid_response",
        message: "Missing user or credential in login response.",
        operationId: "A01",
      }),
      rejectionReason: null,
    });
  }

  // Separate parser branch for billing-restricted 200 response
  // Root status is "awaiting_payment" or "suspended"; omits top-level roles/permissions arrays!
  const rootStatus = typeof body.status === "string" ? body.status.trim() : null;
  if (rootStatus === "awaiting_payment" || rootStatus === "suspended") {
    const subscription = parseSubscription(data.subscription);
    const tenant = parseTenantSummary(data.tenant, subscription);
    return ok({
      _serverToken: token,
      userId: data.user.id,
      grantRoles: null,
      isBillingRestricted: true,
      restrictedStatus: rootStatus,
      subscription,
      tenant,
    });
  }

  // Normal HTTP 200 branch
  const grantRoles = Array.isArray(data.roles)
    ? data.roles.filter((r): r is string => typeof r === "string" && r.trim().length > 0).map((r) => r.trim())
    : null;
  return ok({
    _serverToken: token,
    userId: data.user.id,
    grantRoles,
    isBillingRestricted: false,
    restrictedStatus: null,
    subscription: null,
    tenant: parseTenantSummary(data.tenant),
  });
}

/**
 * A02 POST /api/v1/auth/register
 * Creates an active player account and returns a server-only token (verified immediately via A04).
 */
export async function registerPlayer(
  input: {
    readonly name: string;
    readonly phone: string;
    readonly email: string;
    readonly password: string;
  },
  options: TransportOptions = {}
): Promise<Result<AuthTokenGrant, AuthRefusal>> {
  assertServerOnly("src/features/identity/adapters/auth-adapters.ts");

  const res = await executeApiOperation(
    {
      operationId: "A02",
      pathParams: undefined,
      body: {
        json: {
          name: input.name.trim(),
          phone: input.phone.trim(),
          email: input.email.trim(),
          password: input.password,
        },
      },
    },
    options
  );

  if (!res.ok) {
    if (res.error.status === 422 || res.error.code === "validation_error") {
      return err({ outcome: "validation_error", error: res.error, rejectionReason: null });
    }
    if (res.error.status === 429 || res.error.code === "rate_limited") {
      return err({ outcome: "rate_limited", error: res.error, rejectionReason: null });
    }
    if (res.error.code === "config_error") {
      return err({ outcome: "config_error", error: res.error, rejectionReason: null });
    }
    return err({ outcome: "network_error", error: res.error, rejectionReason: null });
  }

  const body = res.data.body;
  if (!isRecord(body) || body.success !== true || !isRecord(body.data)) {
    return err({
      outcome: "unverified_identity",
      error: createApiError({
        code: "invalid_response",
        message: "Unexpected player registration envelope.",
        operationId: "A02",
      }),
      rejectionReason: null,
    });
  }

  const data = body.data;
  const token = extractValidToken(data);
  if (!token || !isRecord(data.user) || typeof data.user.id !== "number" || data.user.id <= 0) {
    return err({
      outcome: "unverified_identity",
      error: createApiError({
        code: "invalid_response",
        message: "Missing player identity or credential in registration response.",
        operationId: "A02",
      }),
      rejectionReason: null,
    });
  }

  const grantRoles = Array.isArray(data.roles)
    ? data.roles.filter((r): r is string => typeof r === "string" && r.trim().length > 0).map((r) => r.trim())
    : null;
  return ok({
    _serverToken: token,
    userId: data.user.id,
    grantRoles,
    isBillingRestricted: false,
    restrictedStatus: null,
    subscription: null,
    tenant: null,
  });
}

/**
 * Strictly parses and validates an A04 UserProfile payload.
 * Fails closed on unknown roles, conflicting multiple roles, missing status,
 * or partner roles missing tenant affiliation. NEVER assigns a default role!
 */
export function parseCurrentIdentityResponse(
  body: unknown,
  source: "live" | "review_fixture",
  options?: {
    readonly expectedUserId?: number;
    readonly fallbackSubscription?: SafeSubscriptionSummary | null;
  }
): Result<SafeUserIdentity, AuthRefusal> {
  assertServerOnly("src/features/identity/adapters/auth-adapters.ts");

  const fail = (outcome: AuthOutcomeKind, message: string) =>
    err({
      outcome,
      error: createApiError({
        code: "invalid_response",
        message,
        operationId: "A04",
      }),
      rejectionReason: null,
    });

  if (!isRecord(body) || body.success !== true || !isRecord(body.data)) {
    return fail("unverified_identity", "Unexpected identity response envelope.");
  }

  const data = body.data;
  if (typeof data.id !== "number" || !Number.isSafeInteger(data.id) || data.id <= 0) {
    return fail("contradictory_identity", "Invalid user identifier in identity response.");
  }
  if (options?.expectedUserId && data.id !== options.expectedUserId) {
    return fail("contradictory_identity", "Identity user ID does not match active session.");
  }

  const status = asNullableString(data.status);
  if (!status || !VALID_USER_STATUSES.has(status)) {
    return fail("contradictory_identity", "Missing or unrecognized user status in identity response.");
  }

  const rawRoles = Array.isArray(data.roles)
    ? data.roles.filter((r): r is string => typeof r === "string" && r.trim().length > 0)
    : [];
  if (rawRoles.length !== 1) {
    return fail("contradictory_identity", "Identity must declare exactly one unambiguous role.");
  }
  const roleCandidate = rawRoles[0].trim();
  if (!AUTH_ROLES.has(roleCandidate as Exclude<AppRole, "guest">)) {
    return fail("contradictory_identity", "Unrecognized role in identity response.");
  }
  const role = roleCandidate as Exclude<AppRole, "guest">;

  const permissions = Array.isArray(data.permissions)
    ? data.permissions.filter((p): p is string => typeof p === "string" && p.trim().length > 0)
    : [];

  const hasRawTenant = data.tenant !== null && data.tenant !== undefined;
  const tenant = parseTenantSummary(data.tenant, options?.fallbackSubscription ?? null);
  if (hasRawTenant && !tenant) {
    return fail("contradictory_identity", "Invalid or unrecognized tenant status in identity response.");
  }
  if ((role === "tenant_owner" || role === "tenant_staff") && !tenant) {
    return fail("no_tenant", "Partner identity is missing venue affiliation.");
  }

  const isBillingRestricted =
    tenant !== null &&
    (tenant.status === "awaiting_payment" || tenant.status === "suspended");

  // Never expose owner billing subscription details to staff!
  const sanitizedTenant =
    tenant && role !== "tenant_owner"
      ? { ...tenant, subscription: null }
      : tenant;

  return ok({
    id: data.id,
    name: asNullableString(data.name),
    email: asNullableString(data.email),
    phone: asNullableString(data.phone),
    status,
    role,
    permissions,
    tenant: sanitizedTenant,
    isBillingRestricted,
    source,
  });
}

/**
 * A04 GET /api/v1/auth/me
 * Always verifies the current session credential strictly against Laravel.
 */
export async function getCurrentIdentity(
  token: string,
  options: TransportOptions & {
    readonly expectedUserId?: number;
    readonly fallbackSubscription?: SafeSubscriptionSummary | null;
  } = {}
): Promise<Result<SafeUserIdentity, AuthRefusal>> {
  assertServerOnly("src/features/identity/adapters/auth-adapters.ts");

  const res = await executeApiOperation(
    { operationId: "A04", pathParams: undefined },
    { ...options, authToken: token }
  );

  if (!res.ok) {
    if (res.error.status === 401 || res.error.code === "unauthorized") {
      return err({ outcome: "invalid_credentials", error: res.error, rejectionReason: null });
    }
    if (res.error.status === 403 || res.error.code === "forbidden") {
      return err({ outcome: "forbidden", error: res.error, rejectionReason: res.error.rejectionReason ?? null });
    }
    if (res.error.code === "config_error") {
      return err({ outcome: "config_error", error: res.error, rejectionReason: null });
    }
    return err({ outcome: "unverified_identity", error: res.error, rejectionReason: null });
  }

  return parseCurrentIdentityResponse(res.data.body, "live", {
    expectedUserId: options.expectedUserId,
    fallbackSubscription: options.fallbackSubscription,
  });
}

/**
 * A05 POST /api/v1/auth/logout
 * Calls revocation ONCE; never retries; reports honest uncertainty on timeout/network failure.
 */
export async function logoutSession(
  token: string,
  options: TransportOptions = {}
): Promise<{ readonly upstreamRevoked: boolean; readonly uncertain: boolean }> {
  assertServerOnly("src/features/identity/adapters/auth-adapters.ts");

  const res = await executeApiOperation(
    { operationId: "A05", pathParams: undefined },
    { ...options, authToken: token }
  );

  if (res.ok) {
    return { upstreamRevoked: true, uncertain: false };
  }
  // 401 means upstream token is already invalid/revoked
  if (res.error.status === 401 || res.error.code === "unauthorized") {
    return { upstreamRevoked: true, uncertain: false };
  }
  return { upstreamRevoked: false, uncertain: true };
}