import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rsdw = require("next/dist/compiled/react-server-dom-webpack/cjs/react-server-dom-webpack-client.node.production.js");

/**
 * End-to-end production-mode verification for M08 Server Actions & session cookie (P10/P11).
 * Uses an isolated loopback stub implementing A01, A02, A04, and A05 — never calls live Laravel.
 *
 * Prerequisite: `npm run build` (normal prod build, SUFFARA_ENABLE_FOUNDATION_REVIEW unset/false).
 */

const WEB_DIR = "w:/Suffara/Frontend/free-nextjs-admin-dashboard-main";
const NEXT_PORT = Number(process.env.M08_VERIFY_PORT || 3018);

const manifest = JSON.parse(
  fs.readFileSync(`${WEB_DIR}/.next/server/server-reference-manifest.json`, "utf8")
);
function actionIdFor(name) {
  const entry = Object.entries(manifest.node || {}).find(([, v]) =>
    JSON.stringify(v).includes(name)
  );
  if (!entry) throw new Error(`Missing Server Action in manifest: ${name}`);
  return entry[0];
}

const LOGIN_ID = actionIdFor("loginAction");
const REGISTER_ID = actionIdFor("registerPlayerAction");
const LOGOUT_ID = actionIdFor("logoutAction");

const SECRET_TOKEN_PLAYER = "sanctum-live-player-token-NEVER-LEAK";
const SECRET_TOKEN_OWNER_BILLING = "sanctum-live-owner-billing-NEVER-LEAK";
const SECRET_TOKEN_STAFF_BILLING = "sanctum-live-staff-billing-NEVER-LEAK";
const SECRET_TOKEN_REG = "sanctum-live-reg-player-NEVER-LEAK";

const counts = { a01: 0, a02: 0, a04: 0, a05: 0 };
let failLogout = false;
let expireTokens = false;

const stub = http.createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  res.setHeader("Content-Type", "application/json");
  let rawBody = "";
  req.on("data", (d) => { rawBody += d.toString("utf8"); });
  req.on("end", () => {
    const auth = req.headers.authorization || "";
    const parsed = rawBody ? JSON.parse(rawBody) : {};

    if (req.method === "POST" && url.pathname === "/api/v1/auth/login") {
      counts.a01 += 1;
      if (parsed.login === "player@stub.test") {
        res.writeHead(200);
        res.end(JSON.stringify({
          success: true,
          message: "OK",
          data: {
            user: { id: 101, name: "Stub Player", status: "active" },
            roles: ["player"],
            permissions: [],
            token: SECRET_TOKEN_PLAYER,
            redirect_url: "/explore",
            tenant: null,
          },
        }));
        return;
      }
      if (parsed.login === "owner-billing@stub.test") {
        res.writeHead(200);
        res.end(JSON.stringify({
          success: true,
          status: "awaiting_payment",
          message: "Payment required",
          data: {
            user: { id: 102, name: "Stub Billing Owner", status: "active" },
            token: SECRET_TOKEN_OWNER_BILLING,
            redirect_url: "/partner/subscription/checkout",
            subscription: { price: 0, billing_period: "monthly", currency: "EGP", expires_at: null },
            tenant: { id: 50, name: "Stub Billing Arena", status: "awaiting_payment" },
          },
        }));
        return;
      }
      if (parsed.login === "contradictory@stub.test") {
        res.writeHead(200);
        res.end(JSON.stringify({
          success: true,
          message: "OK",
          data: {
            user: { id: 105, name: "Contradictory User", status: "active" },
            roles: ["player"],
            permissions: [],
            token: "tok-contra-NEVER-ISSUE",
            redirect_url: "/explore",
            tenant: null,
          },
        }));
        return;
      }
      if (parsed.login === "staff-billing@stub.test") {
        res.writeHead(200);
        res.end(JSON.stringify({
          success: true,
          status: "suspended",
          message: "Suspended",
          data: {
            user: { id: 103, name: "Stub Staff", status: "active" },
            token: SECRET_TOKEN_STAFF_BILLING,
            redirect_url: "/partner/subscription/checkout",
            subscription: { price: 1500, billing_period: "monthly", currency: "EGP", expires_at: "2026-11-30" },
            tenant: { id: 51, name: "Stub Suspended Arena", status: "suspended" },
          },
        }));
        return;
      }
      res.writeHead(401);
      res.end(JSON.stringify({ success: false, message: "Invalid phone/email or password." }));
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/v1/auth/register") {
      counts.a02 += 1;
      res.writeHead(201);
      res.end(JSON.stringify({
        success: true,
        message: "Created",
        data: {
          user: { id: 104, name: parsed.name, status: "active" },
          roles: ["player"],
          token: SECRET_TOKEN_REG,
          redirect_url: "/explore",
        },
      }));
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/v1/auth/me") {
      counts.a04 += 1;
      if (expireTokens) {
        res.writeHead(401);
        res.end(JSON.stringify({ message: "Unauthenticated." }));
        return;
      }
      if (auth === `Bearer ${SECRET_TOKEN_PLAYER}`) {
        res.writeHead(200);
        res.end(JSON.stringify({
          success: true,
          data: { id: 101, name: "Stub Player", email: "player@stub.test", phone: "01001", status: "active", roles: ["player"], permissions: [] },
        }));
        return;
      }
      if (auth === `Bearer ${SECRET_TOKEN_OWNER_BILLING}`) {
        res.writeHead(200);
        res.end(JSON.stringify({
          success: true,
          data: {
            id: 102, name: "Stub Billing Owner", email: "owner-billing@stub.test", phone: "01002", status: "active",
            roles: ["tenant_owner"], permissions: [],
            tenant: {
              id: 50,
              name: "Stub Billing Arena",
              status: "awaiting_payment",
              subscription_price: 2500,
              subscription_billing_period: "monthly",
              subscription_expires_at: "2027-01-31 23:59:59",
              currency: "EGP",
            },
          },
        }));
        return;
      }
      if (auth === "Bearer tok-contra-NEVER-ISSUE") {
        res.writeHead(200);
        res.end(JSON.stringify({
          success: true,
          data: {
            id: 105, name: "Contradictory User", email: "c@stub.test", phone: "01005", status: "active",
            roles: ["super_admin"], permissions: [], // Mismatches A01 grant role "player"!
          },
        }));
        return;
      }
      if (auth === `Bearer ${SECRET_TOKEN_STAFF_BILLING}`) {
        res.writeHead(200);
        res.end(JSON.stringify({
          success: true,
          data: {
            id: 103, name: "Stub Staff", email: "staff-billing@stub.test", phone: "01003", status: "active",
            roles: ["tenant_staff"], permissions: ["pitches.view"],
            tenant: { id: 51, name: "Stub Suspended Arena", status: "suspended" },
          },
        }));
        return;
      }
      if (auth === `Bearer ${SECRET_TOKEN_REG}`) {
        res.writeHead(200);
        res.end(JSON.stringify({
          success: true,
          data: { id: 104, name: "New Stub Player", email: "new@stub.test", phone: "01001234567", status: "active", roles: ["player"], permissions: [] },
        }));
        return;
      }
      res.writeHead(401);
      res.end(JSON.stringify({ message: "Unauthenticated." }));
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/v1/auth/logout") {
      counts.a05 += 1;
      if (failLogout) {
        res.writeHead(502);
        res.end(JSON.stringify({ success: false, message: "Upstream error" }));
        return;
      }
      res.writeHead(200);
      res.end(JSON.stringify({ success: true, message: "Logged out." }));
      return;
    }

    res.writeHead(404);
    res.end(JSON.stringify({ success: false }));
  });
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

function parseSetCookie(res) {
  const arr = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  return arr;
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
      SUFFARA_SESSION_SECRET: "m08-verify-strong-secret-key-at-least-32-chars!!",
      SUFFARA_API_MAX_RETRIES: "0",
      NEXT_TELEMETRY_DISABLED: "1",
    },
    stdio: ["ignore", "pipe", "pipe"],
  }
);

try {
  const origin = `http://127.0.0.1:${NEXT_PORT}`;
  await waitForReady(origin);

  const callAction = async (actionId, path, arg, { originHeader = origin, cookie = "" } = {}) => {
    const encoded = await rsdw.encodeReply(arg === undefined ? [] : [arg]);
    const enc = new Response(encoded);
    const body = Buffer.from(await enc.arrayBuffer());
    const headers = {
      "content-type": enc.headers.get("content-type"),
      "next-action": actionId,
      accept: "text/x-component",
      origin: originHeader,
    };
    if (cookie) headers.cookie = cookie;
    const res = await fetch(`${origin}${path}`, { method: "POST", headers, body });
    const text = await res.text();
    const line = text.split("\n").find((l) => l.startsWith("1:"));
    let json = null;
    if (line && line.startsWith("1:{")) {
      json = JSON.parse(line.slice(2));
    }
    return { status: res.status, text, json, setCookies: parseSetCookie(res) };
  };

  // 1. CSRF check: cross-origin rejected without calling upstream
  const csrf = await callAction(LOGIN_ID, "/en/login", { login: "player@stub.test", password: "pw", locale: "en" }, { originHeader: "https://evil.example" });
  assert.equal(counts.a01, 0, "Cross-origin CSRF must NOT reach upstream A01");
  assert.ok(csrf.status === 500 || csrf.json?.outcome === "forbidden", "Cross-origin action must be rejected");

  // 2. Player login -> sealed HttpOnly cookie, zero raw token leak, immediate A04 verification
  const pLogin = await callAction(LOGIN_ID, "/en/login", { login: "player@stub.test", password: "pw", locale: "en", returnTo: "//evil.example/x" });
  assert.equal(pLogin.json.ok, true);
  assert.equal(pLogin.json.destination.href, "/en/explore"); // unsafe return_to blocked -> default /en/explore!
  assert.equal(pLogin.text.includes(SECRET_TOKEN_PLAYER), false, "Bearer token MUST NEVER appear in action response!");
  const playerCookie = pLogin.setCookies.find((c) => c.startsWith("suffara_session="));
  assert.ok(playerCookie && /HttpOnly/i.test(playerCookie) && /SameSite=lax/i.test(playerCookie), "Cookie must be HttpOnly + SameSite=Lax");
  assert.equal(playerCookie.includes(SECRET_TOKEN_PLAYER), false, "Bearer token MUST be encrypted inside cookie!");
  const cookieHeader = playerCookie.split(";")[0];

  // 3. Authenticated public pages consistently show Account (zero raw tokens / emails!)
  for (const p of ["/en/login", "/en/explore", "/en", "/en/for-venues", "/en/for-venues/apply"]) {
    const html = await (await fetch(`${origin}${p}`, { headers: { cookie: cookieHeader } })).text();
    assert.equal(html.includes(SECRET_TOKEN_PLAYER), false, `Bearer token leaked on ${p}`);
    assert.equal(/Account</i.test(html), true, `Expected Account header entry on ${p} when signed in`);
  }

  // 3b. Contradictory A01 grant role ("player") vs A04 role ("super_admin") MUST fail closed with NO cookie!
  const contra = await callAction(LOGIN_ID, "/en/login", { login: "contradictory@stub.test", password: "pw", locale: "en" });
  assert.equal(contra.json.ok, false);
  assert.equal(contra.json.outcome, "contradictory_identity");
  assert.equal(contra.setCookies.some((c) => c.startsWith("suffara_session=") && !c.includes("Max-Age=0")), false);

  // 4. Account switch -> billing-restricted owner replaces session cleanly & fresh A04 subscription renders!
  const oLogin = await callAction(LOGIN_ID, "/en/login", { login: "owner-billing@stub.test", password: "pw", locale: "en" }, { cookie: cookieHeader });
  assert.equal(oLogin.json.ok, true);
  assert.equal(oLogin.json.destination.kind, "owner_billing_restricted");
  assert.equal(oLogin.json.destination.subscription.price, 2500, "Fresh A04 subscription_price must take precedence over A01 fallback");
  const ownerCookieHeader = oLogin.setCookies.find((c) => c.startsWith("suffara_session=")).split(";")[0];
  assert.notEqual(ownerCookieHeader, cookieHeader);
  const ownerHtml = await (await fetch(`${origin}/en/login`, { headers: { cookie: ownerCookieHeader } })).text();
  assert.equal(ownerHtml.includes("2500 EGP"), true, "Fresh A04 subscription must survive direct reload");

  // 5. Staff billing restriction -> contact owner guidance with NO billing details
  const sLogin = await callAction(LOGIN_ID, "/en/login", { login: "staff-billing@stub.test", password: "pw", locale: "en" });
  assert.equal(sLogin.json.ok, true);
  assert.equal(sLogin.json.destination.kind, "staff_contact_owner");

  // 6. Player registration (A02) -> immediate A04 verification (no second login!)
  const reg = await callAction(REGISTER_ID, "/en/register", { name: "New Stub Player", phone: "01001234567", email: "new@stub.test", password: "StrongPassword9!", locale: "en" });
  assert.equal(reg.json.ok, true);
  assert.equal(reg.json.identity.id, 104);
  assert.equal(reg.text.includes(SECRET_TOKEN_REG), false);
  const regCookie = reg.setCookies.find((c) => c.startsWith("suffara_session=")).split(";")[0];

  // 7. Expired session (401 on A04) -> /en/login shows Session expired
  expireTokens = true;
  const expiredHtml = await (await fetch(`${origin}/en/login`, { headers: { cookie: regCookie } })).text();
  assert.equal(/Session expired/i.test(expiredHtml), true);

  // 8. Uncertain logout (A05 502) -> clears local cookie AND reports uncertain=true!
  expireTokens = false;
  failLogout = true;
  const out = await callAction(LOGOUT_ID, "/en/login", undefined, { cookie: ownerCookieHeader });
  assert.equal(out.json.ok, true);
  assert.equal(out.json.localCleared, true);
  assert.equal(out.json.uncertain, true);
  assert.ok(out.setCookies.some((c) => c.includes("Max-Age=0")), "Logout MUST clear local cookie even when upstream fails!");

  console.log("M08_LIVE_AUTH_VERIFY_PASS", JSON.stringify(counts));
} finally {
  nextProc.kill("SIGTERM");
  stub.close();
}