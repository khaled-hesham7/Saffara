import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rsdw = require("next/dist/compiled/react-server-dom-webpack/cjs/react-server-dom-webpack-client.node.production.js");

/**
 * End-to-end production-mode verification for M08 + Laravel 2eaaed5 compatibility.
 * Uses an isolated loopback stub implementing A01, A02, A04 (requiring `account` ability!),
 * A05, and A06 (`subscription:checkout`) — never calls live Laravel or A07.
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
const SECRET_TOKEN_OWNER_BILLING = "sanctum-checkout-owner-NEVER-LEAK";
const SECRET_TOKEN_STAFF_BILLING = "sanctum-checkout-staff-NEVER-LEAK";
const SECRET_TOKEN_REG = "sanctum-live-reg-player-NEVER-LEAK";

const counts = { a01: 0, a02: 0, a04: 0, a05: 0, a06: 0, profile: 0, a07: 0 };
let failLogout = false;
let expireTokens = false;
let activateOwnerVenue = false;
let mismatchA06Tenant = false;

const stub = http.createServer((req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  res.setHeader("Content-Type", "application/json");
  let rawBody = "";
  req.on("data", (d) => { rawBody += d.toString("utf8"); });
  req.on("end", () => {
    const auth = req.headers.authorization || "";
    const parsed = rawBody ? JSON.parse(rawBody) : {};

    if (url.pathname.startsWith("/api/v1/profile")) {
      counts.profile += 1;
      res.writeHead(403);
      res.end(JSON.stringify({ message: "Forbidden" }));
      return;
    }
    if (url.pathname === "/api/v1/partner/subscription/pay") {
      counts.a07 += 1;
      res.writeHead(500);
      res.end(JSON.stringify({ message: "A07 must remain disconnected!" }));
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/v1/auth/login") {
      counts.a01 += 1;
      const tokenExp = new Date(Date.now() + 29 * 60_000).toISOString();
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
            // Legitimate inactive tenant_owner awaiting_payment with UserResource roles[]
            user: { id: 102, name: "Stub Billing Owner", status: "inactive", roles: ["tenant_owner"] },
            token: SECRET_TOKEN_OWNER_BILLING,
            token_expires_at: tokenExp,
            redirect_url: "/partner/subscription/checkout",
            subscription: {
              can_pay: true,
              price: "2500.00",
              billing_period: "monthly",
              subscription_period_days: 30,
              currency: "EGP",
              country_code: "EG",
              timezone: "Africa/Cairo",
              expires_at: null,
            },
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
          message: "Read-only billing",
          data: {
            user: { id: 103, name: "Stub Delegated Staff", status: "active", roles: ["tenant_staff"] },
            token: SECRET_TOKEN_STAFF_BILLING,
            token_expires_at: tokenExp,
            redirect_url: "/partner/subscription/checkout",
            subscription: {
              can_pay: false,
              price: "1500.00",
              billing_period: "monthly",
              currency: "EGP",
              expires_at: "2026-11-30",
            },
            tenant: { id: 51, name: "Stub Suspended Arena", status: "suspended" },
          },
        }));
        return;
      }
      if (parsed.login === "staff-denied@stub.test") {
        res.writeHead(403);
        res.end(JSON.stringify({
          success: false,
          status: "suspended",
          message: "The venue subscription is not active. Please contact the venue owner.",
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

    // Laravel 2eaaed5: A04 requires `account` ability! Checkout tokens ALWAYS receive 403 here!
    if (req.method === "GET" && url.pathname === "/api/v1/auth/me") {
      counts.a04 += 1;
      if (
        auth === `Bearer ${SECRET_TOKEN_OWNER_BILLING}` ||
        auth === `Bearer ${SECRET_TOKEN_STAFF_BILLING}`
      ) {
        res.writeHead(403);
        res.end(JSON.stringify({ message: "Invalid ability provided." }));
        return;
      }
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
      if (auth === "Bearer tok-contra-NEVER-ISSUE") {
        res.writeHead(200);
        res.end(JSON.stringify({
          success: true,
          data: {
            id: 105, name: "Contradictory User", email: "c@stub.test", phone: "01005", status: "active",
            roles: ["super_admin"], permissions: [],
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

    // Laravel 2eaaed5: A06 allows `subscription:checkout` tokens (omits actor identity!)
    if (req.method === "GET" && url.pathname === "/api/v1/partner/subscription") {
      counts.a06 += 1;
      if (expireTokens) {
        res.writeHead(401);
        res.end(JSON.stringify({ message: "Unauthenticated." }));
        return;
      }
      if (auth === `Bearer ${SECRET_TOKEN_OWNER_BILLING}`) {
        res.writeHead(200);
        res.end(JSON.stringify({
          success: true,
          data: {
            can_pay: true,
            status: activateOwnerVenue ? "active" : "awaiting_payment",
            currency: "EGP",
            country_code: "EG",
            timezone: "Africa/Cairo",
            subscription_period_days: 30,
            subscription_price: "2500.00",
            tenant: {
              id: mismatchA06Tenant ? 999 : 50,
              name: "Stub Billing Arena",
              status: activateOwnerVenue ? "active" : "awaiting_payment",
            },
          },
        }));
        return;
      }
      if (auth === `Bearer ${SECRET_TOKEN_STAFF_BILLING}`) {
        res.writeHead(200);
        res.end(JSON.stringify({
          success: true,
          data: {
            can_pay: false,
            status: "suspended",
            currency: "EGP",
            country_code: "EG",
            timezone: "Africa/Cairo",
            subscription_price: "1500.00",
            tenant: { id: 51, name: "Stub Suspended Arena", status: "suspended" },
          },
        }));
        return;
      }
      res.writeHead(403);
      res.end(JSON.stringify({ message: "Forbidden" }));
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
  return typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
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

  // 2. Player login -> sealed HttpOnly `account` cookie, zero raw token leak, immediate A04 verification
  const pLogin = await callAction(LOGIN_ID, "/en/login", { login: "player@stub.test", password: "pw", locale: "en", returnTo: "//evil.example/x" });
  assert.equal(pLogin.json.ok, true);
  assert.equal(pLogin.json.destination.href, "/en/explore");
  assert.equal(pLogin.text.includes(SECRET_TOKEN_PLAYER), false);
  const playerCookie = pLogin.setCookies.find((c) => c.startsWith("suffara_session="));
  assert.ok(playerCookie && /HttpOnly/i.test(playerCookie) && /SameSite=lax/i.test(playerCookie));
  const cookieHeader = playerCookie.split(";")[0];

  // 3. Authenticated public pages consistently show Account
  for (const p of ["/en/login", "/en/explore", "/en", "/en/for-venues", "/en/for-venues/apply"]) {
    const html = await (await fetch(`${origin}${p}`, { headers: { cookie: cookieHeader } })).text();
    assert.equal(html.includes(SECRET_TOKEN_PLAYER), false);
    assert.equal(/Account</i.test(html), true, `Expected Account header on ${p}`);
  }

  // 3b. Contradictory A01 grant role ("player") vs A04 role ("super_admin") -> fails closed with NO cookie!
  const contra = await callAction(LOGIN_ID, "/en/login", { login: "contradictory@stub.test", password: "pw", locale: "en" });
  assert.equal(contra.json.ok, false);
  assert.equal(contra.json.outcome, "contradictory_identity");

  // 4. Restricted owner checkout grant (2eaaed5): MUST use A06, issue ZERO A04 calls, withhold billing amounts!
  const a04BeforeCheckout = counts.a04;
  const oLogin = await callAction(LOGIN_ID, "/en/login", { login: "owner-billing@stub.test", password: "pw", locale: "en" }, { cookie: cookieHeader });
  assert.equal(oLogin.json.ok, true);
  assert.equal(oLogin.json.destination.kind, "restricted_subscription_checkout");
  assert.equal(oLogin.json.destination.identityVerified, false);
  assert.equal(oLogin.text.includes("2500"), false, "Unverified checkout actor must NOT receive billing price!");
  assert.equal(counts.a04, a04BeforeCheckout, "Restricted checkout login MUST NOT call A04!");
  const ownerCookieHeader = oLogin.setCookies.find((c) => c.startsWith("suffara_session=")).split(";")[0];

  // 4b. Direct reload with checkout cookie -> STILL zero A04 calls, NO billing price, header says Sign in (NOT Account!)
  const ownerHtml = await (await fetch(`${origin}/en/login`, { headers: { cookie: ownerCookieHeader } })).text();
  assert.equal(counts.a04, a04BeforeCheckout, "Restricted checkout SSR reload MUST NOT call A04!");
  assert.equal(ownerHtml.includes("2500"), false, "Billing amount MUST stay hidden on SSR reload!");
  assert.equal(/Restricted subscription access/i.test(ownerHtml), true);
  assert.equal(/Account</i.test(ownerHtml), false, "Checkout session must NEVER display Account header!");

  // 4c. A06 reports venue activated -> MUST require fresh login (never auto-promote to full account!)
  activateOwnerVenue = true;
  const activatedHtml = await (await fetch(`${origin}/en/login`, { headers: { cookie: ownerCookieHeader } })).text();
  assert.equal(/Venue activated/i.test(activatedHtml), true);
  const activatedHeader = (activatedHtml.match(/<header[\s\S]*?<\/header>/i) || [""])[0];
  assert.equal(/>Account</i.test(activatedHeader), false, "Activated checkout session must NOT show Account in header!");
  activateOwnerVenue = false;

  // 4d. A06 tenant mismatch -> denied safely
  mismatchA06Tenant = true;
  const mismatchHtml = await (await fetch(`${origin}/en/login`, { headers: { cookie: ownerCookieHeader } })).text();
  assert.equal(/Could not verify subscription access/i.test(mismatchHtml), true);
  mismatchA06Tenant = false;

  // 5. Delegated staff billing restriction -> contact owner guidance, ZERO A04 calls, NO billing amount!
  const sLogin = await callAction(LOGIN_ID, "/en/login", { login: "staff-billing@stub.test", password: "pw", locale: "en" });
  assert.equal(sLogin.json.ok, true);
  assert.equal(sLogin.json.destination.kind, "staff_contact_owner");
  assert.equal(sLogin.text.includes("1500"), false, "Staff must NEVER receive billing amount!");
  assert.equal(counts.a04, a04BeforeCheckout, "Restricted staff checkout MUST NOT call A04!");

  // 5b. Generic/ordinary staff 403 -> NO session cookie created!
  const sDenied = await callAction(LOGIN_ID, "/en/login", { login: "staff-denied@stub.test", password: "pw", locale: "en" });
  assert.equal(sDenied.json.ok, false);
  assert.equal(sDenied.setCookies.some((c) => c.startsWith("suffara_session=") && !c.includes("Max-Age=0")), false);

  // 6. Player registration (A02) -> immediate A04 verification
  const reg = await callAction(REGISTER_ID, "/en/register", { name: "New Stub Player", phone: "01001234567", email: "new@stub.test", password: "StrongPassword9!", locale: "en" });
  assert.equal(reg.json.ok, true);
  assert.equal(reg.json.identity.id, 104);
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
  assert.ok(out.setCookies.some((c) => c.includes("Max-Age=0")));

  // 9. ZERO profile or A07 calls!
  assert.equal(counts.profile, 0, "Checkout/auth flow must NEVER hit /api/v1/profile!");
  assert.equal(counts.a07, 0, "A07 must remain strictly disconnected!");

  console.log("M08_2EAAED5_LIVE_AUTH_VERIFY_PASS", JSON.stringify(counts));
} finally {
  nextProc.kill("SIGTERM");
  stub.close();
}
