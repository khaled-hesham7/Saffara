import assert from "node:assert/strict";
import { test } from "node:test";

const ORIGIN = process.env.SUFFARA_TEST_ORIGIN;
const EXPECT_REVIEW = process.env.SUFFARA_EXPECT_REVIEW === "true";

const SKIP_REASON = ORIGIN
  ? false
  : "Set SUFFARA_TEST_ORIGIN (e.g. http://127.0.0.1:3005) to run live HTTP routing tests.";

async function followRedirectsWithLimit(pathname, maxHops = 5) {
  let current = `${ORIGIN}${pathname}`;
  const hops = [];
  for (let i = 0; i <= maxHops; i++) {
    const res = await fetch(current, { redirect: "manual" });
    hops.push({
      url: current,
      status: res.status,
      location: res.headers.get("location"),
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      assert.ok(loc, `Redirect ${res.status} missing Location header at ${current}`);
      current = new URL(loc, current).toString();
      continue;
    }
    const body = await res.text();
    return { res, body, hops };
  }
  assert.fail(`Exceeded ${maxHops} redirects starting from ${pathname}: ${JSON.stringify(hops)}`);
}

test("HTTP routing canonicalizes /ar, preserves queries, excludes assets/legacy, and avoids loops", { skip: SKIP_REASON }, async () => {
  // Canonical 308 redirects with query preservation
  const arRoot = await fetch(`${ORIGIN}/ar`, { redirect: "manual" });
  assert.equal(arRoot.status, 308);
  assert.equal(arRoot.headers.get("location"), "/");

  const arQuery = await fetch(`${ORIGIN}/ar?city=cairo&sort=price`, { redirect: "manual" });
  assert.equal(arQuery.status, 308);
  assert.equal(arQuery.headers.get("location"), "/?city=cairo&sort=price");

  const arNested = await fetch(`${ORIGIN}/ar/explore?page=2`, { redirect: "manual" });
  assert.equal(arNested.status, 308);
  assert.equal(arNested.headers.get("location"), "/explore?page=2");

  // Duplicate locale prefix canonicalizes without loop onto real S02 /explore
  const dupAr = await followRedirectsWithLimit("/ar/ar/explore?page=2");
  assert.ok(dupAr.hops.length >= 2 && dupAr.hops.length <= 4);
  assert.equal(dupAr.res.status, 200);
  assert.match(dupAr.body, /<html lang="ar" dir="rtl"/);

  // Asset & legacy exclusions stay reachable with HTTP 200 and TailAdmin lang="en"
  for (const assetPath of [
    "/images/logo/logo.svg",
    "/images/suffara/hero-floodlights.jpg",
    "/favicon.ico",
  ]) {
    const res = await fetch(`${ORIGIN}${assetPath}`, { redirect: "manual" });
    assert.equal(res.status, 200, `Expected 200 for ${assetPath}`);
  }
  for (const legacyPath of ["/template", "/calendar", "/signin"]) {
    const res = await fetch(`${ORIGIN}${legacyPath}`, { redirect: "manual" });
    assert.equal(res.status, 200, `Expected 200 for ${legacyPath}`);
    const html = await res.text();
    assert.match(html, /<html lang="en">/, `Expected isolated TailAdmin root for ${legacyPath}`);
  }

  // Invalid locale / missing route returns real branded localized 404 (no redirect to home, no 200 fallback)
  const invalid = await followRedirectsWithLimit("/fr");
  assert.equal(invalid.res.status, 404);
  for (const [checkPath, expectedLang, expectedDir, expectedHeading] of [
    ["/nonexistent-public-check", "ar", "rtl", /الصفحة غير موجودة/],
    ["/en/nonexistent-public-check", "en", "ltr", /Page not found/],
    ["/sports/unknown/unknown", "ar", "rtl", /الصفحة غير موجودة/],
    ["/en/sports/unknown/unknown", "en", "ltr", /Page not found/],
  ]) {
    const res = await fetch(`${ORIGIN}${checkPath}`, { redirect: "manual" });
    assert.equal(res.status, 404, `Expected HTTP 404 for ${checkPath}`);
    const html = await res.text();
    // Next.js 16 streams 404 shells with `<html id="__next_error__">` and embeds the authoritative
    // `[lang]` layout + `LocaleNotFound` boundary inside the RSC payload (verified live in Chromium too).
    const hasSsrHtmlLang = new RegExp(`<html lang="${expectedLang}" dir="${expectedDir}"`).test(html);
    const hasRscHtmlLang = new RegExp(`\\\\"lang\\\\":\\\\"${expectedLang}\\\\",\\\\"dir\\\\":\\\\"${expectedDir}\\\\"`).test(html);
    assert.ok(hasSsrHtmlLang || hasRscHtmlLang, `Expected ${expectedLang}/${expectedDir} on ${checkPath}`);
    assert.match(html, /noindex/, `Expected noindex on ${checkPath}`);
    assert.match(html, expectedHeading, `Expected localized 404 copy on ${checkPath}`);
    assert.match(html, /app\/%5Blang%5D\/not-found/, `Expected branded [lang]/not-found boundary on ${checkPath}`);
  }

  // Malformed double-slash path redirects safely without open redirect
  const doubleSlash = await fetch(`${ORIGIN}//ar`, { redirect: "manual" });
  assert.equal(doubleSlash.status, 308);
  assert.ok(!doubleSlash.headers.get("location")?.startsWith("//"));
});

test("Public M06 routes serve localized HTML while /review stays gated by runtime mode", { skip: SKIP_REASON }, async () => {
  // Public S01, S02, S05 return 200 in both normal prod and review mode
  const s01Ar = await followRedirectsWithLimit("/");
  const s01En = await followRedirectsWithLimit("/en");
  assert.equal(s01Ar.res.status, 200);
  assert.match(s01Ar.body, /<html lang="ar" dir="rtl"/);
  assert.equal(s01Ar.hops.length, 1);
  assert.equal(s01En.res.status, 200);
  assert.match(s01En.body, /<html lang="en" dir="ltr"/);
  assert.equal(s01En.hops.length, 1);

  const s02Ar = await followRedirectsWithLimit("/explore");
  const s05En = await followRedirectsWithLimit("/en/for-venues");
  assert.equal(s02Ar.res.status, 200);
  assert.equal(s05En.res.status, 200);

  // M02–M04 review workbench moved to /review & /en/review — remains strictly gated!
  const revAr = await followRedirectsWithLimit("/review");
  const revEn = await followRedirectsWithLimit("/en/review");

  if (!EXPECT_REVIEW) {
    assert.equal(revAr.res.status, 404, "Normal production must return 404 for /review");
    assert.equal(revEn.res.status, 404, "Normal production must return 404 for /en/review");
    assert.match(revAr.body, /الصفحة غير موجودة/, "Expected localized Arabic 404 on /review");
    assert.match(revEn.body, /Page not found/, "Expected localized English 404 on /en/review");
    assert.doesNotMatch(s02Ar.body, /01000000901|01000000903|al-gezirah-arena-review|ساحة الجزيرة الرياضية/);
    return;
  }

  assert.equal(revAr.res.status, 200);
  assert.match(revAr.body, /<html lang="ar" dir="rtl"/);
  assert.match(revAr.body, /noindex/);
  assert.equal(revEn.res.status, 200);
  assert.match(revEn.body, /<html lang="en" dir="ltr"/);
});
