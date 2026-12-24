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

  // Duplicate locale prefix canonicalizes without loop
  const dupAr = await followRedirectsWithLimit("/ar/ar/explore?page=2");
  assert.ok(dupAr.hops.length >= 2 && dupAr.hops.length <= 4);
  assert.equal(dupAr.res.status, 404);

  // Asset & legacy exclusions stay reachable with HTTP 200 and TailAdmin lang="en"
  for (const assetPath of ["/images/logo/logo.svg", "/favicon.ico"]) {
    const res = await fetch(`${ORIGIN}${assetPath}`, { redirect: "manual" });
    assert.equal(res.status, 200, `Expected 200 for ${assetPath}`);
  }
  for (const legacyPath of ["/template", "/calendar", "/signin"]) {
    const res = await fetch(`${ORIGIN}${legacyPath}`, { redirect: "manual" });
    assert.equal(res.status, 200, `Expected 200 for ${legacyPath}`);
    const html = await res.text();
    assert.match(html, /<html lang="en">/, `Expected isolated TailAdmin root for ${legacyPath}`);
  }

  // Invalid locale / missing route returns real 404
  const invalid = await followRedirectsWithLimit("/fr");
  assert.equal(invalid.res.status, 404);
  const enMissing = await fetch(`${ORIGIN}/en/missing`, { redirect: "manual" });
  assert.equal(enMissing.status, 404);

  // Malformed double-slash path redirects safely without open redirect
  const doubleSlash = await fetch(`${ORIGIN}//ar`, { redirect: "manual" });
  assert.equal(doubleSlash.status, 308);
  assert.ok(!doubleSlash.headers.get("location")?.startsWith("//"));
});

test("M01 review surface exposure matches runtime mode (404 in normal prod, 200 in review/dev)", { skip: SKIP_REASON }, async () => {
  const ar = await followRedirectsWithLimit("/?demo=1");
  const en = await followRedirectsWithLimit("/en?demo=1");

  if (!EXPECT_REVIEW) {
    assert.equal(ar.res.status, 404, "Normal production must return 404 for review surface /");
    assert.equal(en.res.status, 404, "Normal production must return 404 for review surface /en");
    assert.match(ar.body, /\\"locale\\":\\"ar\\"|"locale":"ar"/, "Expected Arabic locale payload on / 404");
    assert.match(ar.body, /الصفحة غير موجودة/, "Expected localized Arabic 404 on /");
    assert.match(en.body, /\\"locale\\":\\"en\\"|"locale":"en"/, "Expected English locale payload on /en 404");
    assert.match(en.body, /Page not found/, "Expected localized English 404 on /en");
    assert.doesNotMatch(ar.body, /01000000000|01012345678|review@suffara\.example|Floodlights Demo Pitch/);
    assert.doesNotMatch(en.body, /01000000000|01012345678|review@suffara\.example|Floodlights Demo Pitch/);
    return;
  }

  assert.equal(ar.res.status, 200);
  assert.match(ar.body, /<html lang="ar" dir="rtl"/);
  assert.match(ar.body, /noindex/);
  assert.equal(ar.hops.length, 1, "Default Arabic / must rewrite without external redirect");

  assert.equal(en.res.status, 200);
  assert.match(en.body, /<html lang="en" dir="ltr"/);
  assert.match(en.body, /noindex/);
  assert.equal(en.hops.length, 1, "English /en must serve directly without redirect");
});
