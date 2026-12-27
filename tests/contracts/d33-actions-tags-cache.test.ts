// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const updateTagMock = vi.fn();
const revalidateTagMock = vi.fn();
const revalidatePathMock = vi.fn();

vi.mock("next/cache", () => ({
  updateTag: (...args: unknown[]) => updateTagMock(...args),
  revalidateTag: (...args: unknown[]) => revalidateTagMock(...args),
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
  unstable_cache: (fn: (...args: unknown[]) => unknown) => fn,
}));

import { submitVenueApplicationAction } from "@/actions/applications/submit-venue-application";
import {
  classifyPublicBrowseCacheScope,
  projectPublicBrowseResult,
} from "@/data/discovery/get-explore-venues";
import {
  CATALOG_DEFAULT_TAG,
  CATALOG_PUBLIC_TAG,
  buildPublicBrowseTags,
  catalogSportCityTag,
  pitchTag,
  venueTag,
} from "@/data/tags";
import {
  revalidateCatalogDefault,
  revalidateCatalogSportCity,
  revalidatePublicCatalogAll,
  revalidateSpecificPublicPath,
  revalidateVenueChange,
} from "@/revalidate/discovery";
import type { ExplorePitchesResult } from "@/features/discovery/adapters/types";

const ORIG_REVIEW = process.env.SUFFARA_ENABLE_FOUNDATION_REVIEW;
const ORIG_API_ORIGIN = process.env.SUFFARA_API_ORIGIN;

beforeEach(() => {
  updateTagMock.mockReset();
  revalidateTagMock.mockReset();
  revalidatePathMock.mockReset();
  delete process.env.SUFFARA_API_ORIGIN;
});

afterEach(() => {
  if (ORIG_REVIEW === undefined) delete process.env.SUFFARA_ENABLE_FOUNDATION_REVIEW;
  else process.env.SUFFARA_ENABLE_FOUNDATION_REVIEW = ORIG_REVIEW;
  if (ORIG_API_ORIGIN === undefined) delete process.env.SUFFARA_API_ORIGIN;
  else process.env.SUFFARA_API_ORIGIN = ORIG_API_ORIGIN;
});

describe("D33 tags, cache eligibility, projection, revalidation, and A03 Server Action", () => {
  it("builds deterministic ASCII cache tags and rejects invalid slugs or IDs", () => {
    expect(CATALOG_PUBLIC_TAG).toBe("catalog:public:v1");
    expect(CATALOG_DEFAULT_TAG).toBe("catalog:default:v1");
    expect(catalogSportCityTag("football", "cairo")).toBe("catalog:football:cairo:v1");
    expect(catalogSportCityTag("PADEL", "Giza")).toBe("catalog:padel:giza:v1");
    expect(catalogSportCityTag("tennis", "cairo")).toBeNull();
    expect(venueTag(42)).toBe("venue:42");
    expect(pitchTag(901)).toBe("pitch:901");
    expect(() => venueTag(0)).toThrow();
    expect(() => pitchTag(-5)).toThrow();

    expect(
      buildPublicBrowseTags({
        sportSlug: "football",
        citySlug: "cairo",
        venueIds: [42],
        pitchIds: [901],
      })
    ).toEqual([
      "catalog:football:cairo:v1",
      "catalog:public:v1",
      "pitch:901",
      "venue:42",
    ]);
  });

  it("allows shared cache ONLY for default page 1 and curated sport/city page 1, bypassing everything else", () => {
    expect(classifyPublicBrowseCacheScope({})).toMatchObject({
      eligible: true,
      scopeKey: "default",
    });
    expect(
      classifyPublicBrowseCacheScope({
        sportType: "football",
        city: "Cairo",
        page: 1,
        perPage: 15,
      })
    ).toMatchObject({
      eligible: true,
      scopeKey: "football:cairo",
      sportSlug: "football",
      citySlug: "cairo",
    });

    const bypassCases = [
      { search: "nasr" },
      { city: "Cairo" },
      { sportType: "football" },
      { sportType: "tennis", city: "Cairo" },
      { sportType: "football", city: "Cairo", page: 2 },
      { sportType: "football", city: "Cairo", perPage: 10 },
      { sort: "name" },
      { maxPrice: 400 },
      { date: "2027-01-01" },
      { latitude: 30.04, longitude: 31.23 },
      { maxDistance: 10 },
      { isIndoor: true },
      { courtSize: "5x5" },
      { surfaceType: "artificial" },
    ];
    for (const c of bypassCases) {
      expect(classifyPublicBrowseCacheScope(c), JSON.stringify(c)).toEqual({
        eligible: false,
      });
    }
  });

  it("strips phone numbers, coordinates, and distances while preserving zero vs null prices in public projections", () => {
    const raw: ExplorePitchesResult = {
      venues: [
        {
          id: 42,
          name: "Test Arena",
          slug: "test-arena",
          city: "Cairo",
          address: "10 Nile St",
          phone: "01009998888",
          logoUrl: null,
          distanceKm: 3.4,
          sportsAvailable: ["football"],
          startingPrice: 0,
          pitchesCount: 1,
          pitches: [
            {
              id: 901,
              name: "Court 1",
              sportType: "football",
              courtSize: "5x5",
              surfaceType: "artificial",
              isIndoor: false,
              onlineDayPrice: 0,
              onlineNightPrice: null,
              startingPrice: 0,
              primaryImageUrl: null,
            },
          ],
        },
      ],
      pagination: { currentPage: 1, perPage: 15, total: 1, lastPage: 1 },
      appliedFilters: {
        hasCoordinates: true,
        sportType: "football",
        city: "Cairo",
        date: "2027-01-01",
        time: null,
        timeFrom: null,
        timeTo: null,
        sort: "distance",
      },
    };

    const projected = projectPublicBrowseResult(raw);
    expect(projected.venues[0].phone).toBeNull();
    expect(projected.venues[0].distanceKm).toBeNull();
    expect(projected.appliedFilters.hasCoordinates).toBe(false);
    expect(projected.appliedFilters.date).toBeNull();
    // Preserve exact zero vs null!
    expect(projected.venues[0].startingPrice).toBe(0);
    expect(projected.venues[0].pitches[0].onlineDayPrice).toBe(0);
    expect(projected.venues[0].pitches[0].onlineNightPrice).toBeNull();
  });

  it("uses updateTag for action mode and revalidateTag(..., 'max') for background mode symmetrically", () => {
    revalidateVenueChange({
      venueId: 42,
      pitchIds: [901],
      oldScopes: [{ sportSlug: "football", citySlug: "cairo" }],
      newScopes: [{ sportSlug: "padel", citySlug: "giza" }],
      mode: "action",
    });
    expect(updateTagMock.mock.calls.map((c) => c[0])).toEqual([
      "catalog:default:v1",
      "catalog:football:cairo:v1",
      "catalog:padel:giza:v1",
      "pitch:901",
      "venue:42",
    ]);
    expect(revalidateTagMock).not.toHaveBeenCalled();

    revalidateCatalogSportCity("football", "cairo", "background");
    expect(revalidateTagMock).toHaveBeenCalledWith("catalog:football:cairo:v1", "max");

    revalidateCatalogDefault("background");
    expect(revalidateTagMock).toHaveBeenCalledWith("catalog:default:v1", "max");

    revalidatePublicCatalogAll("background");
    expect(revalidateTagMock).toHaveBeenCalledWith("catalog:public:v1", "max");

    expect(() => revalidateSpecificPublicPath("/")).toThrow();
    revalidateSpecificPublicPath("/sports/football/cairo");
    expect(revalidatePathMock).toHaveBeenCalledWith("/sports/football/cairo");
  });

  it("A03 Server Action validates inputs, enforces 4.5MB budget, blocks fixture flag when review mode is off, and NEVER invalidates public catalog", async () => {
    vi.stubEnv("NODE_ENV", "production");
    process.env.SUFFARA_ENABLE_FOUNDATION_REVIEW = "false";

    try {
      const fd = new FormData();
      fd.set("owner_name", "Test Owner");
      fd.set("owner_phone", "01001234567");
      fd.set("owner_email", "owner@example.test");
      fd.set("owner_password", "SecretPass123!");
      fd.set("name", "Arena X");
      fd.set("city", "Cairo");
      fd.set("address", "10 Nile St");
      fd.set("phone", "01209876543");
      fd.set("review_sim_mode", "pending");

      // With production NODE_ENV, review mode OFF, and no SUFFARA_API_ORIGIN, client flag MUST NOT enable fixtures!
      const blocked = await submitVenueApplicationAction(fd);
      expect(blocked.ok).toBe(false);
      expect(blocked.source).toBe("unconfigured");
      expect(blocked.error?.status).toBe(503);

      // Oversized logo (>4.5MB) rejected with 413
      const bigFd = new FormData();
      for (const [k, v] of fd.entries()) bigFd.set(k, v);
      bigFd.set(
        "logo",
        new File([new Uint8Array(4_600_000)], "huge.png", { type: "image/png" })
      );
      const tooBig = await submitVenueApplicationAction(bigFd);
      expect(tooBig.ok).toBe(false);
      expect(tooBig.error?.status).toBe(413);

      // Pending result in review mode returns pending & triggers ZERO cache invalidations
      process.env.SUFFARA_ENABLE_FOUNDATION_REVIEW = "true";
      const okRes = await submitVenueApplicationAction(fd);
      expect(okRes.ok).toBe(true);
      expect(okRes.data?.tenant.status).toBe("pending");
      expect(updateTagMock).not.toHaveBeenCalled();
      expect(revalidateTagMock).not.toHaveBeenCalled();
      expect(revalidatePathMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("D33-FOLLOWUP #2: rejects valid logo + large ASCII or multibyte UTF-8 text exceeding 4,500,000 aggregate bytes and enforces 4,000,000-byte logo boundary", async () => {
    vi.stubEnv("NODE_ENV", "production");
    process.env.SUFFARA_ENABLE_FOUNDATION_REVIEW = "true";
    try {
      const makeBase = () => {
        const fd = new FormData();
        fd.set("owner_name", "Test Owner");
        fd.set("owner_phone", "01001234567");
        fd.set("owner_email", "owner@example.test");
        fd.set("owner_password", "SecretPass123!");
        fd.set("name", "Arena X");
        fd.set("city", "Cairo");
        fd.set("address", "10 Nile St");
        fd.set("phone", "01209876543");
        fd.set("review_sim_mode", "pending");
        return fd;
      };

      // Valid 3,804,800-byte PNG + 710,000 ASCII chars -> ~4,516,000 bytes total -> MUST return 413
      const overTotalAscii = makeBase();
      overTotalAscii.set(
        "logo",
        new File([new Uint8Array(3_804_800)], "valid.png", { type: "image/png" })
      );
      overTotalAscii.set("description", "a".repeat(710_000));
      const asciiRes = await submitVenueApplicationAction(overTotalAscii);
      expect(asciiRes.ok).toBe(false);
      expect(asciiRes.error?.status).toBe(413);
      expect(asciiRes.error?.code).toBe("payload_too_large");

      // Valid 3,804,800-byte PNG + 400,000 Arabic chars (800,000 UTF-8 bytes) -> ~4,606,000 bytes -> MUST return 413
      const overTotalUtf8 = makeBase();
      overTotalUtf8.set(
        "logo",
        new File([new Uint8Array(3_804_800)], "valid.png", { type: "image/png" })
      );
      overTotalUtf8.set("description", "م".repeat(400_000));
      const utf8Res = await submitVenueApplicationAction(overTotalUtf8);
      expect(utf8Res.ok).toBe(false);
      expect(utf8Res.error?.status).toBe(413);
      expect(utf8Res.error?.code).toBe("payload_too_large");

      // Exact 4,000,000-byte PNG + normal text -> MUST succeed
      const exactLogo = makeBase();
      exactLogo.set(
        "logo",
        new File([new Uint8Array(4_000_000)], "exact.png", { type: "image/png" })
      );
      const exactRes = await submitVenueApplicationAction(exactLogo);
      expect(exactRes.ok).toBe(true);

      // 4,000,001-byte PNG -> MUST be rejected (no upstream write)
      const oneOverLogo = makeBase();
      oneOverLogo.set(
        "logo",
        new File([new Uint8Array(4_000_001)], "one-over.png", { type: "image/png" })
      );
      const oneOverRes = await submitVenueApplicationAction(oneOverLogo);
      expect(oneOverRes.ok).toBe(false);
      expect([413, 422]).toContain(oneOverRes.error?.status);

      // Zero catalog invalidations in any case
      expect(updateTagMock).not.toHaveBeenCalled();
      expect(revalidateTagMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("D33-FOLLOWUP #2: retained HTTP handler rejects chunked over-budget payload without Content-Length", async () => {
    vi.stubEnv("NODE_ENV", "production");
    process.env.SUFFARA_ENABLE_FOUNDATION_REVIEW = "true";
    try {
      const { POST } = await import("@/app/api/applications/tenant-register/route");
      const fd = new FormData();
      fd.set("owner_name", "Test Owner");
      fd.set("owner_phone", "01001234567");
      fd.set("owner_email", "owner@example.test");
      fd.set("owner_password", "SecretPass123!");
      fd.set("name", "Arena X");
      fd.set("city", "Cairo");
      fd.set("address", "10 Nile St");
      fd.set("phone", "01209876543");
      fd.set("logo", new File([new Uint8Array(3_804_800)], "valid.png", { type: "image/png" }));
      fd.set("description", "a".repeat(710_000));

      const rawResp = new Response(fd);
      const contentType = rawResp.headers.get("content-type") ?? "";
      const bodyBytes = new Uint8Array(await rawResp.arrayBuffer());
      expect(bodyBytes.byteLength).toBeGreaterThan(4_500_000);

      // Stream body WITHOUT content-length header (simulating chunked transfer / spoofed header)
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bodyBytes);
          controller.close();
        },
      });
      const req = new Request("http://127.0.0.1:3007/api/applications/tenant-register", {
        method: "POST",
        headers: {
          "content-type": contentType,
          host: "127.0.0.1:3007",
          origin: "http://127.0.0.1:3007",
        },
        body: stream,
        duplex: "half",
      } as RequestInit & { duplex: "half" });

      const { NextRequest } = await import("next/server");
      const nextReq = new NextRequest(req);
      const res = await POST(nextReq);
      expect(res.status).toBe(413);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
