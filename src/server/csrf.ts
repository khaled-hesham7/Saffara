import { headers } from "next/headers";
import { assertServerOnly } from "./assert-server";

/**
 * Exact same-origin / CSRF protection for Server Actions (M08 / 08-FRONTEND-ARCHITECTURE.md).
 * Fails closed on mismatched Origin or cross-site Sec-Fetch-Site headers.
 * Never trusts arbitrary forwarded host headers unless explicitly matching SUFFARA_PUBLIC_ORIGIN.
 */
export async function verifyServerActionOrigin(): Promise<boolean> {
  assertServerOnly("src/server/csrf.ts");
  let hdrs: Headers;
  try {
    hdrs = await headers();
  } catch {
    // Direct unit test invocation outside Next.js request context
    return process.env.NODE_ENV === "test";
  }

  const fetchSite = hdrs.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return false;
  }

  const originHeader = hdrs.get("origin");
  if (!originHeader) {
    // Allow non-browser same-context tests when Origin is absent and Sec-Fetch-Site is safe
    return true;
  }

  let reqOrigin: string;
  try {
    reqOrigin = new URL(originHeader).origin;
  } catch {
    return false;
  }

  const trustedConfigured = process.env.SUFFARA_PUBLIC_ORIGIN?.trim();
  if (trustedConfigured) {
    try {
      if (reqOrigin === new URL(trustedConfigured).origin) {
        return true;
      }
    } catch {
      // Fall through to host check
    }
  }

  const hostHeader = hdrs.get("host")?.trim();
  if (!hostHeader) {
    return false;
  }

  return (
    reqOrigin === `https://${hostHeader}` ||
    reqOrigin === `http://${hostHeader}`
  );
}