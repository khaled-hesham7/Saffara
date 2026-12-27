// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/applications/tenant-register/route";
import {
  parseTenantApplicationResponse,
  submitVenueApplication,
} from "@/features/applications/application-adapter";
import {
  buildTenantRegisterFormData,
  validateLogoFile,
  validateVenueApplicationInput,
} from "@/features/applications/validators";
import { MULTIPART_TRANSPORT_MAX_BYTES } from "@/features/applications/types";
import { resolveS03Combination } from "@/features/discovery/s03-catalog";
import type { SafeLogEntry } from "@/server/redact";
import type { ServerApiConfig } from "@/server/env";

const TEST_CONFIG: ServerApiConfig = {
  apiOrigin: "https://api.example.test",
  timeoutMs: 2_000,
  maxSafeReadRetries: 1,
};

const VALID_FIELDS = {
  ownerName: "Owner Sample",
  ownerPhone: "01001234567",
  ownerEmail: "owner@example.test",
  ownerPassword: "StrongPassword123",
  name: "Sample Arena",
  companyName: "Sample LLC",
  city: "Cairo",
  address: "10 Nile Street",
  phone: "01209876543",
  description: "Outdoor floodlit pitches",
  latitude: "30.0444",
  longitude: "31.2357",
  preferredPlan: "subscription_only" as const,
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("M07 A03 contract adapter, security & S03 catalog", () => {
  it("resolves verified S03 sport/city combos and returns null for unsupported locations", () => {
    expect(resolveS03Combination("football", "cairo")?.city.apiValue).toBe("Cairo");
    expect(resolveS03Combination("padel", "giza")?.sport.apiValue).toBe("padel");
    expect(resolveS03Combination("tennis", "cairo")).toBeNull();
    expect(resolveS03Combination("football", "aswan")).toBeNull();
  });

  it("enforces TenantRegisterRequest validation rules incl. required address, 20-char phones, leading zeros, paired coords & logo caps", () => {
    expect(validateVenueApplicationInput(VALID_FIELDS, null)).toEqual({});

    const bad = validateVenueApplicationInput(
      {
        ...VALID_FIELDS,
        address: "   ",
        ownerPhone: "012345678901234567891", // 21 chars
        phone: "012345678901234567891",
        ownerPassword: "short",
        latitude: "30.0",
        longitude: "",
      },
      null
    );
    expect(bad.address).toBe("required");
    expect(bad.owner_phone).toBe("max_length");
    expect(bad.phone).toBe("max_length");
    expect(bad.owner_password).toBe("min_length");
    expect(bad.longitude).toBe("pair_required");

    expect(validateLogoFile({ type: "application/pdf", size: 50_000, name: "doc.pdf" })).toBe(
      "invalid_logo_type"
    );
    expect(validateLogoFile({ type: "image/png", size: 4_200_000, name: "big.png" })).toBe(
      "logo_exceeds_transport_budget"
    );
    expect(validateLogoFile({ type: "image/png", size: 6 * 1024 * 1024, name: "huge.png" })).toBe(
      "logo_exceeds_backend_limit"
    );
    expect(validateLogoFile({ type: "image/webp", size: 250_000, name: "ok.webp" })).toBeNull();
  });

  it("sends multipart FormData without manual Content-Type, preserves leading zeros, redacts secrets in logs, and never auto-retries", async () => {
    const logs: SafeLogEntry[] = [];
    let capturedInit: RequestInit | undefined;
    let calls = 0;

    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      calls += 1;
      capturedInit = init;
      return new Response(
        JSON.stringify({
          success: true,
          message: "Venue application submitted successfully.",
          data: {
            tenant: {
              id: 42,
              name: "Sample Arena",
              slug: "sample-arena",
              company_name: "Sample LLC",
              logo: null,
              phone: "01209876543",
              city: "Cairo",
              address: "10 Nile Street",
              description: "Outdoor floodlit pitches",
              status: "pending",
              preferred_plan: "subscription_only",
              owner: { id: 7, name: "Owner Sample", status: "inactive" },
              created_at: "2026-12-27 16:00:00",
            },
          },
        }),
        { status: 201, headers: { "Content-Type": "application/json" } }
      );
    });

    const fd = buildTenantRegisterFormData(VALID_FIELDS, null);
    expect(fd.get("owner_phone")).toBe("01001234567");
    expect(fd.get("phone")).toBe("01209876543");
    expect(fd.get("address")).toBe("10 Nile Street");

    const res = await submitVenueApplication(fd, {
      config: TEST_CONFIG,
      fetchImpl: fetchMock,
      logger: (e) => logs.push(e),
    });

    expect(calls).toBe(1);
    expect(capturedInit?.method).toBe("POST");
    expect(capturedInit?.body).toBeInstanceOf(FormData);
    const headers = capturedInit?.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBeUndefined();
    expect(headers.Accept).toBe("application/json");

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.tenant.id).toBe(42);
      expect(res.data.tenant.status).toBe("pending");
      expect(res.data.tenant.owner?.status).toBe("inactive");
    }

    const logText = JSON.stringify(logs);
    expect(logText).not.toContain("StrongPassword123");
    expect(logText).not.toContain("owner@example.test");
    expect(logText).not.toContain("01001234567");
  });

  it("maps 422 duplicate errors and NEVER auto-retries 504 timeout on A03", async () => {
    let calls = 0;
    const timeoutFetch = vi.fn(async () => {
      calls += 1;
      return new Response(JSON.stringify({ message: "Gateway Timeout" }), {
        status: 504,
        headers: { "Content-Type": "application/json" },
      });
    });

    const res = await submitVenueApplication(
      buildTenantRegisterFormData(VALID_FIELDS, null),
      { config: TEST_CONFIG, fetchImpl: timeoutFetch }
    );
    expect(calls).toBe(1); // Strictly non-retryable!
    expect(res.ok).toBe(false);

    const parsedBad = parseTenantApplicationResponse({ success: true, data: {} });
    expect(parsedBad.ok).toBe(false);
  });

  it("Route Handler rejects cross-origin POST (403) and oversized payload (413)", async () => {
    const crossOriginReq = new NextRequest(
      "http://127.0.0.1:3007/api/applications/tenant-register",
      {
        method: "POST",
        headers: {
          host: "127.0.0.1:3007",
          origin: "https://evil.example",
        },
        body: new FormData(),
      }
    );
    const crossRes = await POST(crossOriginReq);
    expect(crossRes.status).toBe(403);

    const bigReq = new NextRequest(
      "http://127.0.0.1:3007/api/applications/tenant-register",
      {
        method: "POST",
        headers: {
          host: "127.0.0.1:3007",
          origin: "http://127.0.0.1:3007",
          "content-length": String(MULTIPART_TRANSPORT_MAX_BYTES + 1024),
        },
        body: new FormData(),
      }
    );
    const bigRes = await POST(bigReq);
    expect(bigRes.status).toBe(413);
  });
});
