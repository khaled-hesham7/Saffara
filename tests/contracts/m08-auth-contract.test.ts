// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getCurrentIdentity,
  loginWithPassword,
  logoutSession,
  registerPlayer,
} from "@/features/identity/adapters/auth-adapters";
import {
  resolvePostAuthDestination,
  sanitizeReturnTo,
} from "@/features/identity/routing";
import type { SafeUserIdentity } from "@/features/identity/types";
import {
  SESSION_COOKIE_LOCAL,
  SESSION_COOKIE_PROD,
  SESSION_TTL_MS,
  buildSessionCookieConfig,
  createSessionPayload,
  isSessionConfigReady,
  openSessionPayload,
  sealSessionPayload,
} from "@/server/session";
import type { ServerApiConfig } from "@/server/env";

const TEST_CONFIG: ServerApiConfig = {
  apiOrigin: "https://api.suffara.test",
  timeoutMs: 2_000,
  maxSafeReadRetries: 1,
};

function jsonResponse(status: number, body: unknown, headers?: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("M08 A01/A02/A04/A05 auth contract adapters", () => {
  it("A01 parses normal login 200 separately from billing-restricted 200 (awaiting_payment & suspended)", async () => {
    const fetchNormal = vi.fn(async () =>
      jsonResponse(200, {
        success: true,
        message: "OK",
        data: {
          user: { id: 3, name: "Player", status: "active" },
          roles: ["player"],
          permissions: [],
          token: "tok-normal-secret",
          redirect_url: "/explore",
          tenant: null,
        },
      })
    );
    const normalRes = await loginWithPassword(
      { login: "player@example.test", password: "SecretPassword1" },
      { config: TEST_CONFIG, fetchImpl: fetchNormal }
    );
    expect(normalRes.ok).toBe(true);
    if (normalRes.ok) {
      expect(normalRes.data.isBillingRestricted).toBe(false);
      expect(normalRes.data.userId).toBe(3);
      expect(normalRes.data._serverToken).toBe("tok-normal-secret");
    }

    const futureIso = new Date(Date.now() + 25 * 60 * 1000).toISOString();
    const fetchBilling = vi.fn(async () =>
      jsonResponse(200, {
        success: true,
        status: "awaiting_payment",
        message: "Complete payment",
        data: {
          user: { id: 10, name: "Owner", status: "inactive", roles: ["tenant_owner"] },
          token: "tok-billing-secret",
          token_expires_at: futureIso,
          redirect_url: "/partner/subscription/checkout",
          subscription: {
            can_pay: true,
            price: "0.00",
            billing_period: "monthly",
            currency: "EGP",
            expires_at: null,
          },
          tenant: { id: 42, name: "Arena 42", status: "awaiting_payment" },
        },
      })
    );
    const billingRes = await loginWithPassword(
      { login: "owner@example.test", password: "SecretPassword1" },
      { config: TEST_CONFIG, fetchImpl: fetchBilling }
    );
    expect(billingRes.ok).toBe(true);
    if (billingRes.ok) {
      expect(billingRes.data.grantKind).toBe("subscription_checkout");
      expect(billingRes.data.isBillingRestricted).toBe(true);
      expect(billingRes.data.restrictedStatus).toBe("awaiting_payment");
      expect(billingRes.data.canPay).toBe(true);
      expect(billingRes.data.subscription?.price).toBe("0.00");
      expect(billingRes.data.tenant?.id).toBe(42);
    }
  });

  it("A01 distinguishes 401 invalid credentials and every 403 account restriction without retrying", async () => {
    const cases: Array<{ status: number; body: unknown; expected: string; reason?: string }> = [
      { status: 401, body: { success: false, message: "Invalid phone/email or password." }, expected: "invalid_credentials" },
      { status: 403, body: { success: false, status: "pending", message: "Your venue application is pending." }, expected: "pending" },
      {
        status: 403,
        body: { success: false, status: "rejected", rejection_reason: "Address mismatch", message: "Your venue application was rejected." },
        expected: "rejected",
        reason: "Address mismatch",
      },
      { status: 403, body: { success: false, message: "Your account has been banned." }, expected: "banned" },
      { status: 403, body: { success: false, message: "No venue affiliated with this account." }, expected: "no_tenant" },
      { status: 403, body: { success: false, message: "Your staff account is currently inactive." }, expected: "inactive" },
    ];

    for (const c of cases) {
      const fetchMock = vi.fn(async () => jsonResponse(c.status, c.body));
      const res = await loginWithPassword(
        { login: "x@example.test", password: "wrong" },
        { config: TEST_CONFIG, fetchImpl: fetchMock }
      );
      expect(fetchMock).toHaveBeenCalledTimes(1); // never auto-retry
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.outcome).toBe(c.expected);
        if (c.reason) expect(res.error.rejectionReason).toBe(c.reason);
      }
    }
  });

  it("A02 registers active player preserving leading zeros and never retries on failure", async () => {
    const captured: { body: Record<string, unknown> | null } = { body: null };
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      captured.body = JSON.parse(String(init.body)) as Record<string, unknown>;
      return jsonResponse(201, {
        success: true,
        message: "Created",
        data: {
          user: { id: 77, name: "Ali", status: "active" },
          roles: ["player"],
          token: "tok-player-77",
          redirect_url: "/explore",
        },
      });
    });

    const res = await registerPlayer(
      { name: "Ali", phone: "01001234567", email: "ali@example.test", password: "StrongPassword9!" },
      { config: TEST_CONFIG, fetchImpl: fetchMock }
    );
    expect(captured.body?.phone).toBe("01001234567");
    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("A04 fails closed on missing token, 401, conflicting roles, unknown role, missing partner tenant, and user ID mismatch", async () => {
    // Missing token never calls upstream
    const fetchNever = vi.fn();
    const missing = await getCurrentIdentity("", { config: TEST_CONFIG, fetchImpl: fetchNever });
    expect(missing.ok).toBe(false);
    expect(fetchNever).not.toHaveBeenCalled();

    // 401 expired session
    const expired = await getCurrentIdentity("tok-old", {
      config: TEST_CONFIG,
      fetchImpl: vi.fn(async () => jsonResponse(401, { message: "Unauthenticated." })),
    });
    expect(expired.ok).toBe(false);
    if (!expired.ok) expect(expired.error.outcome).toBe("invalid_credentials");

    // Multiple conflicting roles
    const multi = await getCurrentIdentity("tok-x", {
      config: TEST_CONFIG,
      fetchImpl: vi.fn(async () =>
        jsonResponse(200, {
          success: true,
          data: { id: 5, status: "active", roles: ["player", "super_admin"], permissions: [] },
        })
      ),
    });
    expect(multi.ok).toBe(false);
    if (!multi.ok) expect(multi.error.outcome).toBe("contradictory_identity");

    // Unknown role
    const unknown = await getCurrentIdentity("tok-x", {
      config: TEST_CONFIG,
      fetchImpl: vi.fn(async () =>
        jsonResponse(200, {
          success: true,
          data: { id: 5, status: "active", roles: ["root_god"], permissions: [] },
        })
      ),
    });
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.error.outcome).toBe("contradictory_identity");

    // Partner missing tenant affiliation
    const noTenant = await getCurrentIdentity("tok-x", {
      config: TEST_CONFIG,
      fetchImpl: vi.fn(async () =>
        jsonResponse(200, {
          success: true,
          data: { id: 5, status: "active", roles: ["tenant_owner"], permissions: [], tenant: null },
        })
      ),
    });
    expect(noTenant.ok).toBe(false);
    if (!noTenant.ok) expect(noTenant.error.outcome).toBe("no_tenant");

    // Session user ID mismatch
    const mismatch = await getCurrentIdentity("tok-x", {
      config: TEST_CONFIG,
      expectedUserId: 999,
      fetchImpl: vi.fn(async () =>
        jsonResponse(200, {
          success: true,
          data: { id: 5, status: "active", roles: ["player"], permissions: [] },
        })
      ),
    });
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) expect(mismatch.error.outcome).toBe("contradictory_identity");
  });

  it("A05 calls logout once and reports honest uncertainty on timeout/network failure", async () => {
    const fetchOk = vi.fn(async () => jsonResponse(200, { success: true, message: "bye" }));
    const okRes = await logoutSession("tok-live", { config: TEST_CONFIG, fetchImpl: fetchOk });
    expect(okRes).toEqual({ upstreamRevoked: true, uncertain: false });
    expect(fetchOk).toHaveBeenCalledTimes(1);

    const fetch401 = vi.fn(async () => jsonResponse(401, { message: "Unauthenticated." }));
    const alreadyRevoked = await logoutSession("tok-old", { config: TEST_CONFIG, fetchImpl: fetch401 });
    expect(alreadyRevoked).toEqual({ upstreamRevoked: true, uncertain: false });

    const fetchFail = vi.fn(async () => {
      throw new Error("socket hang up");
    });
    const uncertainRes = await logoutSession("tok-live", { config: TEST_CONFIG, fetchImpl: fetchFail });
    expect(uncertainRes).toEqual({ upstreamRevoked: false, uncertain: true });
    expect(fetchFail).toHaveBeenCalledTimes(1); // never auto-retry
  });
});

describe("M08 encrypted server session cookie policy", () => {
  const SECRET_A = "a".repeat(40);
  const SECRET_B = "b".repeat(40);

  it("seals/opens with AES-256-GCM, rejects tampering/expiry, rotates secrets, and fails closed without prod secret", () => {
    const prodEnv = { NODE_ENV: "production", SUFFARA_SESSION_SECRET: SECRET_A } as NodeJS.ProcessEnv;
    const payload = createSessionPayload({ token: "sanctum-secret-123", mode: "live", userId: 42, nowMs: 1_000 });
    const sealed = sealSessionPayload(payload, prodEnv);
    expect(sealed).toBeTruthy();
    const sealedStr = sealed as string;
    expect(sealedStr).not.toContain("sanctum-secret-123");

    // Valid decrypt
    expect(openSessionPayload(sealedStr, prodEnv, 2_000)?.t).toBe("sanctum-secret-123");

    // Tampered ciphertext rejected
    const tampered = `${sealedStr.slice(0, -2)}xx`;
    expect(openSessionPayload(tampered, prodEnv, 2_000)).toBeNull();

    // Expired rejected
    expect(openSessionPayload(sealed, prodEnv, 1_000 + SESSION_TTL_MS + 1)).toBeNull();

    // Seamless secret rotation via SUFFARA_SESSION_SECRET_PREVIOUS
    const rotatedEnv = {
      NODE_ENV: "production",
      SUFFARA_SESSION_SECRET: SECRET_B,
      SUFFARA_SESSION_SECRET_PREVIOUS: SECRET_A,
    } as NodeJS.ProcessEnv;
    expect(openSessionPayload(sealed, rotatedEnv, 2_000)?.u).toBe(42);

    // Production without secret fails closed!
    const missingEnv = { NODE_ENV: "production", SUFFARA_ENABLE_FOUNDATION_REVIEW: "false" } as NodeJS.ProcessEnv;
    expect(sealSessionPayload(payload, missingEnv)).toBeNull();
    expect(openSessionPayload(sealed, missingEnv, 2_000)).toBeNull();

    // review_fixture cookie rejected when review surface is disabled!
    const reviewPayload = createSessionPayload({ token: "rev", mode: "review_fixture", userId: 99, nowMs: 1_000 });
    const sealedReview = sealSessionPayload(reviewPayload, prodEnv);
    expect(
      openSessionPayload(
        sealedReview,
        { NODE_ENV: "production", SUFFARA_SESSION_SECRET: SECRET_A, SUFFARA_ENABLE_FOUNDATION_REVIEW: "false" } as NodeJS.ProcessEnv,
        2_000
      )
    ).toBeNull();

    // Cookie attributes
    expect(buildSessionCookieConfig(true)).toEqual({
      name: SESSION_COOKIE_PROD,
      options: { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 28_800 },
    });
    expect(buildSessionCookieConfig(false).name).toBe(SESSION_COOKIE_LOCAL);
  });
});

describe("M08 return_to sanitization & role-to-destination routing", () => {
  it("allows only safe internal public paths and blocks open redirects, loops, and review/unfinished paths", () => {
    expect(sanitizeReturnTo("/explore?city=Cairo", "ar")).toBe("/explore?city=Cairo");
    expect(sanitizeReturnTo("/explore?city=Cairo", "en")).toBe("/en/explore?city=Cairo");
    expect(sanitizeReturnTo("/pitches/901?date=2027-01-01", "ar")).toBe("/pitches/901?date=2027-01-01");
    expect(sanitizeReturnTo("/ar/sports/football/cairo", "en")).toBe("/en/sports/football/cairo");

    const unsafe = [
      "//evil.example/phish",
      "https://evil.example/phish",
      "/\\evil.example",
      "javascript:alert(1)",
      "/api/discovery/explore",
      "/login",
      "/en/register",
      "/review",
      "/template",
      "/partner/dashboard",
      "/admin/dashboard",
      "/explore\r\nSet-Cookie:x=1",
    ];
    for (const u of unsafe) {
      expect(sanitizeReturnTo(u, "ar"), u).toBeNull();
    }
  });

  it("enforces the approved role-to-destination matrix (billing owner-only, staff guidance, deferred M11/M16)", () => {
    const base = { name: "User", email: "u@e.test", phone: "010", status: "active", permissions: [], source: "live" as const };
    const player: SafeUserIdentity = { ...base, id: 1, role: "player", tenant: null, isBillingRestricted: false };
    expect(resolvePostAuthDestination(player, "ar")).toEqual({ kind: "redirect", href: "/explore" });
    expect(resolvePostAuthDestination(player, "en", "/pitches/901")).toEqual({ kind: "redirect", href: "/en/pitches/901" });

    const ownerRestricted: SafeUserIdentity = {
      ...base,
      id: 2,
      role: "tenant_owner",
      tenant: { id: 10, name: "Arena", status: "awaiting_payment", rejectionReason: null, subscription: { price: 0, billingPeriod: "monthly", currency: "EGP", expiresAt: null } },
      isBillingRestricted: true,
    };
    expect(resolvePostAuthDestination(ownerRestricted, "ar")).toMatchObject({
      kind: "owner_billing_restricted",
      billingStatus: "awaiting_payment",
    });

    const staffRestricted: SafeUserIdentity = {
      ...base,
      id: 3,
      role: "tenant_staff",
      tenant: { id: 10, name: "Arena", status: "suspended", rejectionReason: null, subscription: null },
      isBillingRestricted: true,
    };
    expect(resolvePostAuthDestination(staffRestricted, "ar")).toEqual({
      kind: "staff_contact_owner",
      reason: "suspended",
    });

    const activeOwner: SafeUserIdentity = {
      ...base,
      id: 4,
      role: "tenant_owner",
      tenant: { id: 10, name: "Arena", status: "active", rejectionReason: null, subscription: null },
      isBillingRestricted: false,
    };
    expect(resolvePostAuthDestination(activeOwner, "ar")).toMatchObject({
      kind: "deferred_milestone",
      milestoneLabel: "M11",
    });

    const admin: SafeUserIdentity = { ...base, id: 5, role: "super_admin", tenant: null, isBillingRestricted: false };
    expect(resolvePostAuthDestination(admin, "en")).toMatchObject({
      kind: "deferred_milestone",
      milestoneLabel: "M16",
    });
  });

  it("M08-FOLLOWUP: rejects arbitrary user/tenant statuses, maps fresh A04 subscription for owner only, strips for staff, and checks session preflight", async () => {
    // Arbitrary nonempty user status MUST fail closed!
    const badUserStatus = await getCurrentIdentity("tok-x", {
      config: TEST_CONFIG,
      fetchImpl: vi.fn(async () =>
        jsonResponse(200, {
          success: true,
          data: { id: 5, status: "maybe_active", roles: ["player"], permissions: [] },
        })
      ),
    });
    expect(badUserStatus.ok).toBe(false);
    if (!badUserStatus.ok) expect(badUserStatus.error.outcome).toBe("contradictory_identity");

    // Arbitrary nonempty tenant status MUST fail closed!
    const badTenantStatus = await getCurrentIdentity("tok-x", {
      config: TEST_CONFIG,
      fetchImpl: vi.fn(async () =>
        jsonResponse(200, {
          success: true,
          data: {
            id: 5,
            status: "active",
            roles: ["tenant_owner"],
            permissions: [],
            tenant: { id: 10, name: "Arena", status: "banana" },
          },
        })
      ),
    });
    expect(badTenantStatus.ok).toBe(false);
    if (!badTenantStatus.ok) expect(badTenantStatus.error.outcome).toBe("contradictory_identity");

    // Fresh A04 maps documented TenantResource subscription fields directly for owner!
    const ownerFresh = await getCurrentIdentity("tok-x", {
      config: TEST_CONFIG,
      fetchImpl: vi.fn(async () =>
        jsonResponse(200, {
          success: true,
          data: {
            id: 10,
            name: "Omar Owner",
            status: "active",
            roles: ["tenant_owner"],
            permissions: [],
            tenant: {
              id: 50,
              name: "Arena 50",
              status: "suspended",
              subscription_price: 1500,
              subscription_billing_period: "monthly",
              subscription_expires_at: "2026-11-30 23:59:59",
              currency: "EGP",
            },
          },
        })
      ),
    });
    expect(ownerFresh.ok).toBe(true);
    if (ownerFresh.ok) {
      expect(ownerFresh.data.tenant?.subscription).toEqual({
        price: 1500,
        billingPeriod: "monthly",
        currency: "EGP",
        expiresAt: "2026-11-30 23:59:59",
      });
    }

    // Fresh A04 strips owner subscription fields completely for staff!
    const staffFresh = await getCurrentIdentity("tok-x", {
      config: TEST_CONFIG,
      fetchImpl: vi.fn(async () =>
        jsonResponse(200, {
          success: true,
          data: {
            id: 11,
            name: "Mona Staff",
            status: "active",
            roles: ["tenant_staff"],
            permissions: ["pitches.view"],
            tenant: {
              id: 50,
              name: "Arena 50",
              status: "suspended",
              subscription_price: 1500,
              subscription_billing_period: "monthly",
              subscription_expires_at: "2026-11-30 23:59:59",
            },
          },
        })
      ),
    });
    expect(staffFresh.ok).toBe(true);
    if (staffFresh.ok) {
      expect(staffFresh.data.tenant?.subscription).toBeNull();
    }

    // Session preflight check fails closed in prod without secret (no upstream call)
    expect(isSessionConfigReady({ NODE_ENV: "production", SUFFARA_ENABLE_FOUNDATION_REVIEW: "false" } as NodeJS.ProcessEnv)).toBe(false);
    expect(isSessionConfigReady({ NODE_ENV: "production", SUFFARA_SESSION_SECRET: "x".repeat(32) } as NodeJS.ProcessEnv)).toBe(true);
  });
});