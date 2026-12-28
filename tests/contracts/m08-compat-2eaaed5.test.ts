// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  classifyPublicBrowseCacheScope,
  projectPublicBrowseResult,
} from "@/data/discovery/get-explore-venues";
import {
  explorePitches,
  getPlayerPitchAvailableSlots,
  getPlayerPitchDetail,
  getVenueTodayIsoDate,
  isValidIanaTimeZone,
  validateAvailableSlotsQuery,
  validateExploreQuery,
} from "@/features/discovery/adapters";
import { computeRequiredOperatingDates } from "@/features/discovery/playing-date";
import {
  getRestrictedSubscriptionAccess,
  loginWithPassword,
  parseRestrictedSubscriptionResponse,
} from "@/features/identity/adapters/auth-adapters";
import {
  CHECKOUT_SESSION_TTL_MS,
  createCheckoutSessionPayload,
  openSessionPayload,
  sealSessionPayload,
} from "@/server/session";
import { OPERATION_ALLOWLIST } from "@/server/operations";
import type { ServerApiConfig } from "@/server/env";
import { submitVenueApplication } from "@/features/applications/application-adapter";

const TEST_CONFIG: ServerApiConfig = {
  apiOrigin: "https://api.suffara.test",
  timeoutMs: 2500,
  maxSafeReadRetries: 0,
};

const TEST_ENV: NodeJS.ProcessEnv = {
  NODE_ENV: "production",
  SUFFARA_SESSION_SECRET: "a-very-strong-test-session-secret-0123456789abcdef",
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Laravel 2eaaed5 compatibility suite (auth, checkout isolation, A06, A42-A44, A03)", () => {
  it("keeps A07 disconnected and registers A06 as private, non-retryable, uncached", () => {
    expect("A07" in OPERATION_ALLOWLIST).toBe(false);
    expect(OPERATION_ALLOWLIST.A06).toMatchObject({
      method: "GET",
      access: "self",
      routeTemplate: "/api/v1/partner/subscription",
      retryable: false,
      cacheMode: "no-store",
    });
  });

  it("A01 restricted grant validates user.roles, inactive-owner exception, token_expires_at, and can_pay", async () => {
    const now = Date.now();
    const validExp = new Date(now + 25 * 60_000).toISOString();

    // Legitimate inactive tenant_owner awaiting_payment -> accepted as subscription_checkout
    const ownerRes = await loginWithPassword(
      { login: "owner@example.test", password: "pw" },
      {
        config: TEST_CONFIG,
        fetchImpl: async () =>
          jsonResponse(200, {
            success: true,
            status: "awaiting_payment",
            data: {
              user: { id: 11, name: "Owner", status: "inactive", roles: ["tenant_owner"] },
              token: "tok-checkout-owner",
              token_expires_at: validExp,
              subscription: {
                can_pay: true,
                price: "1500.00",
                billing_period: "monthly",
                subscription_period_days: 30,
                currency: "EGP",
                country_code: "EG",
                timezone: "Africa/Cairo",
                expires_at: null,
              },
              tenant: { id: 77, name: "Cairo Club", status: "awaiting_payment" },
            },
          }),
      }
    );
    expect(ownerRes.ok).toBe(true);
    if (ownerRes.ok) {
      expect(ownerRes.data.grantKind).toBe("subscription_checkout");
      expect(ownerRes.data.canPay).toBe(true);
      expect(ownerRes.data.subscription?.subscriptionPeriodDays).toBe(30);
    }

    // Delegated viewer staff (can_pay: false) -> accepted as checkout grant, billing stripped!
    const viewerRes = await loginWithPassword(
      { login: "viewer@example.test", password: "pw" },
      {
        config: TEST_CONFIG,
        fetchImpl: async () =>
          jsonResponse(200, {
            success: true,
            status: "suspended",
            data: {
              user: { id: 12, name: "Viewer", status: "active", roles: ["tenant_staff"] },
              token: "tok-checkout-viewer",
              token_expires_at: validExp,
              subscription: { can_pay: false, price: "1500.00", currency: "EGP" },
              tenant: { id: 77, name: "Cairo Club", status: "suspended" },
            },
          }),
      }
    );
    expect(viewerRes.ok).toBe(true);
    if (viewerRes.ok) {
      expect(viewerRes.data.grantKind).toBe("subscription_checkout");
      expect(viewerRes.data.canPay).toBe(false);
      expect(viewerRes.data.subscription).toBeNull();
      expect(viewerRes.data.tenant?.subscription).toBeNull();
    }

    // Rejected invalid restricted grants (inactive staff, banned, missing expiry, expired, missing can_pay, generic/missing role)
    const badPayloads = [
      { user: { id: 13, status: "inactive", roles: ["tenant_staff"] }, token_expires_at: validExp, sub: { can_pay: true }, tenantStatus: "suspended" },
      { user: { id: 14, status: "banned", roles: ["tenant_owner"] }, token_expires_at: validExp, sub: { can_pay: true }, tenantStatus: "suspended" },
      { user: { id: 15, status: "active", roles: ["tenant_owner"] }, token_expires_at: "not-a-date", sub: { can_pay: true }, tenantStatus: "suspended" },
      { user: { id: 16, status: "active", roles: ["tenant_owner"] }, token_expires_at: new Date(now - 60_000).toISOString(), sub: { can_pay: true }, tenantStatus: "suspended" },
      { user: { id: 17, status: "active", roles: ["tenant_owner"] }, token_expires_at: validExp, sub: { price: "500.00" }, tenantStatus: "suspended" },
      { user: { id: 18, status: "active" }, token_expires_at: validExp, sub: { can_pay: true }, tenantStatus: "suspended" },
      { user: { id: 19, status: "active", roles: ["tenant_owner"] }, token_expires_at: validExp, sub: { can_pay: true }, tenantStatus: "active" },
    ];
    for (const bp of badPayloads) {
      const res = await loginWithPassword(
        { login: "bad@example.test", password: "pw" },
        {
          config: TEST_CONFIG,
          fetchImpl: async () =>
            jsonResponse(200, {
              success: true,
              status: "suspended",
              data: {
                user: bp.user,
                token: "tok-bad",
                token_expires_at: bp.token_expires_at,
                subscription: bp.sub,
                tenant: { id: 77, name: "Club", status: bp.tenantStatus },
              },
            }),
        }
      );
      expect(res.ok, JSON.stringify(bp)).toBe(false);
    }
  });

  it("seals and discriminates account vs subscription_checkout sessions and caps TTL at 30m", () => {
    const nowMs = Date.UTC(2026, 11, 28, 10, 0, 0);
    const farUpstream = nowMs + 6 * 60 * 60_000;
    const checkout = createCheckoutSessionPayload({
      token: "tok-chk",
      mode: "live",
      userId: 11,
      tenantId: 77,
      restrictedStatus: "suspended",
      tokenExpiresAtMs: farUpstream,
      nowMs,
    });
    expect(checkout).not.toBeNull();
    expect(checkout!.k).toBe("subscription_checkout");
    expect(checkout!.exp).toBe(nowMs + CHECKOUT_SESSION_TTL_MS);

    const sealed = sealSessionPayload(checkout!, TEST_ENV);
    expect(sealed).not.toBeNull();
    expect(openSessionPayload(sealed, TEST_ENV, nowMs + 1000)?.k).toBe("subscription_checkout");
    // Expired right at 30m
    expect(openSessionPayload(sealed, TEST_ENV, nowMs + CHECKOUT_SESSION_TTL_MS)).toBeNull();

    // Legacy cookie missing `k` MUST be rejected safely!
    const legacySealed = sealSessionPayload(
      {
        t: "tok-legacy",
        m: "live",
        u: 1,
        iat: nowMs,
        exp: nowMs + 3600_000,
        sid: "abc",
      } as unknown as Parameters<typeof sealSessionPayload>[0],
      TEST_ENV
    );
    expect(openSessionPayload(legacySealed, TEST_ENV, nowMs + 1000)).toBeNull();
  });

  it("A06 validates tenant match, keeps actorIdentityVerified=false, and distinguishes 401/403/500", async () => {
    const valid = parseRestrictedSubscriptionResponse(
      {
        success: true,
        data: {
          can_pay: true,
          status: "awaiting_payment",
          currency: "EGP",
          country_code: "EG",
          timezone: "Africa/Cairo",
          subscription_period_days: 30,
          tenant: { id: 77, name: "Cairo Club" },
        },
      },
      77
    );
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.data.actorIdentityVerified).toBe(false);
      expect(valid.data.canPay).toBe(true);
    }

    // Tenant mismatch -> contradictory_identity
    const mismatch = parseRestrictedSubscriptionResponse(
      {
        success: true,
        data: { can_pay: false, status: "suspended", tenant: { id: 99, name: "Other" } },
      },
      77
    );
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) expect(mismatch.error.outcome).toBe("contradictory_identity");

    // 401 expired, 403 denied, 503 temporary failure
    for (const [status, expectedOutcome] of [
      [401, "invalid_credentials"],
      [403, "forbidden"],
      [503, "unverified_identity"],
    ] as const) {
      const r = await getRestrictedSubscriptionAccess("tok", {
        config: TEST_CONFIG,
        expectedTenantId: 77,
        fetchImpl: async () => jsonResponse(status, { success: false, message: "Err" }),
      });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.outcome).toBe(expectedOutcome);
    }
  });

  it("A42 supports country/currency, UTC today-2 lower bound, midnight wrap ranges, and isolates cache by market", async () => {
    // UTC today - 2 allowed; UTC today - 3 rejected
    expect(validateExploreQuery({ date: "2026-12-26" }, "2026-12-28").ok).toBe(true);
    expect(validateExploreQuery({ date: "2026-12-25" }, "2026-12-28").ok).toBe(false);

    // Midnight wrap range allowed; equal or unpaired rejected
    expect(validateExploreQuery({ timeFrom: "22:00", timeTo: "02:00" }).ok).toBe(true);
    expect(validateExploreQuery({ timeFrom: "22:00", timeTo: "22:00" }).ok).toBe(false);
    expect(validateExploreQuery({ timeFrom: "22:00" }).ok).toBe(false);
    expect(validateExploreQuery({ countryCode: "eg", currency: "egp" }).ok).toBe(true);

    // Cache isolation: any market filter bypasses shared cache!
    expect(classifyPublicBrowseCacheScope({ countryCode: "EG" })).toEqual({ eligible: false });
    expect(classifyPublicBrowseCacheScope({ currency: "SAR" })).toEqual({ eligible: false });

    const exploreRes = await explorePitches(
      { countryCode: "EG", currency: "EGP", timeFrom: "22:00", timeTo: "02:00" },
      {
        config: TEST_CONFIG,
        todayIsoDate: "2026-12-28",
        fetchImpl: async () =>
          jsonResponse(200, {
            success: true,
            meta: {
              pagination: { current_page: 1, per_page: 15, total: 1, last_page: 1 },
              applied_filters: {
                has_coordinates: false,
                date_mode: "venue_today",
                country_code: "EG",
                currency: "EGP",
              },
            },
            data: [
              {
                id: 1,
                name: "Nile Arena",
                country_code: "EG",
                currency: "EGP",
                timezone: "Africa/Cairo",
                phone: "01001234567",
                pitches: [
                  {
                    id: 10,
                    name: "Court A",
                    slot_duration_minutes: 90,
                    currency: "EGP",
                    online_day_price: 300,
                    online_night_price: 450,
                  },
                ],
              },
            ],
          }),
      }
    );
    expect(exploreRes.ok).toBe(true);
    if (exploreRes.ok) {
      expect(exploreRes.data.appliedFilters.dateMode).toBe("venue_today");
      expect(exploreRes.data.venues[0].timezone).toBe("Africa/Cairo");
      expect(exploreRes.data.venues[0].pitches[0].slotDurationMinutes).toBe(90);
      const projected = projectPublicBrowseResult(exploreRes.data);
      expect(projected.venues[0].phone).toBeNull();
      expect(projected.venues[0].currency).toBe("EGP");
      expect(projected.venues[0].pitches[0].slotDurationMinutes).toBe(90);
    }
  });

  it("A43/A44 handle UTC vs Cairo midnight, valid/invalid IANA timezones, +59/+60, overnight prior day, and KWD/SAR currency", async () => {
    // 2026-12-28T22:30:00Z is Dec 28 in UTC, Dec 29 in Africa/Cairo (UTC+2)
    const lateUtc = () => new Date("2026-12-28T22:30:00Z");
    expect(getVenueTodayIsoDate("Africa/Cairo", lateUtc)).toBe("2026-12-29");
    expect(isValidIanaTimeZone("Africa/Cairo")).toBe(true);
    expect(isValidIanaTimeZone("Invalid/Zone")).toBe(false);
    expect(getVenueTodayIsoDate("Invalid/Zone", lateUtc)).toBeNull();

    // +59 allowed, +60 rejected; -1 rejected ordinarily, allowed with allowPriorDayOvernight
    expect(validateAvailableSlotsQuery({ date: "2027-02-23" }, "2026-12-26").ok).toBe(true);
    expect(validateAvailableSlotsQuery({ date: "2027-02-24" }, "2026-12-26").ok).toBe(false);
    expect(validateAvailableSlotsQuery({ date: "2026-12-25" }, "2026-12-26").ok).toBe(false);
    expect(
      validateAvailableSlotsQuery(
        { date: "2026-12-25", allowPriorDayOvernight: true },
        "2026-12-26"
      ).ok
    ).toBe(true);

    // Overnight planner includes yesterday only for overnight shifts
    const ovPlan = computeRequiredOperatingDates("2026-12-29", "18:00", "02:00", "2026-12-29");
    expect(ovPlan.permittedDates).toEqual(["2026-12-28", "2026-12-29"]);

    // A43 maps valid timezone and rejects invalid timezone cleanly to null
    const a43 = await getPlayerPitchDetail(21, {}, {
      config: TEST_CONFIG,
      fetchImpl: async () =>
        jsonResponse(200, {
          success: true,
          data: {
            id: 21,
            name: "Court KW",
            timezone: "Asia/Kuwait",
            currency: "KWD",
            country_code: "KW",
            slot_duration_minutes: 60,
            venue: { id: 5, name: "Gulf Arena" },
          },
        }),
    });
    expect(a43.ok).toBe(true);
    if (a43.ok) {
      expect(a43.data.venueTimeZone).toBe("Asia/Kuwait");
      expect(a43.data.currency).toBe("KWD");
    }

    // A44 parses duration_minutes, deposit_amount, remaining_amount, currency & rejects invalid timezone
    const a44BadTz = await getPlayerPitchAvailableSlots(
      21,
      { date: "2026-12-29" },
      {
        config: TEST_CONFIG,
        todayIsoDate: "2026-12-28",
        fetchImpl: async () =>
          jsonResponse(200, {
            success: true,
            data: {
              pitch: { id: 21, name: "Court" },
              date: "2026-12-29",
              timezone: "Not/A_Zone",
              available_count: 0,
              slots: [],
            },
          }),
      }
    );
    expect(a44BadTz.ok).toBe(false);

    const a44Ok = await getPlayerPitchAvailableSlots(
      21,
      { date: "2026-12-29" },
      {
        config: TEST_CONFIG,
        todayIsoDate: "2026-12-28",
        fetchImpl: async () =>
          jsonResponse(200, {
            success: true,
            data: {
              pitch: { id: 21, name: "Court KW", slot_duration_minutes: 90 },
              date: "2026-12-29",
              timezone: "Asia/Kuwait",
              currency: "KWD",
              country_code: "KW",
              available_count: 1,
              slots: [
                {
                  id: 301,
                  date: "2026-12-29",
                  start_time: "20:00",
                  end_time: "21:30",
                  duration_minutes: 90,
                  online_price: 12.5,
                  deposit_amount: 5.0,
                  remaining_amount: 7.5,
                  currency: "KWD",
                },
              ],
            },
          }),
      }
    );
    expect(a44Ok.ok).toBe(true);
    if (a44Ok.ok) {
      expect(a44Ok.data.currency).toBe("KWD");
      expect(a44Ok.data.slots[0].durationMinutes).toBe(90);
      expect(a44Ok.data.slots[0].depositAmount).toBe(5);
      expect(a44Ok.data.slots[0].remainingAmount).toBe(7.5);
    }
  });

  it("A03 preserves Egypt defaults when market fields are omitted and maps 422 mismatched timezone", async () => {
    const fd = new FormData();
    fd.set("owner_name", "Owner");
    fd.set("owner_phone", "01000000009");
    fd.set("owner_email", "owner@eg.test");
    fd.set("owner_password", "StrongPass1!");
    fd.set("name", "Egypt Arena");
    fd.set("city", "Cairo");
    fd.set("address", "Nasr City");
    fd.set("phone", "01000000010");

    const okRes = await submitVenueApplication(fd, {
      config: TEST_CONFIG,
      fetchImpl: async () =>
        jsonResponse(201, {
          success: true,
          data: {
            tenant: {
              id: 55,
              name: "Egypt Arena",
              status: "pending",
              owner: { id: 9, name: "Owner", status: "inactive" },
            },
          },
        }),
    });
    expect(okRes.ok).toBe(true);

    const badTzRes = await submitVenueApplication(fd, {
      config: TEST_CONFIG,
      fetchImpl: async () =>
        jsonResponse(422, {
          message: "Validation failed",
          errors: { timezone: ["The selected timezone is invalid."] },
        }),
    });
    expect(badTzRes.ok).toBe(false);
    if (!badTzRes.ok) {
      expect(badTzRes.error.status).toBe(422);
      expect(badTzRes.error.fieldErrors?.timezone).toBeTruthy();
    }
  });
});
