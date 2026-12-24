import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_LOCALE,
  getAlternateLocale,
  getDirection,
  normalizeLocale,
} from "../src/i18n/config.ts";
import {
  isExcludedPath,
  localizePath,
  resolveLocaleProxyAction,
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

function relativeLuminance(hex) {
  const clean = hex.replace("#", "");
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

test("proxy resolver handles rewrites, 308 canonicalization, exclusions, and prevents loops", () => {
  // Default Arabic unprefixed rewrite
  assert.deepEqual(resolveLocaleProxyAction("/"), {
    type: "rewrite",
    destination: "/ar",
  });
  assert.deepEqual(resolveLocaleProxyAction("/explore", "?city=cairo"), {
    type: "rewrite",
    destination: "/ar/explore?city=cairo",
  });

  // Explicit /ar canonicalized to unprefixed via 308
  assert.deepEqual(resolveLocaleProxyAction("/ar"), {
    type: "redirect",
    destination: "/",
    status: 308,
  });
  assert.deepEqual(resolveLocaleProxyAction("/ar/explore", "?page=2"), {
    type: "redirect",
    destination: "/explore?page=2",
    status: 308,
  });

  // English passes directly without loop
  assert.deepEqual(resolveLocaleProxyAction("/en"), { type: "pass" });
  assert.deepEqual(resolveLocaleProxyAction("/en/explore"), { type: "pass" });

  // Double-slash / backslash safety
  assert.equal(sanitizePathname("//evil.example/path"), "/evil.example/path");
  assert.equal(sanitizePathname("\\ar\\test"), "/ar/test");
  assert.deepEqual(resolveLocaleProxyAction("//ar/explore"), {
    type: "redirect",
    destination: "/explore",
    status: 308,
  });

  // Exclusions: API, assets, metadata, legacy TailAdmin pages
  for (const excluded of [
    "/api/health",
    "/api/v1/explore",
    "/_next/static/chunk.js",
    "/images/logo/logo.svg",
    "/favicon.ico",
    "/robots.txt",
    "/sitemap.xml",
    "/template",
    "/calendar",
    "/signin",
    "/signup",
    "/profile",
  ]) {
    assert.equal(isExcludedPath(excluded), true, `Expected excluded: ${excluded}`);
    assert.deepEqual(resolveLocaleProxyAction(excluded), { type: "pass" });
  }
});

test("language switching preserves safe routes and avoids duplicate locale prefixes", () => {
  assert.equal(localizePath("ar", "/"), "/");
  assert.equal(localizePath("en", "/"), "/en");
  assert.equal(switchLocaleHref("/", "en", "city=giza", "top"), "/en?city=giza#top");
  assert.equal(switchLocaleHref("/en", "ar", "city=giza", "top"), "/?city=giza#top");
  assert.equal(switchLocaleHref("/en/pitches/12", "ar"), "/pitches/12");
  assert.equal(switchLocaleHref("/ar/ar/pitches", "en"), "/en/ar/pitches");
  assert.equal(switchLocaleHref("/en/en", "en"), "/en/en");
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

test("Floodlights light and dark semantic token pairs pass WCAG 2.2 AA contrast", () => {
  const lightSurfaces = ["#F3F7F2", "#FFFFFF", "#E1F2E9"];
  const lightTextRoles = [
    ["text", "#0C2823"],
    ["text.secondary", "#405B54"],
    ["action", "#005442"],
    ["action.hover", "#004234"],
    ["action.pressed", "#092C29"],
    ["success", "#14633B"],
    ["warning", "#804500"],
    ["danger", "#AC213A"],
    ["info", "#135488"],
    ["focus", "#005442"],
  ];

  for (const bg of lightSurfaces) {
    assert.ok(contrastRatio("#647D74", bg) >= 3.0, `Light border contrast on ${bg}`);
    for (const [role, fg] of lightTextRoles) {
      assert.ok(
        contrastRatio(fg, bg) >= 4.5,
        `Light role ${role} (${fg}) on ${bg} failed 4.5:1`
      );
    }
  }
  assert.ok(contrastRatio("#FFFFFF", "#005442") >= 4.5);
  assert.ok(contrastRatio("#FFFFFF", "#092C29") >= 4.5);
  assert.ok(contrastRatio("#092C29", "#CBFA53") >= 4.5);

  const darkSurfaces = ["#071E1B", "#0C2823", "#153D34"];
  const darkTextRoles = [
    ["text", "#F3F7F2"],
    ["text.secondary", "#BED2C9"],
    ["action", "#8CE7C2"],
    ["action.hover", "#AAEFD4"],
    ["action.pressed", "#6CD4AC"],
    ["success", "#8CE7AD"],
    ["warning", "#FFD18A"],
    ["danger", "#FF9BAF"],
    ["info", "#9BD2FF"],
    ["focus", "#CBFA53"],
  ];

  for (const bg of darkSurfaces) {
    assert.ok(contrastRatio("#82A89A", bg) >= 3.0, `Dark border contrast on ${bg}`);
    for (const [role, fg] of darkTextRoles) {
      assert.ok(
        contrastRatio(fg, bg) >= 4.5,
        `Dark role ${role} (${fg}) on ${bg} failed 4.5:1`
      );
    }
  }
  assert.ok(contrastRatio("#092C29", "#8CE7C2") >= 4.5);
});

test("formatting utilities preserve zero, missing values, leading zeros, and D29 dates", () => {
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

  // Device-timezone independent date & time formatting
  assert.match(formatDate("2026-12-24", "en"), /24/);
  assert.match(formatDate("2026-12-24", "en"), /2026/);
  assert.equal(formatDate("2026-02-31", "en"), "Unavailable");
  assert.equal(formatTime("01:00", "ar", "staff"), "01:00");
  assert.equal(formatTime("01:00", "en", "staff"), "01:00");
  assert.match(formatTime("01:00", "en", "player"), /1:00\s*AM/i);
  assert.match(formatTime("23:30", "en", "player"), /11:30\s*PM/i);
  assert.equal(formatTime("25:00", "en", "staff"), "Unavailable");

  // D29 overnight rollover including year boundary
  assert.equal(resolveActualCalendarDate("2026-12-24", "23:00", "08:00"), "2026-12-24");
  assert.equal(resolveActualCalendarDate("2026-12-24", "01:00", "08:00"), "2026-12-25");
  assert.equal(resolveActualCalendarDate("2026-12-31", "01:00", "08:00"), "2027-01-01");
});
