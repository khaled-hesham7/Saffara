import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import createNextConfig from "../next.config.ts";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants.js";
import {
  DEFAULT_LOCALE,
  getAlternateLocale,
  getDirection,
  normalizeLocale,
} from "../src/i18n/config.ts";
import {
  isExcludedPath,
  localizePath,
  sanitizePathname,
  switchLocaleHref,
} from "../src/i18n/routing.ts";
import { arDictionary } from "../src/i18n/messages/ar.ts";
import { enDictionary } from "../src/i18n/messages/en.ts";
import { formatMessage } from "../src/i18n/dictionaries.ts";
import {
  formatCurrency,
  formatDate,
  formatNumber,
  formatPhoneDisplay,
  formatTime,
  normalizeDigits,
  resolveActualCalendarDate,
} from "../src/lib/format.ts";
import { isReviewSurfaceEnabled } from "../src/lib/review-gate.ts";
import {
  formatMinorUnitsExact,
  parseExactDecimalInput,
} from "../src/lib/money.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TOKENS_CSS_PATH = path.resolve(__dirname, "../src/styles/tokens.css");

function collectLeafKeys(obj, prefix = "") {
  const keys = [];
  for (const [key, value] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      keys.push(...collectLeafKeys(value, full));
    } else {
      keys.push(full);
      assert.equal(typeof value, "string", `Expected string at ${full}`);
      assert.ok(value.trim().length > 0, `Empty translation at ${full}`);
    }
  }
  return keys.sort();
}

function parseCssBlock(cssText, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = cssText.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, "m"));
  assert.ok(match, `Missing CSS block for selector: ${selector}`);
  const vars = new Map();
  const declRe = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let decl;
  while ((decl = declRe.exec(match[1])) !== null) {
    vars.set(decl[1].trim(), decl[2].trim());
  }
  return vars;
}

function resolveCssVar(name, vars, seen = new Set()) {
  assert.ok(!seen.has(name), `Circular CSS variable reference detected at ${name}`);
  const raw = vars.get(name);
  assert.ok(raw !== undefined, `Missing CSS variable definition: ${name}`);
  const varRefMatch = raw.match(/^var\((--[a-z0-9-]+)\)$/i);
  if (varRefMatch) {
    const nextSeen = new Set(seen);
    nextSeen.add(name);
    return resolveCssVar(varRefMatch[1], vars, nextSeen);
  }
  return raw;
}

function relativeLuminance(hex) {
  assert.match(hex, /^#[0-9a-f]{6}$/i, `Expected opaque 6-digit hex, got: ${hex}`);
  const clean = hex.slice(1);
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c) =>
    c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(fg, bg) {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test("locale config enforces Arabic RTL default and strict locale normalization", () => {
  assert.equal(DEFAULT_LOCALE, "ar");
  assert.equal(getDirection("ar"), "rtl");
  assert.equal(getDirection("en"), "ltr");
  assert.equal(normalizeLocale("ar"), "ar");
  assert.equal(normalizeLocale(" EN "), "en");
  assert.equal(normalizeLocale("fr"), null);
  assert.equal(normalizeLocale("ar-EG"), null);
  assert.equal(normalizeLocale("en-US"), null);
  assert.equal(normalizeLocale(""), null);
  assert.equal(getAlternateLocale("ar"), "en");
  assert.equal(getAlternateLocale("en"), "ar");
});

test("actual next.config.ts defines canonical /ar redirects, afterFiles rewrites, and phase-gated isolation", async () => {
  const prodConfig = createNextConfig(PHASE_PRODUCTION_BUILD);
  const devConfig = createNextConfig(PHASE_DEVELOPMENT_SERVER);
  assert.equal(typeof prodConfig.redirects, "function");
  assert.equal(typeof prodConfig.rewrites, "function");

  class FakeReplacementPlugin {
    constructor(re, resource) {
      this.re = re;
      this.resource = resource;
    }
  }
  const fakeContext = {
    webpack: { NormalModuleReplacementPlugin: FakeReplacementPlugin },
  };
  const prodWebpack = prodConfig.webpack({ plugins: [], module: { rules: [] } }, fakeContext);
  const devWebpack = devConfig.webpack({ plugins: [], module: { rules: [] } }, fakeContext);
  assert.equal(prodWebpack.plugins.length, 4);
  assert.match(prodWebpack.plugins[0].resource, /ReviewShowcaseEntry\.disabled\.tsx$/);
  assert.match(prodWebpack.plugins[1].resource, /DiscoveryFixtureProvider\.disabled\.ts$/);
  assert.match(prodWebpack.plugins[2].resource, /ApplicationFixtureProvider\.disabled\.ts$/);
  assert.match(prodWebpack.plugins[3].resource, /AuthFixtureProvider\.disabled\.ts$/);
  assert.equal(devWebpack.plugins.length, 0);

  const redirects = await prodConfig.redirects();
  assert.deepEqual(redirects, [
    { source: "/ar", destination: "/", permanent: true },
    { source: "/ar/:path+", destination: "/:path+", permanent: true },
  ]);

  const rewrites = await prodConfig.rewrites();
  assert.ok(!Array.isArray(rewrites) && Array.isArray(rewrites.afterFiles));
  assert.equal(rewrites.afterFiles[0].source, "/");
  assert.equal(rewrites.afterFiles[0].destination, "/ar");

  const patternMatch = rewrites.afterFiles[1].source.match(/^\/:path\((.+)\)$/);
  assert.ok(patternMatch, "Expected anchored exclusion pattern in afterFiles rewrite");
  const excludeRe = new RegExp(`^${patternMatch[1]}$`);

  // Unprefixed paths must match the Arabic rewrite
  for (const unprefixed of ["explore", "pitches/12", "sports/football/cairo", "fr"]) {
    assert.equal(excludeRe.test(unprefixed), true, `Expected rewrite match: /${unprefixed}`);
  }
  // Locale prefixes, API, internals, assets, metadata must NOT match the Arabic rewrite
  for (const excluded of [
    "ar",
    "ar/explore",
    "en",
    "en/explore",
    "api",
    "api/v1/explore",
    "_next/static/chunk.js",
    "images/logo/logo.svg",
    "favicon.ico",
    "robots.txt",
    "sitemap.xml",
    "manifest.webmanifest",
  ]) {
    assert.equal(excludeRe.test(excluded), false, `Expected rewrite exclusion: /${excluded}`);
  }

  // Verify sanitizePathname guards protocol-relative & backslash inputs
  assert.equal(sanitizePathname("//evil.example/path"), "/evil.example/path");
  assert.equal(sanitizePathname("\\ar\\test"), "/ar/test");
  assert.equal(isExcludedPath("/api/v1/explore"), true);
  assert.equal(isExcludedPath("/template"), true);
  assert.equal(isExcludedPath("/images/logo/logo.svg"), true);
  assert.equal(isExcludedPath("/explore"), false);
});

test("language switching preserves query/fragments and strips repeated locale prefixes", () => {
  assert.equal(localizePath("ar", "/"), "/");
  assert.equal(localizePath("en", "/"), "/en");
  assert.equal(
    switchLocaleHref("/", "en", "city=giza", "tokens-heading"),
    "/en?city=giza#tokens-heading"
  );
  assert.equal(
    switchLocaleHref("/en", "ar", "city=giza", "#tokens-heading"),
    "/?city=giza#tokens-heading"
  );
  assert.equal(switchLocaleHref("/en/pitches/12", "ar", "", "#times"), "/pitches/12#times");
  assert.equal(switchLocaleHref("/ar/ar/pitches", "en"), "/en/pitches");
  assert.equal(switchLocaleHref("/en/en", "en"), "/en");
  assert.equal(switchLocaleHref("/ar/en/pitches", "ar"), "/pitches");
  assert.equal(switchLocaleHref("/template", "ar"), "/");
  assert.equal(switchLocaleHref("/template", "en"), "/en");
});

test("Arabic and English dictionaries have exact leaf key parity and interpolation", () => {
  const arKeys = collectLeafKeys(arDictionary);
  const enKeys = collectLeafKeys(enDictionary);
  assert.deepEqual(arKeys, enKeys);
  assert.equal(
    formatMessage("Slot {time} on {date}", { time: "01:00", date: "2026-12-25" }),
    "Slot 01:00 on 2026-12-25"
  );
});

test("resolved tokens.css light and dark semantic roles pass WCAG 2.2 AA contrast", () => {
  const css = fs.readFileSync(TOKENS_CSS_PATH, "utf8");
  const lightVars = parseCssBlock(css, ":root");
  const darkVars = new Map([...lightVars, ...parseCssBlock(css, '[data-theme="dark"]')]);

  const textRoles = [
    "--sf-text",
    "--sf-text-secondary",
    "--sf-action",
    "--sf-action-hover",
    "--sf-action-pressed",
    "--sf-success",
    "--sf-warning",
    "--sf-danger",
    "--sf-info",
    "--sf-focus",
  ];
  const surfaceVars = ["--sf-canvas", "--sf-surface", "--sf-surface-selected"];

  for (const [themeName, vars] of [
    ["light", lightVars],
    ["dark", darkVars],
  ]) {
    const borderHex = resolveCssVar("--sf-border-control", vars);
    for (const surfaceVar of surfaceVars) {
      const bgHex = resolveCssVar(surfaceVar, vars);
      assert.ok(
        contrastRatio(borderHex, bgHex) >= 3.0,
        `${themeName}: --sf-border-control (${borderHex}) on ${surfaceVar} (${bgHex}) < 3.0:1`
      );
      for (const fgVar of textRoles) {
        const fgHex = resolveCssVar(fgVar, vars);
        assert.ok(
          contrastRatio(fgHex, bgHex) >= 4.5,
          `${themeName}: ${fgVar} (${fgHex}) on ${surfaceVar} (${bgHex}) < 4.5:1`
        );
      }
    }

    assert.ok(
      contrastRatio(resolveCssVar("--sf-on-action", vars), resolveCssVar("--sf-action", vars)) >= 4.5,
      `${themeName}: --sf-on-action on --sf-action < 4.5:1`
    );
    assert.ok(
      contrastRatio(resolveCssVar("--sf-on-call", vars), resolveCssVar("--sf-call", vars)) >= 4.5,
      `${themeName}: --sf-on-call on --sf-call < 4.5:1`
    );
    assert.ok(
      contrastRatio(resolveCssVar("--sf-on-accent", vars), resolveCssVar("--sf-accent", vars)) >= 4.5,
      `${themeName}: --sf-on-accent on --sf-accent < 4.5:1`
    );
    assert.ok(
      contrastRatio(
        resolveCssVar("--sf-campaign-text", vars),
        resolveCssVar("--sf-campaign-bg", vars)
      ) >= 4.5,
      `${themeName}: campaign text on campaign bg < 4.5:1`
    );
    assert.ok(
      contrastRatio(
        resolveCssVar("--sf-campaign-on-accent", vars),
        resolveCssVar("--sf-campaign-accent", vars)
      ) >= 4.5,
      `${themeName}: campaign on-accent on campaign accent < 4.5:1`
    );
  }
});

test("formatting utilities preserve zero, missing values, leading zeros, and strict seconds", () => {
  assert.equal(normalizeDigits("٠١٢٣٤٥٦٧٨٩"), "0123456789");
  assert.equal(normalizeDigits("۰۱۲۳۴۵۶۷۸۹"), "0123456789");
  assert.equal(formatPhoneDisplay("٠١٠١٢٣٤٥٦٧٨"), "01012345678");
  assert.equal(formatPhoneDisplay(""), null);

  assert.equal(formatCurrency(null, "ar"), "غير متاح");
  assert.equal(formatCurrency(undefined, "en"), "Unavailable");
  assert.equal(formatCurrency(Number.NaN, "en"), "Unavailable");
  assert.match(formatCurrency(0, "en", "EGP"), /0/);
  assert.match(formatCurrency(400, "en", "EGP"), /400/);
  assert.match(formatCurrency(400.5, "en", "EGP"), /400\.50/);
  assert.equal(formatNumber(0, "ar"), "0");
  assert.equal(formatNumber(null, "ar"), "غير متاح");

  assert.match(formatDate("2026-12-24", "en"), /24/);
  assert.match(formatDate("2026-12-24", "en"), /2026/);
  assert.equal(formatDate("2026-02-31", "en"), "Unavailable");
  assert.equal(formatTime("01:00", "ar", "staff"), "01:00");
  assert.equal(formatTime("01:00:59", "en", "staff"), "01:00");
  assert.equal(formatTime("01:00:60", "en", "staff"), "Unavailable");
  assert.match(formatTime("01:00", "en", "player"), /1:00\s*AM/i);
  assert.match(formatTime("23:30", "en", "player"), /11:30\s*PM/i);
  assert.equal(formatTime("25:00", "en", "staff"), "Unavailable");
});

test("D29 resolveActualCalendarDate requires verified opening+closing and handles all edge cases", () => {
  // Overnight window (08:00 -> 02:00): evening stays same day, after-midnight rolls over
  assert.deepEqual(
    resolveActualCalendarDate("2026-12-24", "23:00", "08:00", "02:00"),
    {
      status: "resolved",
      operatingDate: "2026-12-24",
      actualDate: "2026-12-24",
      isOvernightRollover: false,
    }
  );
  assert.deepEqual(
    resolveActualCalendarDate("2026-12-24", "01:00", "08:00", "02:00"),
    {
      status: "resolved",
      operatingDate: "2026-12-24",
      actualDate: "2026-12-25",
      isOvernightRollover: true,
    }
  );
  // Month, leap-day, and year boundaries
  assert.deepEqual(
    resolveActualCalendarDate("2026-02-28", "00:30", "16:00", "03:00"),
    {
      status: "resolved",
      operatingDate: "2026-02-28",
      actualDate: "2026-03-01",
      isOvernightRollover: true,
    }
  );
  assert.deepEqual(
    resolveActualCalendarDate("2024-02-29", "01:15", "16:00", "03:00"),
    {
      status: "resolved",
      operatingDate: "2024-02-29",
      actualDate: "2024-03-01",
      isOvernightRollover: true,
    }
  );
  assert.deepEqual(
    resolveActualCalendarDate("2026-12-31", "01:00", "08:00", "02:00"),
    {
      status: "resolved",
      operatingDate: "2026-12-31",
      actualDate: "2027-01-01",
      isOvernightRollover: true,
    }
  );

  // Same-day window (08:00 -> 23:00): never rolls over; 01:00 is outside window
  assert.deepEqual(
    resolveActualCalendarDate("2026-12-24", "22:00", "08:00", "23:00"),
    {
      status: "resolved",
      operatingDate: "2026-12-24",
      actualDate: "2026-12-24",
      isOvernightRollover: false,
    }
  );
  assert.deepEqual(
    resolveActualCalendarDate("2026-12-24", "01:00", "08:00", "23:00"),
    {
      status: "unresolved",
      operatingDate: "2026-12-24",
      actualDate: null,
      reason: "slot_outside_window",
    }
  );
  // Closing boundary is exclusive
  assert.deepEqual(
    resolveActualCalendarDate("2026-12-24", "02:00", "08:00", "02:00"),
    {
      status: "unresolved",
      operatingDate: "2026-12-24",
      actualDate: null,
      reason: "slot_outside_window",
    }
  );
  // Missing operating hours
  assert.deepEqual(
    resolveActualCalendarDate("2026-12-24", "01:00", "08:00", null),
    {
      status: "unresolved",
      operatingDate: "2026-12-24",
      actualDate: null,
      reason: "missing_operating_hours",
    }
  );
  // Equal opening and closing times are ambiguous (0h vs 24h)
  assert.deepEqual(
    resolveActualCalendarDate("2026-12-24", "10:00", "08:00", "08:00"),
    {
      status: "unresolved",
      operatingDate: "2026-12-24",
      actualDate: null,
      reason: "ambiguous_operating_hours",
    }
  );
  // Invalid seconds & invalid operating date
  assert.deepEqual(
    resolveActualCalendarDate("2026-12-24", "01:00:60", "08:00", "02:00"),
    {
      status: "unresolved",
      operatingDate: "2026-12-24",
      actualDate: null,
      reason: "invalid_slot_time",
    }
  );
  assert.deepEqual(
    resolveActualCalendarDate("2026-12-24", "01:00", "08:00", "02:00:99"),
    {
      status: "unresolved",
      operatingDate: "2026-12-24",
      actualDate: null,
      reason: "invalid_operating_hours",
    }
  );
  assert.deepEqual(
    resolveActualCalendarDate("2026-02-30", "01:00", "08:00", "02:00"),
    {
      status: "unresolved",
      operatingDate: "2026-02-30",
      actualDate: null,
      reason: "invalid_operating_date",
    }
  );
});

test("review surface gate blocks normal production deployments and allows explicit opt-in", () => {
  assert.equal(isReviewSurfaceEnabled({ NODE_ENV: "production" }), false);
  assert.equal(
    isReviewSurfaceEnabled({
      NODE_ENV: "production",
      SUFFARA_ENABLE_FOUNDATION_REVIEW: "false",
    }),
    false
  );
  assert.equal(
    isReviewSurfaceEnabled({
      NODE_ENV: "production",
      SUFFARA_ENABLE_FOUNDATION_REVIEW: "true",
    }),
    true
  );
  assert.equal(isReviewSurfaceEnabled({ NODE_ENV: "development" }), true);
  assert.equal(
    isReviewSurfaceEnabled({
      NODE_ENV: "development",
      SUFFARA_ENABLE_FOUNDATION_REVIEW: "false",
    }),
    false
  );
});

test("exact decimal money parser avoids floats and rejects invalid formats", () => {
  // Empty vs explicit zero
  assert.deepEqual(parseExactDecimalInput(""), { status: "empty" });
  assert.deepEqual(parseExactDecimalInput("   "), { status: "empty" });
  assert.deepEqual(parseExactDecimalInput("0"), {
    status: "valid",
    minorUnits: 0,
    normalized: "0",
  });
  assert.deepEqual(parseExactDecimalInput("0.00"), {
    status: "valid",
    minorUnits: 0,
    normalized: "0.00",
  });

  // Arabic-Indic digits & Arabic decimal separator
  assert.deepEqual(parseExactDecimalInput("١٠٠٫٥٠"), {
    status: "valid",
    minorUnits: 10050,
    normalized: "100.50",
  });
  // Exact integer subtraction (no IEEE 754 drift like 400 - 100.1 = 299.90000000000003)
  const parsed = parseExactDecimalInput("100.1");
  assert.equal(parsed.status, "valid");
  assert.equal(formatMinorUnitsExact(40000 - parsed.minorUnits, 2), "299.9");

  // Reject scientific, hex, bad separators, trailing dot, excess precision, negative
  assert.deepEqual(parseExactDecimalInput("1e2").reason, "scientific_notation");
  assert.deepEqual(parseExactDecimalInput("1E-2").reason, "scientific_notation");
  assert.deepEqual(parseExactDecimalInput("0x10").reason, "hex_notation");
  assert.deepEqual(parseExactDecimalInput("1,000").reason, "invalid_separator");
  assert.deepEqual(parseExactDecimalInput("10.2.3").reason, "invalid_separator");
  assert.deepEqual(parseExactDecimalInput("10.123").reason, "unsupported_precision");
  assert.deepEqual(parseExactDecimalInput("-5").reason, "negative_not_allowed");
  assert.deepEqual(parseExactDecimalInput("10.").reason, "invalid_format");
  assert.deepEqual(parseExactDecimalInput("abc").reason, "invalid_format");
});
