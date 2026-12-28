// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  explorePitches,
  getPlayerPitchAvailableSlots,
  getPlayerPitchDetail,
  parseExploreResponse,
} from "@/features/discovery/adapters";
import { createStaleResponseGuard, parseRetryAfterMs } from "@/lib/results";
import {
  REDACTED_MARKER,
  assertServerOnly,
  executeApiOperation,
  redactSensitiveData,
  resolveServerApiConfig,
  sanitizeUrlForLog,
  validatePositiveIntegerId,
  type SafeLogEntry,
  type ServerApiConfig,
} from "@/server";
import {
  FIXTURE_A42_EMPTY,
  FIXTURE_A42_VALID,
  FIXTURE_A43_VALID,
  FIXTURE_A44_OVERNIGHT,
} from "./fixtures/a42-a44-fixtures";

const TEST_CONFIG: ServerApiConfig = {
  apiOrigin: "https://api.example.test",
  timeoutMs: 5_000,
  maxSafeReadRetries: 1,
};

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("M05 server config & origin restrictions", () => {
  it("fails closed on missing, invalid, credentialed, path-bearing, or insecure non-loopback origins", () => {
    expect(resolveServerApiConfig({}).ok).toBe(false);
    expect(resolveServerApiConfig({ SUFFARA_API_ORIGIN: "not-a-url" }).ok).toBe(false);
    expect(resolveServerApiConfig({ SUFFARA_API_ORIGIN: "ftp://api.example.test" }).ok).toBe(false);
    expect(
      resolveServerApiConfig({ SUFFARA_API_ORIGIN: "https://user:pass@api.example.test" }).ok
    ).toBe(false);
    expect(
      resolveServerApiConfig({ SUFFARA_API_ORIGIN: "https://api.example.test/api/v1" }).ok
    ).toBe(false);
    expect(
      resolveServerApiConfig({ SUFFARA_API_ORIGIN: "https://api.example.test?foo=1" }).ok
    ).toBe(false);
    expect(
      resolveServerApiConfig({
        SUFFARA_API_ORIGIN: "http://api.example.test",
        NODE_ENV: "production",
      }).ok
    ).toBe(false);
    expect(
      resolveServerApiConfig({
        SUFFARA_API_ORIGIN: "http://127.0.0.1:8000",
        NODE_ENV: "production",
      }).ok
    ).toBe(false);
  });

  it("accepts valid HTTPS origins and explicit loopback dev opt-in", () => {
    const httpsRes = resolveServerApiConfig({
      SUFFARA_API_ORIGIN: "https://api.example.test/",
      SUFFARA_API_TIMEOUT_MS: "12000",
      SUFFARA_API_MAX_RETRIES: "5", // clamped to max 1
      NODE_ENV: "production",
    });
    expect(httpsRes).toEqual({
      ok: true,
      data: {
        apiOrigin: "https://api.example.test",
        timeoutMs: 12_000,
        maxSafeReadRetries: 1,
      },
    });

    const localRes = resolveServerApiConfig({
      SUFFARA_API_ORIGIN: "http://127.0.0.1:8000",
      SUFFARA_ALLOW_INSECURE_LOCAL_API: "true",
      NODE_ENV: "production",
    });
    expect(localRes.ok).toBe(true);
  });
});

describe("M05 allowlist, method restrictions, and path parameter binding", () => {
  it("rejects operations outside A42–A44 and non-GET methods without issuing fetch", async () => {
    const fetchSpy = vi.fn();

    const disallowedOp = await executeApiOperation(
      { operationId: "A19" as "A42", pathParams: undefined },
      { config: TEST_CONFIG, fetchImpl: fetchSpy }
    );
    expect(disallowedOp.ok).toBe(false);
    if (!disallowedOp.ok) {
      expect(disallowedOp.error.code).toBe("disallowed_operation");
    }

    const disallowedMethod = await executeApiOperation(
      { operationId: "A42", pathParams: undefined },
      { config: TEST_CONFIG, method: "POST", fetchImpl: fetchSpy }
    );
    expect(disallowedMethod.ok).toBe(false);
    if (!disallowedMethod.ok) {
      expect(disallowedMethod.error.code).toBe("disallowed_operation");
    }

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("strictly validates positive integer IDs and blocks traversal/coercion strings", async () => {
    const invalidIds: unknown[] = [
      0,
      -5,
      1.5,
      NaN,
      "",
      " ",
      "021",
      "21.0",
      "1e2",
      "../admin",
      "21/slots",
      "21?x=1",
    ];
    for (const bad of invalidIds) {
      expect(validatePositiveIntegerId(bad, "pitch").ok).toBe(false);
    }
    expect(validatePositiveIntegerId(21, "pitch")).toEqual({ ok: true, data: 21 });
    expect(validatePositiveIntegerId("21", "pitch")).toEqual({ ok: true, data: 21 });

    const fetchSpy = vi.fn();
    const res = await getPlayerPitchDetail("21.0", {}, { config: TEST_CONFIG, fetchImpl: fetchSpy });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("invalid_request");
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects unexpected 3xx redirects without following Location", async () => {
    const fetchSpy = vi.fn(async (_url: string, init: RequestInit) => {
      expect(init.redirect).toBe("manual");
      expect(init.cache).toBe("no-store");
      return new Response("", {
        status: 302,
        headers: { Location: "https://evil.example.test/steal" },
      });
    });

    const res = await explorePitches({}, { config: TEST_CONFIG, fetchImpl: fetchSpy });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe("unexpected_redirect");
      expect(res.error.status).toBe(302);
    }
  });
});

describe("M05 discovery contract adapters (A42, A43, A44)", () => {
  it("A42 parses valid paginated venues, preserves zero price & distance, and omits raw coords from model", async () => {
    const logs: SafeLogEntry[] = [];
    const fetchSpy = vi.fn(async (url: string) => {
      expect(url).toContain("https://api.example.test/api/v1/player/explore?");
      expect(url).toContain("city=Cairo");
      expect(url).toContain("page=2");
      expect(url).not.toContain("filter%5B");
      return jsonResponse(FIXTURE_A42_VALID);
    });

    const res = await explorePitches(
      {
        city: "Cairo",
        sportType: "football",
        latitude: 30.0444,
        longitude: 31.2357,
        sort: "distance",
        page: 2,
        perPage: 10,
        date: "2026-12-24",
        time: "23:00",
      },
      {
        config: TEST_CONFIG,
        fetchImpl: fetchSpy,
        todayIsoDate: "2026-12-24",
        logger: (entry) => logs.push(entry),
      }
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.pagination).toEqual({
        currentPage: 2,
        perPage: 10,
        total: 15,
        lastPage: 2,
      });
      expect(res.data.appliedFilters.hasCoordinates).toBe(true);
      expect("latitude" in res.data.appliedFilters).toBe(false);
      expect("longitude" in res.data.appliedFilters).toBe(false);

      const venue = res.data.venues[0];
      expect(venue.phone).toBe("01000000003");
      expect(venue.distanceKm).toBe(0);
      expect(venue.startingPrice).toBe(0);
      expect(venue.pitches[0].onlineDayPrice).toBe(0);
      expect(venue.pitches[0].startingPrice).toBe(0);
    }

    // Logged URL MUST redact precise latitude & longitude!
    const serializedLogs = JSON.stringify(logs);
    expect(serializedLogs).not.toContain("30.0444");
    expect(serializedLogs).not.toContain("31.2357");
  });

  it("A42 handles empty results and rejects invalid query combinations client-side", async () => {
    const emptyRes = await explorePitches(
      { city: "Aswan" },
      { config: TEST_CONFIG, fetchImpl: async () => jsonResponse(FIXTURE_A42_EMPTY) }
    );
    expect(emptyRes.ok).toBe(true);
    if (emptyRes.ok) {
      expect(emptyRes.data.venues).toEqual([]);
      expect(emptyRes.data.pagination.total).toBe(0);
    }

    // Partial coordinates, distance sort without coords, equal time bounds, unpaired time bound, per_page > 50, invalid calendar date
    expect(
      (await explorePitches({ latitude: 30.0 }, { config: TEST_CONFIG })).ok
    ).toBe(false);
    expect(
      (await explorePitches({ sort: "distance" }, { config: TEST_CONFIG })).ok
    ).toBe(false);
    expect(
      (
        await explorePitches(
          { timeFrom: "22:00", timeTo: "22:00" },
          { config: TEST_CONFIG }
        )
      ).ok
    ).toBe(false);
    expect(
      (
        await explorePitches(
          { timeFrom: "22:00" },
          { config: TEST_CONFIG }
        )
      ).ok
    ).toBe(false);
    expect(
      (await explorePitches({ perPage: 99 }, { config: TEST_CONFIG })).ok
    ).toBe(false);
    expect(
      (await explorePitches({ date: "2026-02-30" }, { config: TEST_CONFIG })).ok
    ).toBe(false);
  });

  it("A43 parses pitch detail preserving zero prices, zero latitude, and nullable media", async () => {
    const res = await getPlayerPitchDetail(
      21,
      { latitude: 30.04, longitude: 31.24 },
      { config: TEST_CONFIG, fetchImpl: async () => jsonResponse(FIXTURE_A43_VALID) }
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.onlineDayPrice).toBe(0);
      expect(res.data.onlineNightPrice).toBe(420.5);
      expect(res.data.distanceKm).toBe(0);
      expect(res.data.venue.latitude).toBe(0);
      expect(res.data.venue.phone).toBe("01000000003");
      expect(res.data.videos[0].mimeType).toBe("video/mp4");
    }

    // Missing coordinate partner rejected before fetch
    const bad = await getPlayerPitchDetail(21, { latitude: 30.04 }, { config: TEST_CONFIG });
    expect(bad.ok).toBe(false);
  });

  it("A44 preserves raw D29 operating date, derives actual Friday date with verified hours, distinguishes 0 vs null vs missing, and NEVER retries", async () => {
    const res = await getPlayerPitchAvailableSlots(
      21,
      {
        date: "2026-12-24",
        openingTime: "18:00",
        closingTime: "03:00",
      },
      {
        config: TEST_CONFIG,
        todayIsoDate: "2026-12-24",
        fetchImpl: async () => jsonResponse(FIXTURE_A44_OVERNIGHT),
      }
    );

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.channelStatusProvided).toBe(false);
      // 23:00 stays on Thursday Dec 24
      expect(res.data.slots[0].operatingDate).toBe("2026-12-24");
      expect(res.data.slots[0].actualDate).toBe("2026-12-24");
      expect(res.data.slots[0].isOvernightRollover).toBe(false);
      // 00:00 retains raw operating date Dec 24 while derived actualDate rolls to Friday Dec 25!
      expect(res.data.slots[1].operatingDate).toBe("2026-12-24");
      expect(res.data.slots[1].actualDate).toBe("2026-12-25");
      expect(res.data.slots[1].isOvernightRollover).toBe(true);
      expect(res.data.slots[1].onlinePrice).toBe(0);
      // Explicit null preserved distinctly from 0
      expect(res.data.slots[2].onlinePrice).toBeNull();
    }

    // Equal opening & closing hours leave D29 unresolved instead of guessing
    const ambiguous = await getPlayerPitchAvailableSlots(
      21,
      { date: "2026-12-24", openingTime: "09:00", closingTime: "09:00" },
      {
        config: TEST_CONFIG,
        todayIsoDate: "2026-12-24",
        fetchImpl: async () => jsonResponse(FIXTURE_A44_OVERNIGHT),
      }
    );
    expect(ambiguous.ok).toBe(true);
    if (ambiguous.ok) {
      expect(ambiguous.data.slots[1].actualDate).toBeNull();
      expect(ambiguous.data.slots[1].unresolvedDateReason).toBe("ambiguous_operating_hours");
    }

    // Past & +61 dates rejected before issuing upstream read
    expect(
      (
        await getPlayerPitchAvailableSlots(
          21,
          { date: "2026-12-23" },
          { config: TEST_CONFIG, todayIsoDate: "2026-12-24" }
        )
      ).ok
    ).toBe(false);
    expect(
      (
        await getPlayerPitchAvailableSlots(
          21,
          { date: "2027-02-23" },
          { config: TEST_CONFIG, todayIsoDate: "2026-12-24" }
        )
      ).ok
    ).toBe(false);

    // Malformed date rejected before reaching Carbon::parse
    expect(
      (
        await getPlayerPitchAvailableSlots(
          21,
          { date: "not-a-date" },
          { config: TEST_CONFIG }
        )
      ).ok
    ).toBe(false);

    // CRITICAL: A44 must NEVER auto-retry because Laravel may generate slots on read!
    const failingA44Fetch = vi.fn(async () => jsonResponse({ message: "fail" }, 503));
    const failedA44 = await getPlayerPitchAvailableSlots(
      21,
      { date: "2026-12-24" },
      {
        config: TEST_CONFIG,
        todayIsoDate: "2026-12-24",
        fetchImpl: failingA44Fetch,
        sleepImpl: async () => {},
      }
    );
    expect(failedA44.ok).toBe(false);
    expect(failingA44Fetch).toHaveBeenCalledTimes(1);
  });

  it("distinguishes missing property (undefined) from explicit null and zero in parseExploreResponse", () => {
    const missingFieldPayload = {
      success: true,
      meta: {
        pagination: { current_page: 1, per_page: 15, total: 1, last_page: 1 },
      },
      data: [
        {
          id: 1,
          name: "Minimal Venue",
          // phone, distance_km, starting_price intentionally omitted!
          pitches: [
            {
              id: 2,
              name: "Minimal Pitch",
              online_day_price: 0,
              online_night_price: null,
              // starting_price intentionally omitted!
            },
          ],
        },
      ],
    };

    const res = parseExploreResponse(missingFieldPayload);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.venues[0].phone).toBeUndefined();
      expect(res.data.venues[0].distanceKm).toBeUndefined();
      expect(res.data.venues[0].startingPrice).toBeUndefined();
      expect(res.data.venues[0].pitches[0].onlineDayPrice).toBe(0);
      expect(res.data.venues[0].pitches[0].onlineNightPrice).toBeNull();
      expect(res.data.venues[0].pitches[0].startingPrice).toBeUndefined();
    }
  });
});

describe("M05 HTTP error handling, retries, timeouts, cancellation, and stale responses", () => {
  it("normalizes 401, 403, 404, 413, 422 (with/without errors map), 429, 5xx, non-JSON, and success:false", async () => {
    const cases = [
      { status: 401, body: { message: "Unauthenticated." }, code: "unauthorized" },
      { status: 403, body: { message: "Forbidden." }, code: "forbidden" },
      { status: 404, body: { success: false, message: "Missing." }, code: "not_found" },
      { status: 413, body: { message: "Too large." }, code: "payload_too_large" },
      {
        status: 422,
        body: { message: "Validation failed.", errors: { date: ["Invalid date."] } },
        code: "validation_error",
        hasFields: true,
      },
      {
        status: 422,
        body: { success: false, message: "Business refusal." },
        code: "validation_error",
        hasFields: false,
      },
      { status: 429, body: { message: "Slow down." }, code: "rate_limited", retryAfter: "2" },
      { status: 500, body: { message: "Secret SQL stack" }, code: "upstream_error" },
      { status: 200, body: { success: false, message: "Soft failure." }, code: "invalid_request" },
    ] as const;

    for (const c of cases) {
      const res = await explorePitches(
        {},
        {
          config: { ...TEST_CONFIG, maxSafeReadRetries: 0 },
          fetchImpl: async () =>
            jsonResponse(
              c.body,
              c.status,
              "retryAfter" in c ? { "Retry-After": c.retryAfter } : {}
            ),
        }
      );
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.error.code).toBe(c.code);
        expect(res.error.status).toBe(c.status);
        if (c.status === 500) {
          expect(res.error.message).not.toContain("Secret SQL stack");
        }
        if ("hasFields" in c && c.hasFields) {
          expect(res.error.fieldErrors?.date).toEqual(["Invalid date."]);
        }
        if ("hasFields" in c && !c.hasFields) {
          expect(res.error.fieldErrors).toBeNull();
        }
        if ("retryAfter" in c) {
          expect(res.error.retryAfterMs).toBe(2000);
        }
      }
    }

    // Non-JSON HTML body rejected safely
    const htmlRes = await explorePitches(
      {},
      {
        config: TEST_CONFIG,
        fetchImpl: async () => new Response("<html>502 Bad Gateway</html>", { status: 200 }),
      }
    );
    expect(htmlRes.ok).toBe(false);
    if (!htmlRes.ok) {
      expect(htmlRes.error.code).toBe("invalid_response");
    }

    // Malformed schema rejected
    const badSchema = await explorePitches(
      {},
      {
        config: TEST_CONFIG,
        fetchImpl: async () => jsonResponse({ success: true, data: "not-an-array" }),
      }
    );
    expect(badSchema.ok).toBe(false);
    if (!badSchema.ok) {
      expect(badSchema.error.code).toBe("invalid_response");
    }

    // Retry-After HTTP-date parser
    const now = Date.UTC(2026, 11, 26, 12, 0, 0);
    const future = new Date(now + 5_000).toUTCString();
    expect(parseRetryAfterMs(future, now)).toBe(5_000);
    expect(parseRetryAfterMs("999", now, 10_000)).toBe(10_000);
  });

  it("retries pure safe reads (A42) exactly once on transient 503 or network error", async () => {
    let calls = 0;
    const res = await explorePitches(
      {},
      {
        config: TEST_CONFIG,
        sleepImpl: async () => {},
        fetchImpl: async () => {
          calls += 1;
          if (calls === 1) {
            return jsonResponse({ message: "Temporary outage" }, 503);
          }
          return jsonResponse(FIXTURE_A42_EMPTY);
        },
      }
    );
    expect(calls).toBe(2);
    expect(res.ok).toBe(true);

    // Network error exhausting single retry
    const netFetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const netRes = await explorePitches(
      {},
      { config: TEST_CONFIG, fetchImpl: netFetch, sleepImpl: async () => {} }
    );
    expect(netFetch).toHaveBeenCalledTimes(2);
    expect(netRes.ok).toBe(false);
    if (!netRes.ok) {
      expect(netRes.error.code).toBe("network_error");
    }
  });

  it("handles timeout and external cancellation cleanly", async () => {
    const hangingFetch = async (_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => {
          const e = new Error("aborted");
          e.name = "AbortError";
          reject(e);
        });
      });

    const timeoutRes = await explorePitches(
      {},
      {
        config: { ...TEST_CONFIG, maxSafeReadRetries: 0, timeoutMs: 30 },
        timeoutMs: 30,
        fetchImpl: hangingFetch,
      }
    );
    expect(timeoutRes.ok).toBe(false);
    if (!timeoutRes.ok) {
      expect(timeoutRes.error.code).toBe("timeout");
    }

    const controller = new AbortController();
    const cancelPromise = explorePitches(
      {},
      {
        config: TEST_CONFIG,
        signal: controller.signal,
        fetchImpl: hangingFetch,
      }
    );
    controller.abort();
    const cancelRes = await cancelPromise;
    expect(cancelRes.ok).toBe(false);
    if (!cancelRes.ok) {
      expect(cancelRes.error.code).toBe("cancelled");
    }
  });

  it("discards delayed stale responses using StaleResponseGuard", async () => {
    const guard = createStaleResponseGuard();
    const slowToken = guard.nextToken();
    const fastToken = guard.nextToken(); // supersedes slowToken!

    const slowRes = await explorePitches(
      {},
      {
        config: TEST_CONFIG,
        staleGuard: guard,
        requestToken: slowToken,
        fetchImpl: async () => jsonResponse(FIXTURE_A42_EMPTY),
      }
    );
    expect(slowRes.ok).toBe(false);
    if (!slowRes.ok) {
      expect(slowRes.error.code).toBe("stale_response");
    }

    const fastRes = await explorePitches(
      {},
      {
        config: TEST_CONFIG,
        staleGuard: guard,
        requestToken: fastToken,
        fetchImpl: async () => jsonResponse(FIXTURE_A42_EMPTY),
      }
    );
    expect(fastRes.ok).toBe(true);
  });
});

describe("M05 redaction & server-only isolation boundary", () => {
  it("redacts secrets, bearer tokens, contact fields, and coordinates in logs and URLs", () => {
    const scrubbed = redactSensitiveData({
      authorization: "Bearer super-secret-token-123",
      phone: "01099998888",
      email: "private@example.test",
      latitude: 30.0444,
      longitude: 31.2357,
      nested: {
        password: "secret",
        note: "Header Bearer abc.def.ghi and https://u:p@api.example.test",
      },
    }) as Record<string, unknown>;

    expect(scrubbed.authorization).toBe(REDACTED_MARKER);
    expect(scrubbed.phone).toBe(REDACTED_MARKER);
    expect(scrubbed.email).toBe(REDACTED_MARKER);
    expect(scrubbed.latitude).toBe(REDACTED_MARKER);
    expect(scrubbed.longitude).toBe(REDACTED_MARKER);
    expect(JSON.stringify(scrubbed)).not.toContain("super-secret-token-123");
    expect(JSON.stringify(scrubbed)).not.toContain("01099998888");
    expect(JSON.stringify(scrubbed)).not.toContain("abc.def.ghi");
    expect(JSON.stringify(scrubbed)).not.toContain("u:p@");

    const cleanUrl = sanitizeUrlForLog(
      "https://api.example.test/api/v1/player/explore?city=Cairo&latitude=30.04&longitude=31.24&token=xyz"
    );
    expect(cleanUrl).toContain("/api/v1/player/explore");
    expect(cleanUrl).toContain("city=[REDACTED]");
    expect(cleanUrl).not.toContain("Cairo");
    expect(cleanUrl).not.toContain("30.04");
    expect(cleanUrl).not.toContain("31.24");
    expect(cleanUrl).not.toContain("xyz");
  });

  it("throws when server-only guard runs in a simulated browser runtime", () => {
    const originalWindow = (globalThis as Record<string, unknown>).window;
    try {
      (globalThis as Record<string, unknown>).window = {};
      expect(() => assertServerOnly("src/server/transport.ts")).toThrow(
        /server-only/i
      );
    } finally {
      if (originalWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = originalWindow;
      }
    }
  });

  it("ensures zero client components import from src/server/* or discovery server adapters", () => {
    const srcRoot = path.resolve(process.cwd(), "src");
    const violations: string[] = [];

    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const full = path.join(dir, entry);
        const st = statSync(full);
        if (st.isDirectory()) {
          walk(full);
        } else if (/\.(ts|tsx)$/.test(entry)) {
          const text = readFileSync(full, "utf8");
          const isClient = /^["']use client["']/m.test(text);
          if (
            isClient &&
            /from\s+["'](@\/server|@\/features\/discovery\/adapters)/.test(text)
          ) {
            violations.push(path.relative(srcRoot, full));
          }
        }
      }
    };
    walk(srcRoot);
    expect(violations).toEqual([]);
  });
});

describe("M05 corrective pass regression suite (issues 1–5)", () => {
  it("1. rejects mismatched pitch IDs, mismatched dates, inconsistent counts, duplicate slot IDs, conflicting slot dates, and invalid times", async () => {
    // A43: requested 999, response returned 21
    const mismatchA43 = await getPlayerPitchDetail(
      999,
      {},
      { config: TEST_CONFIG, fetchImpl: async () => jsonResponse(FIXTURE_A43_VALID) }
    );
    expect(mismatchA43.ok).toBe(false);
    if (!mismatchA43.ok) {
      expect(mismatchA43.error.code).toBe("invalid_response");
    }

    // A44: requested pitch 999, response returned 21
    const mismatchA44Pitch = await getPlayerPitchAvailableSlots(
      999,
      { date: "2026-12-24" },
      {
        config: TEST_CONFIG,
        todayIsoDate: "2026-12-24",
        fetchImpl: async () => jsonResponse(FIXTURE_A44_OVERNIGHT),
      }
    );
    expect(mismatchA44Pitch.ok).toBe(false);
    if (!mismatchA44Pitch.ok) {
      expect(mismatchA44Pitch.error.code).toBe("invalid_response");
    }

    // A44: requested 2026-12-25, response returned 2026-12-24
    const mismatchA44Date = await getPlayerPitchAvailableSlots(
      21,
      { date: "2026-12-25" },
      {
        config: TEST_CONFIG,
        todayIsoDate: "2026-12-24",
        fetchImpl: async () => jsonResponse(FIXTURE_A44_OVERNIGHT),
      }
    );
    expect(mismatchA44Date.ok).toBe(false);
    if (!mismatchA44Date.ok) {
      expect(mismatchA44Date.error.code).toBe("invalid_response");
    }

    // A44: inconsistent available_count (claims 5, actually 3)
    const badCountPayload = {
      ...FIXTURE_A44_OVERNIGHT,
      data: { ...FIXTURE_A44_OVERNIGHT.data, available_count: 5 },
    };
    const badCount = await getPlayerPitchAvailableSlots(
      21,
      { date: "2026-12-24" },
      {
        config: TEST_CONFIG,
        todayIsoDate: "2026-12-24",
        fetchImpl: async () => jsonResponse(badCountPayload),
      }
    );
    expect(badCount.ok).toBe(false);
    if (!badCount.ok) {
      expect(badCount.error.code).toBe("invalid_response");
    }

    // A44: duplicate slot IDs
    const dupSlotPayload = {
      ...FIXTURE_A44_OVERNIGHT,
      data: {
        ...FIXTURE_A44_OVERNIGHT.data,
        available_count: 2,
        slots: [
          FIXTURE_A44_OVERNIGHT.data.slots[0],
          { ...FIXTURE_A44_OVERNIGHT.data.slots[0], start_time: "22:00", end_time: "23:00" },
        ],
      },
    };
    const dupRes = await getPlayerPitchAvailableSlots(
      21,
      { date: "2026-12-24" },
      {
        config: TEST_CONFIG,
        todayIsoDate: "2026-12-24",
        fetchImpl: async () => jsonResponse(dupSlotPayload),
      }
    );
    expect(dupRes.ok).toBe(false);
    if (!dupRes.ok) {
      expect(dupRes.error.code).toBe("invalid_response");
    }

    // A44: conflicting slot operating date (slot says 2026-12-25, payload says 2026-12-24)
    const badSlotDatePayload = {
      ...FIXTURE_A44_OVERNIGHT,
      data: {
        ...FIXTURE_A44_OVERNIGHT.data,
        available_count: 1,
        slots: [{ ...FIXTURE_A44_OVERNIGHT.data.slots[0], date: "2026-12-25" }],
      },
    };
    const badSlotDate = await getPlayerPitchAvailableSlots(
      21,
      { date: "2026-12-24" },
      {
        config: TEST_CONFIG,
        todayIsoDate: "2026-12-24",
        fetchImpl: async () => jsonResponse(badSlotDatePayload),
      }
    );
    expect(badSlotDate.ok).toBe(false);
    if (!badSlotDate.ok) {
      expect(badSlotDate.error.code).toBe("invalid_response");
    }

    // A44: invalid clock time such as 25:88
    const badTimePayload = {
      ...FIXTURE_A44_OVERNIGHT,
      data: {
        ...FIXTURE_A44_OVERNIGHT.data,
        available_count: 1,
        slots: [{ ...FIXTURE_A44_OVERNIGHT.data.slots[0], start_time: "25:88" }],
      },
    };
    const badTime = await getPlayerPitchAvailableSlots(
      21,
      { date: "2026-12-24" },
      {
        config: TEST_CONFIG,
        todayIsoDate: "2026-12-24",
        fetchImpl: async () => jsonResponse(badTimePayload),
      }
    );
    expect(badTime.ok).toBe(false);
    if (!badTime.ok) {
      expect(badTime.error.code).toBe("invalid_response");
    }
  });

  it("2. enforces UTC server date boundaries even when todayIsoDate is omitted (A42 no +60 cap, A44 0..+59 inclusive)", async () => {
    const fetchSpy = vi.fn(async () => jsonResponse(FIXTURE_A42_EMPTY));
    const fixedNow = () => new Date("2026-12-26T23:30:00Z"); // UTC date: 2026-12-26

    // A44 rejects 2000-01-01 and 2099-01-01 with todayIsoDate omitted
    const pastA44 = await getPlayerPitchAvailableSlots(
      21,
      { date: "2000-01-01" },
      { config: TEST_CONFIG, fetchImpl: fetchSpy, now: fixedNow }
    );
    const farA44 = await getPlayerPitchAvailableSlots(
      21,
      { date: "2099-01-01" },
      { config: TEST_CONFIG, fetchImpl: fetchSpy, now: fixedNow }
    );
    expect(pastA44.ok).toBe(false);
    expect(farA44.ok).toBe(false);

    // A42 rejects past date 2000-01-01 even when todayIsoDate is omitted, but ALLOWS > +60 days
    const pastA42 = await explorePitches(
      { date: "2000-01-01" },
      { config: TEST_CONFIG, fetchImpl: fetchSpy, now: fixedNow }
    );
    expect(pastA42.ok).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();

    const beyond60A42 = await explorePitches(
      { date: "2027-06-01" },
      { config: TEST_CONFIG, fetchImpl: fetchSpy, now: fixedNow }
    );
    expect(beyond60A42.ok).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("3. enforces timeout and external cancellation through response body consumption", async () => {
    // Delayed response body exceeding 20ms timeout must return timeout (NOT success!)
    const delayedBodyFetch = async () =>
      ({
        ok: true,
        status: 200,
        headers: new Headers({ "Content-Type": "application/json" }),
        text: () =>
          new Promise<string>((resolve) => {
            setTimeout(() => resolve(JSON.stringify(FIXTURE_A42_EMPTY)), 80);
          }),
      }) as unknown as Response;

    const timeoutRes = await explorePitches(
      {},
      {
        config: { ...TEST_CONFIG, maxSafeReadRetries: 0, timeoutMs: 20 },
        timeoutMs: 20,
        fetchImpl: delayedBodyFetch,
      }
    );
    expect(timeoutRes.ok).toBe(false);
    if (!timeoutRes.ok) {
      expect(timeoutRes.error.code).toBe("timeout");
    }

    // External cancellation during body consumption must return cancelled (NOT success!)
    const controller = new AbortController();
    let triggerCancel!: () => void;
    const cancelReady = new Promise<void>((resolve) => {
      triggerCancel = resolve;
    });
    const cancellableBodyFetch = async () =>
      ({
        ok: true,
        status: 200,
        headers: new Headers({ "Content-Type": "application/json" }),
        text: () =>
          new Promise<string>((resolve) => {
            triggerCancel();
            setTimeout(() => resolve(JSON.stringify(FIXTURE_A42_EMPTY)), 80);
          }),
      }) as unknown as Response;

    const cancelPromise = explorePitches(
      {},
      {
        config: TEST_CONFIG,
        signal: controller.signal,
        fetchImpl: cancellableBodyFetch,
      }
    );
    await cancelReady;
    controller.abort();
    const cancelRes = await cancelPromise;
    expect(cancelRes.ok).toBe(false);
    if (!cancelRes.ok) {
      expect(cancelRes.error.code).toBe("cancelled");
    }
  });

  it("4. respects Retry-After: 60 without retrying early and aborts retry if invalidated during backoff", async () => {
    const sleepSpy = vi.fn(async () => {});
    const fetch429 = vi.fn(async () =>
      jsonResponse({ message: "Rate limit" }, 429, { "Retry-After": "60" })
    );

    const rateRes = await explorePitches(
      {},
      {
        config: TEST_CONFIG,
        fetchImpl: fetch429,
        sleepImpl: sleepSpy,
      }
    );
    expect(rateRes.ok).toBe(false);
    expect(fetch429).toHaveBeenCalledTimes(1); // MUST NOT retry after only 2s!
    expect(sleepSpy).not.toHaveBeenCalled();
    if (!rateRes.ok) {
      expect(rateRes.error.code).toBe("rate_limited");
      expect(rateRes.error.retryAfterMs).toBe(60_000);
    }

    // Invalidating staleGuard during retry backoff MUST prevent second HTTP request!
    const guard = createStaleResponseGuard();
    const token = guard.nextToken();
    const fetch503 = vi.fn(async () => jsonResponse({ message: "Down" }, 503));
    const invalidateDuringSleep = vi.fn(async () => {
      guard.invalidate();
    });

    const staleRetryRes = await explorePitches(
      {},
      {
        config: TEST_CONFIG,
        staleGuard: guard,
        requestToken: token,
        fetchImpl: fetch503,
        sleepImpl: invalidateDuringSleep,
      }
    );
    expect(staleRetryRes.ok).toBe(false);
    if (!staleRetryRes.ok) {
      expect(staleRetryRes.error.code).toBe("stale_response");
    }
    expect(fetch503).toHaveBeenCalledTimes(1);
  });

  it("5. never logs encoded or unencoded free-text search values (logs route template and safe metadata only)", async () => {
    const logs: SafeLogEntry[] = [];
    const res = await explorePitches(
      { search: "demo@example.test", city: "Cairo" },
      {
        config: TEST_CONFIG,
        fetchImpl: async () => jsonResponse(FIXTURE_A42_EMPTY),
        logger: (entry) => logs.push(entry),
      }
    );
    expect(res.ok).toBe(true);
    const serialized = JSON.stringify(logs);
    expect(serialized).not.toContain("demo@example.test");
    expect(serialized).not.toContain("demo%40example.test");
    expect(serialized).not.toContain("Cairo");
    expect(serialized).toContain("/api/v1/player/explore");
  });
});
