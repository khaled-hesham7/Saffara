import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const NEXT_STATIC_DIR = path.resolve(__dirname, "../.next/static");
const EXPECT_ISOLATED = process.env.SUFFARA_EXPECT_ISOLATED !== "false";

const FORBIDDEN_MARKERS = [
  // M02 showcase fixtures
  "Floodlights Demo Pitch",
  "01000000000",
  "slot-0100",
  "slot-2300",
  "slot-0000",
  "M02Showcase",
  "showcase-copy",
  "محمد عبد الرحمن إبراهيم",
  "فريق شباب المعادي",
  // M03 shell review fixtures
  "M03ShellReview",
  "m03-fixtures",
  "Nile Demo Pitch",
  "ملعب النيل التجريبي",
  "custom.unknown_perm",
  "staff_restricted",
  "owner_restricted",
  "Omar Hassan",
  "عمر حسن",
  // M04 S10 prototype fixtures
  "M04PrototypeWorkbench",
  "m04-fixtures",
  "S10DayScheduleView",
  "محمد عبد الرحمن إبراهيم أبو المجد",
  "Mohamed Abdelrahman Ibrahim Abo Elmagd",
  "Alpha FC",
  "MNL-DEMO-",
  "REC-DEMO-",
  "Padel Court 1 (demo)",
  "ملعب بادل 1 (تجريبي)",
  "Unresolved Hours Pitch",
  "ملعب ساعات غير مؤكدة",
  // M05 server-only HTTP boundary & env secrets
  "SUFFARA_API_ORIGIN",
  "SUFFARA_API_TIMEOUT_MS",
  "SUFFARA_API_MAX_RETRIES",
  "SUFFARA_ALLOW_INSECURE_LOCAL_API",
  "Security boundary violation",
  "OPERATION_ALLOWLIST",
  // M06 visual-review discovery fixtures
  "al-gezirah-arena-review",
  "palm-padel-giza-review",
  "alex-harbor-court-review",
  "01000000901",
  "01000000903",
  "ساحة الجزيرة الرياضية",
  "نادي بالم بادل",
  "مركز الميناء الرياضي",
  // M07 visual-review application fixtures
  "m07-review-pending-venue",
  "simulateReviewApplicationSubmission",
  "ApplicationFixtureProvider",
  // D33 server-only cache tags & revalidation helpers
  "catalog:public:v1",
  "catalog:default:v1",
  "revalidateVenueChange",
  // M08 server-only session & synthetic review auth markers
  "SUFFARA_SESSION_SECRET",
  "SUFFARA_SESSION_SECRET_PREVIOUS",
  "__Host-suffara_session",
  "owner-billing@example.test",
  "Karim Review Player",
  "review-token-",
  "AuthFixtureProvider.enabled",
];

function walkFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) {
    return results;
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (/\.(?:js|mjs|cjs|css|html|json|txt)$/i.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

test(
  "normal production .next/static client artifacts contain zero M02 fictional fixtures",
  { skip: !EXPECT_ISOLATED ? "Skipped because SUFFARA_EXPECT_ISOLATED=false" : false },
  () => {
    const files = walkFiles(NEXT_STATIC_DIR);
    assert.ok(files.length > 0, "Expected built files inside .next/static; run npm run build first.");

    const leaks = [];
    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      for (const marker of FORBIDDEN_MARKERS) {
        if (content.includes(marker)) {
          leaks.push({
            file: path.relative(NEXT_STATIC_DIR, file),
            marker,
          });
        }
      }
    }

    assert.deepEqual(
      leaks,
      [],
      `Found fictional M02 fixture markers in normal production client artifacts: ${JSON.stringify(leaks)}`
    );
  }
);

test(
  "live HTTP responses and referenced JS chunks contain zero fictional M02 fixtures in normal prod",
  {
    skip: !process.env.SUFFARA_TEST_ORIGIN
      ? "Set SUFFARA_TEST_ORIGIN to scan served browser-accessible JS chunks."
      : false,
  },
  async () => {
    const origin = process.env.SUFFARA_TEST_ORIGIN;
    const chunkUrls = new Set();

    for (const route of ["/", "/en", "/explore", "/en/for-venues"]) {
      const res = await fetch(`${origin}${route}`);
      const html = await res.text();
      if (EXPECT_ISOLATED) {
        assert.equal(res.status, 200, `Expected 200 for public route ${route}`);
        for (const marker of FORBIDDEN_MARKERS) {
          assert.ok(!html.includes(marker), `Leaked "${marker}" in HTML of ${route}`);
        }
      }
      const scriptMatches = html.matchAll(/\/_next\/static\/chunks\/[^"'\s\\]+\.js/g);
      for (const m of scriptMatches) {
        chunkUrls.add(m[0]);
      }
    }

    for (const route of ["/review", "/en/review"]) {
      const res = await fetch(`${origin}${route}`);
      const html = await res.text();
      if (EXPECT_ISOLATED) {
        assert.equal(res.status, 404, `Expected 404 for gated review route ${route} in normal prod`);
        for (const marker of FORBIDDEN_MARKERS) {
          assert.ok(!html.includes(marker), `Leaked "${marker}" in HTML of ${route}`);
        }
      }
      const scriptMatches = html.matchAll(/\/_next\/static\/chunks\/[^"'\s\\]+\.js/g);
      for (const m of scriptMatches) {
        chunkUrls.add(m[0]);
      }
    }

    assert.ok(chunkUrls.size > 0, "Expected at least one JS chunk reference in served HTML.");

    if (EXPECT_ISOLATED) {
      for (const chunkPath of chunkUrls) {
        const res = await fetch(`${origin}${chunkPath}`);
        assert.equal(res.status, 200, `Expected 200 for chunk ${chunkPath}`);
        const js = await res.text();
        for (const marker of FORBIDDEN_MARKERS) {
          assert.ok(!js.includes(marker), `Leaked "${marker}" in served JS chunk ${chunkPath}`);
        }
      }
    }
  }
);
