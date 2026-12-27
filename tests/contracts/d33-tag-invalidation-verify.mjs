import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

/**
 * Isolated test-only Next.js 16.5.3 runtime harness for D33 tag invalidation.
 *
 * Never adds any invalidation route or debug action to the production app!
 * Instead, builds a minimal temporary Next.js app in os.tmpdir() reusing the
 * exact production modules (`src/data/tags.ts`, `src/revalidate/discovery.ts`,
 * `src/data/discovery/get-explore-venues.ts`) and cleans it up in `finally`.
 *
 * Proves:
 * 1. `revalidateVenueChange` (`mode: "background"` -> `revalidateTag(tag, "max")`)
 *    refreshes `default`, old scope (`football:cairo`), and new scope (`padel:giza`)
 *    while unaffected sibling (`padel:alexandria`) stays warm (0 extra upstream calls).
 * 2. Entity tags (`venue:81`, `pitch:811`) are NOT attached to `unstable_cache`
 *    entries and therefore do NOT invalidate `padel:alexandria` on their own.
 */

const WEB_DIR = "w:/Suffara/Frontend/free-nextjs-admin-dashboard-main";
const HARNESS_PARENT = fs.existsSync("w:/Suffara/.local") ? "w:/Suffara/.local" : os.tmpdir();
const TMP_ROOT = fs.mkdtempSync(path.join(HARNESS_PARENT, "suffara-d33-tag-harness-"));

const scopeState = new Map([
  ["default", "v1"],
  ["football:cairo", "v1"],
  ["padel:giza", "v1"],
  ["padel:alexandria", "v1"],
]);
const a42Counts = new Map();

function makeVenue(id, name, sportType, city) {
  return {
    id,
    name,
    slug: `venue-${id}`,
    city,
    address: "10 Nile St",
    phone: "01009998888",
    logo_url: null,
    distance_km: 2.5,
    sports_available: [sportType],
    starting_price: 0,
    pitches_count: 1,
    pitches: [
      {
        id: id * 10 + 1,
        name: `${name} Pitch 1`,
        sport_type: sportType,
        court_size: sportType === "padel" ? "double" : "5x5",
        surface_type: "artificial",
        is_indoor: false,
        online_day_price: 0,
        online_night_price: 420,
        starting_price: 0,
        primary_image_url: null,
      },
    ],
  };
}

function keyForExplore(url) {
  const sport = (url.searchParams.get("sport_type") || "").toLowerCase();
  const city = (url.searchParams.get("city") || "").toLowerCase();
  if (sport && city) return `${sport}:${city}`;
  return "default";
}

function venueFor(scopeKey, version) {
  const map = {
    default: { v1: makeVenue(42, "Default V1", "football", "Cairo"), v2: makeVenue(99, "Default V2", "football", "Cairo") },
    "football:cairo": { v1: makeVenue(51, "Foot Cairo V1", "football", "Cairo"), v2: makeVenue(52, "Foot Cairo V2", "football", "Cairo") },
    "padel:giza": { v1: makeVenue(71, "Padel Giza V1", "padel", "Giza"), v2: makeVenue(72, "Padel Giza V2", "padel", "Giza") },
    "padel:alexandria": { v1: makeVenue(81, "Padel Alex V1", "padel", "Alexandria"), v2: makeVenue(82, "Padel Alex V2", "padel", "Alexandria") },
  };
  return map[scopeKey]?.[version] ?? makeVenue(1, "Fallback", "football", "Cairo");
}

function runCmd(bin, args, cwd, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => { out += d.toString("utf8"); });
    child.stderr.on("data", (d) => { err += d.toString("utf8"); });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve({ out, err });
      else reject(new Error(`Command failed (${code}):\nSTDOUT:\n${out}\nSTDERR:\n${err}`));
    });
  });
}

async function waitForReady(origin) {
  for (let i = 0; i < 60; i += 1) {
    try {
      const r = await fetch(`${origin}/api/read`);
      if (r.status === 200) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Harness Next.js server failed to start");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const stub = http.createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  res.setHeader("Content-Type", "application/json");
  if (url.pathname === "/api/v1/player/explore") {
    const k = keyForExplore(url);
    a42Counts.set(k, (a42Counts.get(k) || 0) + 1);
    const v = venueFor(k, scopeState.get(k) || "v1");
    res.writeHead(200);
    res.end(
      JSON.stringify({
        success: true,
        data: [v],
        meta: {
          pagination: { current_page: 1, per_page: 15, total: 1, last_page: 1 },
          applied_filters: {
            has_coordinates: false,
            sport_type: url.searchParams.get("sport_type"),
            city: url.searchParams.get("city"),
            date: null,
            time: null,
            time_from: null,
            time_to: null,
            sort: null,
          },
        },
      })
    );
    return;
  }
  res.writeHead(404);
  res.end(JSON.stringify({ success: false }));
});

function prepareHarnessProject() {
  fs.symlinkSync(path.join(WEB_DIR, "node_modules"), path.join(TMP_ROOT, "node_modules"), "junction");
  fs.copyFileSync(path.join(WEB_DIR, "package.json"), path.join(TMP_ROOT, "package.json"));

  fs.writeFileSync(
    path.join(TMP_ROOT, "next.config.ts"),
    `import type { NextConfig } from "next";\nconst config: NextConfig = {};\nexport default config;\n`
  );
  fs.writeFileSync(
    path.join(TMP_ROOT, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        baseUrl: ".",
        target: "ES2022",
        lib: ["dom", "dom.iterable", "esnext"],
        allowJs: true,
        allowImportingTsExtensions: true,
        skipLibCheck: true,
        strict: true,
        noEmit: true,
        esModuleInterop: true,
        module: "esnext",
        moduleResolution: "bundler",
        resolveJsonModule: true,
        isolatedModules: true,
        jsx: "react-jsx",
        plugins: [{ name: "next" }],
        paths: { "@/*": ["./src/*"] },
      },
      include: ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
      exclude: ["node_modules"],
    }, null, 2)
  );

  // Copy exact production modules used by D33 cache & tag invalidation (no UI components)
  const copyDirs = ["data", "revalidate", "server", "lib", "i18n"];
  for (const d of copyDirs) {
    fs.cpSync(path.join(WEB_DIR, "src", d), path.join(TMP_ROOT, "src", d), { recursive: true });
  }
  fs.cpSync(
    path.join(WEB_DIR, "src/features/discovery/adapters"),
    path.join(TMP_ROOT, "src/features/discovery/adapters"),
    { recursive: true }
  );
  fs.copyFileSync(
    path.join(WEB_DIR, "src/features/discovery/s03-catalog.ts"),
    path.join(TMP_ROOT, "src/features/discovery/s03-catalog.ts")
  );
  fs.mkdirSync(path.join(TMP_ROOT, "src/features/discovery/review"), { recursive: true });
  fs.copyFileSync(
    path.join(WEB_DIR, "src/features/discovery/review/DiscoveryFixtureProvider.disabled.ts"),
    path.join(TMP_ROOT, "src/features/discovery/review/DiscoveryFixtureProvider.enabled.ts")
  );
  fs.mkdirSync(path.join(TMP_ROOT, "src/features/discovery/server"), { recursive: true });
  fs.copyFileSync(
    path.join(WEB_DIR, "src/features/discovery/server/discovery-service.ts"),
    path.join(TMP_ROOT, "src/features/discovery/server/discovery-service.ts")
  );
  fs.copyFileSync(
    path.join(WEB_DIR, "src/features/discovery/playing-date.ts"),
    path.join(TMP_ROOT, "src/features/discovery/playing-date.ts")
  );
  fs.copyFileSync(
    path.join(WEB_DIR, "src/features/discovery/utils.ts"),
    path.join(TMP_ROOT, "src/features/discovery/utils.ts")
  );
  fs.mkdirSync(path.join(TMP_ROOT, "src/app/api/read"), { recursive: true });
  fs.mkdirSync(path.join(TMP_ROOT, "src/app/api/inv"), { recursive: true });
  fs.mkdirSync(path.join(TMP_ROOT, "src/app/api/inv-entity"), { recursive: true });

  fs.writeFileSync(
    path.join(TMP_ROOT, "src/app/layout.tsx"),
    `export default function RootLayout({ children }: { children: React.ReactNode }) { return <html><body>{children}</body></html>; }\n`
  );
  fs.writeFileSync(
    path.join(TMP_ROOT, "src/app/page.tsx"),
    `export default function Home() { return <main>Harness</main>; }\n`
  );
  fs.writeFileSync(
    path.join(TMP_ROOT, "src/app/api/read/route.ts"),
    `import { NextRequest, NextResponse } from "next/server";
import { getExploreVenues } from "@/data/discovery/get-explore-venues";
export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const res = await getExploreVenues({
    sportType: sp.get("sport_type") || undefined,
    city: sp.get("city") || undefined,
    page: 1,
    perPage: 15,
  });
  return NextResponse.json(res);
}
`
  );
  fs.writeFileSync(
    path.join(TMP_ROOT, "src/app/api/inv/route.ts"),
    `import { NextResponse } from "next/server";
import { revalidateVenueChange } from "@/revalidate/discovery";
export const dynamic = "force-dynamic";
export async function POST() {
  const tags = revalidateVenueChange({
    venueId: 51,
    pitchIds: [511],
    oldScopes: [{ sportSlug: "football", citySlug: "cairo" }],
    newScopes: [{ sportSlug: "padel", citySlug: "giza" }],
    mode: "background",
  });
  return NextResponse.json({ invalidated: tags });
}
`
  );
  fs.writeFileSync(
    path.join(TMP_ROOT, "src/app/api/inv-entity/route.ts"),
    `import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { pitchTag, venueTag } from "@/data/tags";
export const dynamic = "force-dynamic";
export async function POST() {
  const tags = [venueTag(81), pitchTag(811)];
  for (const t of tags) revalidateTag(t, "max");
  return NextResponse.json({ invalidated: tags });
}
`
  );
}

let nextProc = null;
try {
  await new Promise((resolve) => stub.listen(0, "127.0.0.1", resolve));
  const stubPort = stub.address().port;
  prepareHarnessProject();

  const baseEnv = {
    ...process.env,
    SUFFARA_API_ORIGIN: `http://127.0.0.1:${stubPort}`,
    SUFFARA_ALLOW_INSECURE_LOCAL_API: "true",
    SUFFARA_ENABLE_FOUNDATION_REVIEW: "false",
    SUFFARA_API_MAX_RETRIES: "0",
    NEXT_TELEMETRY_DISABLED: "1",
  };

  console.log("BUILDING_ISOLATED_HARNESS");
  const nextBin = path.join(TMP_ROOT, "node_modules/next/dist/bin/next");
  await runCmd(process.execPath, [nextBin, "build", "--webpack"], TMP_ROOT, baseEnv);

  const harnessPort = 3016;
  nextProc = spawn(
    process.execPath,
    [nextBin, "start", "-H", "127.0.0.1", "-p", String(harnessPort)],
    { cwd: TMP_ROOT, env: baseEnv, stdio: ["ignore", "pipe", "pipe"] }
  );
  const origin = `http://127.0.0.1:${harnessPort}`;
  await waitForReady(origin);

  const read = async (qs = "") => (await fetch(`${origin}/api/read${qs}`)).json();

  // 1. Prime all 4 scopes (default already primed by waitForReady!)
  assert.equal((await read()).data.venues[0].id, 42);
  assert.equal((await read("?sport_type=football&city=Cairo")).data.venues[0].id, 51);
  assert.equal((await read("?sport_type=padel&city=Giza")).data.venues[0].id, 71);
  assert.equal((await read("?sport_type=padel&city=Alexandria")).data.venues[0].id, 81);

  assert.equal(a42Counts.get("default"), 1);
  assert.equal(a42Counts.get("football:cairo"), 1);
  assert.equal(a42Counts.get("padel:giza"), 1);
  assert.equal(a42Counts.get("padel:alexandria"), 1);

  // 2. Flip all 4 scopes to v2 upstream
  scopeState.set("default", "v2");
  scopeState.set("football:cairo", "v2");
  scopeState.set("padel:giza", "v2");
  scopeState.set("padel:alexandria", "v2");

  // 3. Entity-only invalidation (venue:81 + pitch:811) MUST NOT invalidate padel:alexandria
  // because unstable_cache attaches static scope tags only, NOT unused entity IDs.
  const entInv = await (await fetch(`${origin}/api/inv-entity`, { method: "POST" })).json();
  assert.deepEqual(entInv.invalidated, ["venue:81", "pitch:811"]);
  assert.equal((await read("?sport_type=padel&city=Alexandria")).data.venues[0].id, 81);
  assert.equal(
    a42Counts.get("padel:alexandria"),
    1,
    "Unused entity tags (venue:81, pitch:811) must NOT invalidate cached scope entry"
  );

  // 4. Domain invalidation via real revalidateVenueChange (default + old football:cairo + new padel:giza)
  const inv = await (await fetch(`${origin}/api/inv`, { method: "POST" })).json();
  assert.deepEqual(inv.invalidated, [
    "catalog:default:v1",
    "catalog:football:cairo:v1",
    "catalog:padel:giza:v1",
    "pitch:511",
    "venue:51",
  ]);

  // Trigger stale-while-revalidate refresh on the 3 affected scopes, allow bg refresh to finish, verify v2!
  await read();
  await read("?sport_type=football&city=Cairo");
  await read("?sport_type=padel&city=Giza");
  await sleep(600);

  assert.equal((await read()).data.venues[0].id, 99, "default must refresh to v2 (99)");
  assert.equal((await read("?sport_type=football&city=Cairo")).data.venues[0].id, 52, "old scope football:cairo must refresh to v2 (52)");
  assert.equal((await read("?sport_type=padel&city=Giza")).data.venues[0].id, 72, "new scope padel:giza must refresh to v2 (72)");

  // Unaffected sibling MUST STAY WARM (still v1=81, still 1 upstream call!)
  assert.equal((await read("?sport_type=padel&city=Alexandria")).data.venues[0].id, 81, "Sibling padel:alexandria MUST stay warm at v1 (81)");
  assert.equal(a42Counts.get("padel:alexandria"), 1, "Sibling padel:alexandria MUST have 0 extra upstream calls");

  console.log(
    "D33_REAL_TAG_INVALIDATION_PASS",
    JSON.stringify({
      attachedTags: ["catalog:public:v1", "catalog:default:v1 | catalog:<sport>:<city>:v1"],
      unusedEntityTagsInUnstableCache: ["venue:<id>", "pitch:<id>"],
      upstreamCalls: Object.fromEntries(a42Counts),
    })
  );
} finally {
  if (nextProc) nextProc.kill("SIGTERM");
  stub.close();
  // Clean up temp harness directory safely (ignore transient Windows lock)
  try {
    fs.rmSync(TMP_ROOT, { recursive: true, force: true });
  } catch {}
}