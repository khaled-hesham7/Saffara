import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";

/**
 * Real HTTP multipart round-trip verification for A03 budget enforcement (D33-FOLLOWUP #2).
 * Uses an isolated loopback A03 stub (never calls live Laravel or logs form values).
 *
 * Prerequisite: `npm run build` (normal prod build).
 */

const WEB_DIR = "w:/Suffara/Frontend/free-nextjs-admin-dashboard-main";
const NEXT_PORT = Number(process.env.D33_A03_PORT || 3017);

// Minimal valid 1x1 PNG header padded safely to any requested length
const PNG_HEADER = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41,
  0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
  0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d,
  0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
]);

function makePngOfSize(targetBytes) {
  const buf = new Uint8Array(targetBytes);
  buf.set(PNG_HEADER.subarray(0, Math.min(PNG_HEADER.length, targetBytes)), 0);
  return buf;
}

function makeBaseFormData(logoBytes, description) {
  const fd = new FormData();
  fd.set("owner_name", "Stub Owner");
  fd.set("owner_phone", "01001234567");
  fd.set("owner_email", "stub-owner@example.test");
  fd.set("owner_password", "StubSecret99!");
  fd.set("name", "Stub Arena");
  fd.set("city", "Cairo");
  fd.set("address", "10 Sample Street");
  fd.set("phone", "01209876543");
  if (description) {
    fd.set("description", description);
  }
  if (logoBytes) {
    fd.set("logo", new File([logoBytes], "logo.png", { type: "image/png" }));
  }
  return fd;
}

let a03Calls = 0;
const stub = http.createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  res.setHeader("Content-Type", "application/json");
  if (req.method === "POST" && url.pathname === "/api/v1/auth/tenant/register") {
    let bytes = 0;
    req.on("data", (chunk) => { bytes += chunk.byteLength; });
    req.on("end", () => {
      a03Calls += 1;
      res.writeHead(201);
      res.end(
        JSON.stringify({
          success: true,
          message: "Application submitted.",
          data: {
            tenant: {
              id: 9101,
              name: "Stub Arena",
              slug: "stub-arena",
              company_name: null,
              logo: null,
              phone: "01209876543",
              city: "Cairo",
              address: "10 Sample Street",
              description: null,
              status: "pending",
              preferred_plan: null,
              owner: { id: 9501, name: "Stub Owner", status: "inactive" },
              created_at: "2026-12-27 21:00:00",
            },
          },
          _received_bytes: bytes,
        })
      );
    });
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

try {
  const origin = `http://127.0.0.1:${NEXT_PORT}`;
  await waitForReady(origin);

  const report = [];
  const sendPost = async (label, fd, { chunked = false } = {}) => {
    const encoded = new Response(fd);
    const contentType = encoded.headers.get("content-type") ?? "";
    const bodyBytes = Buffer.from(await encoded.arrayBuffer());
    const before = a03Calls;

    let res;
    if (chunked) {
      // Send over raw HTTP with Transfer-Encoding: chunked (no Content-Length header!)
      res = await new Promise((resolve, reject) => {
        const req = http.request(
          {
            hostname: "127.0.0.1",
            port: NEXT_PORT,
            path: "/api/applications/tenant-register",
            method: "POST",
            headers: {
              "content-type": contentType,
              origin,
              "transfer-encoding": "chunked",
            },
          },
          (incoming) => {
            let txt = "";
            incoming.on("data", (d) => { txt += d.toString("utf8"); });
            incoming.on("end", () => resolve({ status: incoming.statusCode, text: txt }));
          }
        );
        req.on("error", reject);
        const half = Math.floor(bodyBytes.byteLength / 2);
        req.write(bodyBytes.subarray(0, half));
        req.write(bodyBytes.subarray(half));
        req.end();
      });
    } else {
      const r = await fetch(`${origin}/api/applications/tenant-register`, {
        method: "POST",
        headers: {
          "content-type": contentType,
          origin,
        },
        body: bodyBytes,
      });
      res = { status: r.status, text: await r.text() };
    }

    const stubDelta = a03Calls - before;
    report.push({ label, wireBytes: bodyBytes.byteLength, status: res.status, stubDelta });
    return { status: res.status, stubDelta };
  };

  // 1. Valid large PNG (3,804,800 bytes) -> 201, 1 stub call
  const c1 = await sendPost("valid_3804800_png", makeBaseFormData(makePngOfSize(3_804_800), null));
  assert.equal(c1.status, 201, `c1 failed: ${JSON.stringify(report)}`);
  assert.equal(c1.stubDelta, 1);

  // 2. Exact 4,000,000-byte PNG boundary -> 201, 1 stub call
  const c2 = await sendPost("exact_4000000_png", makeBaseFormData(makePngOfSize(4_000_000), null));
  assert.equal(c2.status, 201);
  assert.equal(c2.stubDelta, 1);

  // 3. One byte over logo limit (4,000,001 bytes) -> 413/422, 0 stub calls
  const c3 = await sendPost("over_logo_4000001_png", makeBaseFormData(makePngOfSize(4_000_001), null));
  assert.ok(c3.status === 413 || c3.status === 422, `Expected 413/422, got ${c3.status}`);
  assert.equal(c3.stubDelta, 0);

  // 4. Valid 3,804,800 PNG + 710,000 ASCII chars (>4,500,000 aggregate) -> 413, 0 stub calls
  const c4 = await sendPost("over_total_ascii", makeBaseFormData(makePngOfSize(3_804_800), "a".repeat(710_000)));
  assert.equal(c4.status, 413);
  assert.equal(c4.stubDelta, 0);

  // 5. Same over-budget payload sent chunked WITHOUT Content-Length -> 413, 0 stub calls
  const c5 = await sendPost(
    "over_total_ascii_chunked_no_cl",
    makeBaseFormData(makePngOfSize(3_804_800), "a".repeat(710_000)),
    { chunked: true }
  );
  assert.equal(c5.status, 413);
  assert.equal(c5.stubDelta, 0);

  // 6. Valid 3,804,800 PNG + 400,000 Arabic chars (~800,000 UTF-8 bytes) -> 413, 0 stub calls
  const c6 = await sendPost("over_total_utf8_ar", makeBaseFormData(makePngOfSize(3_804_800), "م".repeat(400_000)));
  assert.equal(c6.status, 413);
  assert.equal(c6.stubDelta, 0);

  console.log("D33_A03_MULTIPART_PASS", JSON.stringify({ totalStubCalls: a03Calls, cases: report }));
} finally {
  nextProc.kill("SIGTERM");
  stub.close();
}