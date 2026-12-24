import { DEFAULT_LOCALE, isLocale, type Locale } from "./config.ts";

/**
 * Preserved TailAdmin demo routes kept intact under src/app/(tailadmin-legacy).
 * Excluded from locale prefixing so existing template pages remain reachable.
 */
export const LEGACY_TEMPLATE_PATHS: ReadonlySet<string> = new Set([
  "/template",
  "/calendar",
  "/profile",
  "/alerts",
  "/avatars",
  "/badge",
  "/bar-chart",
  "/basic-tables",
  "/blank",
  "/buttons",
  "/form-elements",
  "/images",
  "/line-chart",
  "/modals",
  "/videos",
  "/signin",
  "/signup",
  "/error-404",
]);

const EXCLUDED_PREFIXES = [
  "/api",
  "/_next",
  "/images",
  "/.well-known",
] as const;

const EXCLUDED_EXACT_PATHS: ReadonlySet<string> = new Set([
  "/favicon.ico",
  "/robots.txt",
  "/sitemap.xml",
  "/manifest.webmanifest",
]);

const STATIC_ASSET_EXTENSION_RE =
  /\.(?:svg|png|jpe?g|gif|webp|avif|ico|bmp|css|js|mjs|cjs|map|json|txt|xml|woff2?|ttf|otf|eot|mp4|webm|pdf)$/i;

/**
 * Normalizes a candidate pathname to a safe single-leading-slash relative path.
 * Rejects protocol-relative URLs (//host) and backslashes to prevent open redirects.
 */
export function sanitizePathname(rawPathname: string): string {
  if (!rawPathname || typeof rawPathname !== "string") {
    return "/";
  }
  const withoutBackslashes = rawPathname.replace(/\\/g, "/");
  const collapsed = withoutBackslashes.replace(/\/{2,}/g, "/");
  return collapsed.startsWith("/") ? collapsed : `/${collapsed}`;
}

export function isExcludedPath(pathname: string): boolean {
  const safePath = sanitizePathname(pathname);
  const trimmed =
    safePath.length > 1 && safePath.endsWith("/")
      ? safePath.slice(0, -1)
      : safePath;

  if (EXCLUDED_EXACT_PATHS.has(trimmed)) {
    return true;
  }
  if (LEGACY_TEMPLATE_PATHS.has(trimmed)) {
    return true;
  }
  if (
    EXCLUDED_PREFIXES.some(
      (prefix) => trimmed === prefix || trimmed.startsWith(`${prefix}/`)
    )
  ) {
    return true;
  }
  if (STATIC_ASSET_EXTENSION_RE.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * Strips one or more repeated leading locale segments (e.g. /ar/ar/pitches or /en/en)
 * so language switching never produces duplicate locale prefixes.
 */
export function splitLocalePathname(rawPathname: string): {
  locale: Locale | null;
  pathnameWithoutLocale: string;
} {
  let current = sanitizePathname(rawPathname);
  let detectedLocale: Locale | null = null;

  while (true) {
    const match = current.match(/^\/([^/]+)(\/.*)?$/);
    if (!match) {
      break;
    }
    const candidate = match[1].toLowerCase();
    if (!isLocale(candidate)) {
      break;
    }
    if (detectedLocale === null) {
      detectedLocale = candidate;
    }
    current = match[2] && match[2].length > 0 ? sanitizePathname(match[2]) : "/";
  }

  return {
    locale: detectedLocale,
    pathnameWithoutLocale: current,
  };
}

function appendSearch(pathname: string, search: string): string {
  if (!search) {
    return pathname;
  }
  const normalizedSearch = search.startsWith("?") ? search : `?${search}`;
  return `${pathname}${normalizedSearch}`;
}

function appendHash(url: string, hash: string): string {
  if (!hash) {
    return url;
  }
  const normalizedHash = hash.startsWith("#") ? hash : `#${hash}`;
  return `${url}${normalizedHash}`;
}

/**
 * Builds the public canonical URL path for a given locale and unprefixed path.
 */
export function localizePath(
  locale: Locale,
  rawPathname: string,
  search = "",
  hash = ""
): string {
  const { pathnameWithoutLocale } = splitLocalePathname(rawPathname);
  const localized =
    locale === DEFAULT_LOCALE
      ? pathnameWithoutLocale
      : pathnameWithoutLocale === "/"
      ? `/${locale}`
      : `/${locale}${pathnameWithoutLocale}`;

  return appendHash(appendSearch(localized, search), hash);
}

/**
 * Safely switches the current route to the target locale, preserving query/hash
 * without producing duplicate prefixes (/ar/ar, /en/en) or external redirects.
 */
export function switchLocaleHref(
  currentPathname: string,
  targetLocale: Locale,
  currentSearch = "",
  currentHash = ""
): string {
  const safePath = sanitizePathname(currentPathname);
  if (isExcludedPath(safePath)) {
    return localizePath(targetLocale, "/", "", currentHash);
  }
  return localizePath(targetLocale, safePath, currentSearch, currentHash);
}
