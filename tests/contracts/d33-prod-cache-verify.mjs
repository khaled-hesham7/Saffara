import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";

/**
 * Reproducible production-mode A42 cache & transition regression harness (D33-FOLLOWUP #1).
 *
 * Uses a dynamically assigned loopback stub port (0) so every run gets a fresh
 * non-secret SHA-256 origin namespace in Next.js fetch cache without touching
 * any production route or adding debug endpoints.
 *
 * Prerequisite: `npm run build` (normal prod build, SUFFARA_ENABLE_FOUNDATION_REVIEW unset/false).
 */

const WEB_DIR = "w:/Suffara/Frontend/free-nextjs-admin-dashboard-main";
const NEXT_PORT = Number(process.env.D33_VERIFY_PORT || 3015);
const STALE_WAIT_MS = 31_500;

const scopeState = new Map(); // key ("default" | "football:cairo" | "padel:giza") -> "v1" | "v2" | "empty" | "fail502"
const counts = { a42: 0, a42ByScope: {}, a43: 0, a44: 0 };
const serverStderr = [];

function makeVenue(id, name, sportType, city) {
  return {
    id,
    name,
    slug: `venue-${id}`,
    city,
    address: "10 Nile St",
    phone: "01009998888", // MUST be stripped from cached public browse response!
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
  if (sport) return `sport:${sport}`;
  if (city) return `city:${city}`;
  return "default";
}

function getState(scopeKey) {
  return scopeState.get(scopeKey) ?? "v1";
}

const SAMPLE_DETAIL = {
  id: 42,
  name: "Stub Court 1",
  description: "Stub detail pitch",
  sport_type: "football",
  court_size: "5x5",
  surface_type: "artificial",
  is_indoor: false,
  online_day_price: 0,
  online_night_price: 420,
  night_start_at: "17:00",
  opening_time: "18:00",
  closing_time: "03:00",
  slot_duration_minutes: 60,
  amenities: ["lighting"],
  images: [],
  videos: [],
  distance_km: null,
  venue: {
    id: 42,
    name: "Stub Arena",
    city: "Cairo",
    address: "10 Nile St",
    phone: "01009998888",
    description: null,
    logo_url: null,
    latitude: null,
    longitude: null,
  },
};

const stub = http.createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  res.setHeader("Content-Type", "application/json");

  if (url.pathname === "/api/v1/player/explore") {
    const scopeKey = keyForExplore(url);
    counts.a42 += 1;
    counts.a42ByScope[scopeKey] = (counts.a42ByScope[scopeKey] || 0) + 1;

    const st = getState(scopeKey);
    if (st === "fail502") {
      res.writeHead(502);
      res.end(JSON.stringify({ success: false, message: "Stub upstream failure" }));
      return;
    }

    let list = [];
    if (st === "v1") {
      if (scopeKey === "padel:giza") list = [makeVenue(71, "Giza Padel V1", "padel", "Giza")];
      else if (scopeKey === "football:cairo") list = [makeVenue(51, "Cairo Foot V1", "football", "Cairo")];
      else list = [makeVenue(42, "Default Arena V1", "football", "Cairo")];
    } else if (st === "v2") {
      if (scopeKey === "padel:giza") list = [makeVenue(72, "Giza Padel V2", "padel", "Giza")];
      else if (scopeKey === "football:cairo") list = [makeVenue(52, "Cairo Foot V2", "football", "Cairo")];
      else list = [makeVenue(99, "Default Arena V2", "football", "Cairo")];
    }

    res.writeHead(200);
    res.end(
      JSON.stringify({
        success: true,
        data: list,
        meta: {
          pagination: {
            current_page: Number(url.searchParams.get("page") || 1),
            per_page: 15,
            total: list.length,
            last_page: list.length > 0 ? 2 : 1,
          },
          applied_filters: {
            has_coordinates: false,
            sport_type: url.searchParams.get("sport_type"),
            city: url.searchParams.get("city"),
            date: null,
            time: null,
            time_from: null,
            time_to: null,
            sort: url.searchParams.get("sort"),
          },
        },
      })
    );
    return;
  }

  if (url.pathname === "/api/v1/player/pitches/42") {
    counts.a43 += 1;
    res.writeHead(200);
    res.end(JSON.stringify({ success: true, data: SAMPLE_DETAIL }));
    return;
  }

  if (url.pathname.endsWith("/available-slots")) {
    counts.a44 += 1;
    res.writeHead(200);
    res.end(
      JSON.stringify({
        success: true,
        data: {
          pitch: { id: 42, name: "Stub Court 1" },
          date: url.searchParams.get("date"),
          available_count: 0,
          slots: [],
        },
      })
    );
    return;
  }

  res.writeHead(404);
  res.end(JSON.stringify({ success: false }));
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForReady(origin) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const r = await fetch(`${origin}/for-venues`);
      if (r.status === 200) return;
    } catch {}
    await sleep(250);
  }
  throw new Error("Next.js server failed to start");
}

await new Promise((resolve) => stub.listen(0, "127.0.0.1", resolve));
const stubPort = stub.address().port;

const nextProc = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(NEXT_PORT)],
  {
    cwd: WEB_DIR,
    env: {
      ...process.env,
      SUFFARA_API_ORIGIN: `http://127.0.0.1:${stubPort}`,
      SUFFARA_ALLOW_INSECURE_LOCAL_API: "true",
      SUFFARA_ENABLE_FOUNDATION_REVIEW: "false",
      SUFFARA_API_MAX_RETRIES: "0",
      NEXT_TELEMETRY_DISABLED: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  }
);
nextProc.stderr.on("data", (chunk) => serverStderr.push(chunk.toString("utf8")));

try {
  const origin = `http://127.0.0.1:${NEXT_PORT}`;
  await waitForReady(origin);

  // 1. Cold load /explore -> default v1 (venue 42) cached
  scopeState.set("default", "v1");
  const r1 = await fetch(`${origin}/explore`);
  assert.equal(r1.status, 200);
  assert.equal(counts.a42ByScope.default, 1, "Cold /explore must call upstream once");

  // 2. Warm cross-locale hits (/en/explore + /api/discovery/explore)
  const r2 = await fetch(`${origin}/en/explore`);
  assert.equal(r2.status, 200);
  const r3 = await fetch(`${origin}/api/discovery/explore`);
  const j3 = await r3.json();
  assert.equal(r3.status, 200);
  assert.equal(j3.data.venues[0].id, 42);
  assert.equal(j3.data.venues[0].phone, null, "Phone MUST be stripped from cached card");
  assert.equal(j3.data.venues[0].distanceKm, null, "Distance MUST be stripped from cached card");
  assert.equal(j3.data.venues[0].startingPrice, 0, "Zero price MUST survive cache");
  assert.equal(counts.a42ByScope.default, 1, "Warm cross-locale hits must reuse cache");

  // 3. Prime curated scopes: football:cairo (v1, id=51) & sibling padel:giza (empty -> v1)
  scopeState.set("football:cairo", "v1");
  const fc1 = await (await fetch(`${origin}/api/discovery/explore?sport_type=football&city=Cairo`)).json();
  assert.equal(fc1.data.venues[0].id, 51);
  assert.equal(counts.a42ByScope["football:cairo"], 1);
  const fcWarm = await (await fetch(`${origin}/api/discovery/explore?sport_type=football&city=Cairo`)).json();
  assert.equal(fcWarm.data.venues[0].id, 51);
  assert.equal(counts.a42ByScope["football:cairo"], 1, "Curated scope must hit cache");

  // 4. Cold empty -> nonempty (padel:giza)
  scopeState.set("padel:giza", "empty");
  const pgEmpty = await (await fetch(`${origin}/api/discovery/explore?sport_type=padel&city=Giza`)).json();
  assert.equal(pgEmpty.data.venues.length, 0);
  assert.equal(counts.a42ByScope["padel:giza"], 1);

  scopeState.set("padel:giza", "v1");
  const pgFound = await (await fetch(`${origin}/api/discovery/explore?sport_type=padel&city=Giza`)).json();
  assert.equal(pgFound.data.venues[0].id, 71, "Cold empty must NOT prevent immediate discovery of new inventory");
  assert.equal(counts.a42ByScope["padel:giza"], 2);

  // 5. Failure -> recovery on a fresh uncached query (?city=Alexandria)
  scopeState.set("city:alexandria", "fail502");
  const failRes = await fetch(`${origin}/api/discovery/explore?city=Alexandria`);
  assert.equal(failRes.status, 502, "Upstream 502 must stay 502 (never empty)");
  scopeState.set("city:alexandria", "v1");
  const recRes = await fetch(`${origin}/api/discovery/explore?city=Alexandria`);
  assert.equal(recRes.status, 200);
  assert.equal((await recRes.json()).data.venues.length, 1);

  // 6. Wait 31.5s to expire default + football:cairo, then test nonempty -> empty -> new inventory!
  scopeState.set("default", "empty");
  scopeState.set("football:cairo", "v2"); // control: updated nonempty scope refreshes to v2
  console.log("WAITING_FOR_TTL_MS", STALE_WAIT_MS);
  await sleep(STALE_WAIT_MS);

  // Trigger stale-while-revalidate on default (first response may be stale v1)
  const bg1 = await (await fetch(`${origin}/api/discovery/explore`)).json();
  assert.ok(bg1.ok);
  // Give Next.js background revalidation a moment to finish
  await sleep(800);

  // Subsequent ordinary reads MUST stop showing removed venue 42!
  const afterEmpty1 = await (await fetch(`${origin}/api/discovery/explore`)).json();
  assert.equal(afterEmpty1.ok, true);
  assert.equal(
    afterEmpty1.data.venues.length,
    0,
    `Expected removed venue 42 to be cleared after empty refresh, got ${JSON.stringify(afterEmpty1.data.venues.map((v) => v.id))}`
  );
  const afterEmpty2 = await (await fetch(`${origin}/api/discovery/explore`)).json();
  assert.equal(afterEmpty2.data.venues.length, 0, "Second read after empty refresh must stay empty");

  // Confirm ZERO framework 'revalidating cache with key' errors were logged for valid empty refresh!
  const stderrAll = serverStderr.join("");
  assert.equal(
    /revalidating cache with key/i.test(stderrAll),
    false,
    `Valid empty refresh must NOT emit framework revalidation errors:\n${stderrAll}`
  );

  // Now publish NEW inventory v2 (id=99) -> next ordinary read MUST discover it immediately!
  scopeState.set("default", "v2");
  const afterNew = await (await fetch(`${origin}/api/discovery/explore`)).json();
  assert.equal(afterNew.ok, true);
  assert.equal(
    afterNew.data.venues[0]?.id,
    99,
    "Next ordinary read after empty refresh must discover new inventory (id=99) immediately"
  );

  // Control: curated football:cairo (v1 -> v2) refreshed cleanly!
  await fetch(`${origin}/api/discovery/explore?sport_type=football&city=Cairo`);
  await sleep(800);
  const fcRefreshed = await (await fetch(`${origin}/api/discovery/explore?sport_type=football&city=Cairo`)).json();
  assert.equal(fcRefreshed.data.venues[0]?.id, 52, "Control nonempty update on football:cairo must refresh to id=52");

  // 7. S03 & S04 React.cache dedup checks
  const beforeS03 = counts.a42;
  assert.equal((await fetch(`${origin}/sports/football/cairo`)).status, 200);
  assert.equal(counts.a42, beforeS03 + 1, "S03 metadata + page must share 1 A42 call");
  assert.equal((await fetch(`${origin}/pitches/42`)).status, 200);
  assert.equal(counts.a43, 1, "S04 metadata + page must share 1 A43 call");

  console.log("D33_FOLLOWUP_PROD_CACHE_PASS", JSON.stringify(counts));
} finally {
  nextProc.kill("SIGTERM");
  stub.close();
}