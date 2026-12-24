import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { sanitizePathname } from "./i18n/routing";

/**
 * Canonical /ar redirects and default Arabic afterFiles rewrites are declared
 * in next.config.ts so they execute once in Next.js's deterministic route order
 * without colliding into 308 redirect loops.
 * Proxy stays narrow to guard against malformed paths before route matching.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const sanitized = sanitizePathname(pathname);

  if (sanitized !== pathname) {
    const cleanUrl = request.nextUrl.clone();
    cleanUrl.pathname = sanitized;
    cleanUrl.search = search;
    return NextResponse.redirect(cleanUrl, 308);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|images|favicon\\.ico|robots\\.txt|sitemap\\.xml|manifest\\.webmanifest).*)",
  ],
};
