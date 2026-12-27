"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { LocaleSwitcher } from "@/components/foundation/LocaleSwitcher";
import { MenuIcon } from "@/components/shells/ShellIcons";
import { Sheet, WhistleMark } from "@/components/suffara";
import { getAuthCopy } from "@/features/identity/copy";
import type { SafeUserIdentity } from "@/features/identity/types";
import type { Locale } from "@/i18n/config";
import { getDiscoveryCopy } from "../copy";
import { buildExploreHref, localizePath } from "../utils";

export interface PublicSiteShellProps {
  locale: Locale;
  activeRoute: "home" | "explore" | "pitch" | "for-venues" | "login" | "register";
  switchLabel: string;
  showReviewBanner?: boolean;
  /** Optional server-verified safe identity (zero tokens!) for account entry point. */
  currentUser?: SafeUserIdentity | null;
  children: ReactNode;
}

/**
 * Custom Floodlights (D31) public shell for S01, S02, S04, and S05.
 * Visually independent from TailAdmin dashboard views.
 * - Real <Link> navigation only (zero links to unfinished M07/M08 routes).
 * - Equal-weight primary audience actions (Find a pitch & List your venue)
 *   visible on both desktop and narrow phones without burying inside a menu.
 */
export function PublicSiteShell({
  locale,
  activeRoute,
  switchLabel,
  showReviewBanner = false,
  currentUser = null,
  children,
}: PublicSiteShellProps) {
  const copy = getDiscoveryCopy(locale);
  const authCopy = getAuthCopy(locale);
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Sync cross-tab sign-in / sign-out cleanly without transmitting any account data
  useEffect(() => {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
      return;
    }
    const ch = new BroadcastChannel("suffara_auth_events");
    ch.onmessage = (evt) => {
      if (evt?.data?.type === "signed_in" || evt?.data?.type === "signed_out") {
        router.refresh();
      }
    };
    return () => {
      ch.close();
    };
  }, [router]);

  const homeHref = localizePath(locale, "/");
  const exploreHref = localizePath(locale, "/explore");
  const venuesHref = localizePath(locale, "/for-venues");
  const loginHref = localizePath(locale, "/login");

  const languageControl = (
    <Suspense
      fallback={
        <Link
          href={locale === "ar" ? "/en" : "/"}
          className="sf-touch-target inline-flex items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-3 text-xs font-semibold text-[var(--sf-text)]"
        >
          {locale === "ar" ? "English" : "العربية"}
        </Link>
      }
    >
      <LocaleSwitcher currentLocale={locale} label={switchLabel} />
    </Suspense>
  );

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-clip bg-[var(--sf-canvas)] text-[var(--sf-text)]">
      {showReviewBanner ? (
        <div
          role="note"
          className="border-b border-[var(--sf-warning)] bg-[var(--sf-surface)] px-3 py-1.5 text-center text-[11px] leading-snug text-[var(--sf-warning)]"
        >
          <span className="font-bold">{copy.reviewBannerTitle}: </span>
          <span>{copy.reviewBannerBody}</span>
        </div>
      ) : null}

      <header
        className="sticky top-0 z-[var(--sf-z-header)] border-b border-[var(--sf-divider)] bg-[var(--sf-surface)]"
        style={{ boxShadow: "var(--sf-shadow-nav)" }}
      >
        <div className="mx-auto flex max-w-[var(--sf-container-public)] flex-col gap-2 px-4 py-2 sm:px-6 sm:py-2.5 lg:px-8">
          <div className="flex items-center justify-between gap-2.5">
            {/* Brand mark + mobile drawer trigger */}
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                aria-label={copy.navMenuOpen}
                onClick={() => setDrawerOpen(true)}
                className="sf-touch-target inline-flex shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)] lg:hidden"
              >
                <MenuIcon className="h-5 w-5" />
              </button>

              <Link
                href={homeHref}
                className="inline-flex min-h-[44px] items-center gap-2.5 rounded-[var(--sf-radius-control)] pe-2 transition-opacity duration-[var(--sf-duration-hover)] hover:opacity-90"
              >
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-call)] text-[var(--sf-accent)]">
                  <WhistleMark className="h-5 w-5" />
                </span>
                <span className="flex flex-col leading-none">
                  <span
                    lang="en"
                    className="sf-bidi-isolate text-base font-extrabold tracking-tight text-[var(--sf-text)]"
                  >
                    Suffara
                  </span>
                  <span className="mt-1 hidden text-[11px] font-medium text-[var(--sf-text-secondary)] sm:block">
                    {locale === "ar" ? "صفّارة" : "Egypt sports discovery"}
                  </span>
                </span>
              </Link>
            </div>

            {/* Desktop equal-weight primary navigation (identical weight on Home; active indication elsewhere) */}
            <nav aria-label={copy.navMainAria} className="hidden items-center gap-2.5 lg:flex">
              <Link
                href={exploreHref}
                aria-current={activeRoute === "explore" ? "page" : undefined}
                className={twMerge(
                  "sf-touch-target inline-flex min-w-[10.5rem] items-center justify-center rounded-[var(--sf-radius-control)] border px-5 text-sm font-semibold transition-colors duration-[var(--sf-duration-hover)]",
                  activeRoute === "explore"
                    ? "border-transparent bg-[var(--sf-action)] text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
                    : "border-[var(--sf-border-control)] bg-[var(--sf-surface)] text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
                )}
              >
                {copy.navExplore}
              </Link>
              <Link
                href={venuesHref}
                aria-current={activeRoute === "for-venues" ? "page" : undefined}
                className={twMerge(
                  "sf-touch-target inline-flex min-w-[10.5rem] items-center justify-center rounded-[var(--sf-radius-control)] border px-5 text-sm font-semibold transition-colors duration-[var(--sf-duration-hover)]",
                  activeRoute === "for-venues"
                    ? "border-transparent bg-[var(--sf-action)] text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
                    : "border-[var(--sf-border-control)] bg-[var(--sf-surface)] text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
                )}
              >
                {copy.navForVenues}
              </Link>
            </nav>

            {/* Auth entry + Locale switch */}
            <div className="flex shrink-0 items-center gap-2">
              {currentUser ? (
                <Link
                  href={loginHref}
                  className="sf-touch-target hidden items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface-selected)] px-3 text-xs font-bold text-[var(--sf-action)] hover:bg-[var(--sf-surface)] sm:inline-flex"
                >
                  {authCopy.navAccountLabel}
                </Link>
              ) : (
                <Link
                  href={loginHref}
                  aria-current={activeRoute === "login" ? "page" : undefined}
                  className="sf-touch-target hidden items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-3 text-xs font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)] sm:inline-flex"
                >
                  {authCopy.navSignIn}
                </Link>
              )}
              {languageControl}
            </div>
          </div>

          {/* Mobile & tablet primary links (omitted on Home so hero buttons are NOT duplicated above the fold) */}
          {activeRoute !== "home" ? (
            <nav
              aria-label={copy.navMainAria}
              className="grid grid-cols-2 gap-2 lg:hidden"
            >
              <Link
                href={exploreHref}
                aria-current={activeRoute === "explore" ? "page" : undefined}
                className={twMerge(
                  "inline-flex min-h-[44px] items-center justify-center rounded-[var(--sf-radius-control)] border px-3 text-center text-sm font-semibold transition-colors duration-[var(--sf-duration-hover)]",
                  activeRoute === "explore"
                    ? "border-transparent bg-[var(--sf-action)] text-[var(--sf-on-action)]"
                    : "border-[var(--sf-border-control)] bg-[var(--sf-surface)] text-[var(--sf-text)]"
                )}
              >
                {copy.navExplore}
              </Link>
              <Link
                href={venuesHref}
                aria-current={activeRoute === "for-venues" ? "page" : undefined}
                className={twMerge(
                  "inline-flex min-h-[44px] items-center justify-center rounded-[var(--sf-radius-control)] border px-3 text-center text-sm font-semibold transition-colors duration-[var(--sf-duration-hover)]",
                  activeRoute === "for-venues"
                    ? "border-transparent bg-[var(--sf-action)] text-[var(--sf-on-action)]"
                    : "border-[var(--sf-border-control)] bg-[var(--sf-surface)] text-[var(--sf-text)]"
                )}
              >
                {copy.navForVenues}
              </Link>
            </nav>
          ) : null}
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>

      <footer className="border-t border-[var(--sf-divider)] bg-[var(--sf-campaign-bg)] text-[var(--sf-campaign-text)]">
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-9 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 gap-6 md:grid-cols-4">
            <div className="col-span-2 space-y-2.5 md:col-span-1">
              <div className="inline-flex items-center gap-2.5">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-accent)] text-[var(--sf-on-accent)]">
                  <WhistleMark className="h-5 w-5" />
                </span>
                <span lang="en" className="sf-bidi-isolate text-lg font-extrabold">
                  Suffara
                </span>
              </div>
              <p className="max-w-[34ch] text-sm leading-relaxed text-[#BED2C9]">
                {copy.footerDescription}
              </p>
            </div>

            <div className="space-y-3">
              <h2 className="text-sm font-bold text-[var(--sf-accent)]">
                {copy.footerDiscoverHeading}
              </h2>
              <ul className="space-y-2 text-sm text-[#F3F7F2]">
                <li>
                  <Link href={homeHref} className="hover:underline">
                    {copy.navHome}
                  </Link>
                </li>
                <li>
                  <Link href={exploreHref} className="hover:underline">
                    {copy.navExplore}
                  </Link>
                </li>
                <li>
                  <Link
                    href={buildExploreHref(locale, { sportType: "football" })}
                    className="hover:underline"
                  >
                    {copy.s01FootballTitle}
                  </Link>
                </li>
                <li>
                  <Link
                    href={buildExploreHref(locale, { sportType: "padel" })}
                    className="hover:underline"
                  >
                    {copy.s01PadelTitle}
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <h2 className="text-sm font-bold text-[var(--sf-accent)]">
                {copy.footerCitiesHeading}
              </h2>
              <ul className="space-y-2 text-sm text-[#F3F7F2]">
                <li>
                  <Link
                    href={buildExploreHref(locale, { city: "Cairo" })}
                    className="hover:underline"
                  >
                    {locale === "ar" ? "القاهرة" : "Cairo"}
                  </Link>
                </li>
                <li>
                  <Link
                    href={buildExploreHref(locale, { city: "Giza" })}
                    className="hover:underline"
                  >
                    {locale === "ar" ? "الجيزة" : "Giza"}
                  </Link>
                </li>
                <li>
                  <Link
                    href={buildExploreHref(locale, { city: "Alexandria" })}
                    className="hover:underline"
                  >
                    {locale === "ar" ? "الإسكندرية" : "Alexandria"}
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <h2 className="text-sm font-bold text-[var(--sf-accent)]">
                {copy.footerOwnersHeading}
              </h2>
              <ul className="space-y-2 text-sm text-[#F3F7F2]">
                <li>
                  <Link href={venuesHref} className="hover:underline">
                    {copy.navForVenues}
                  </Link>
                </li>
                <li className="text-xs leading-relaxed text-[#BED2C9]">
                  {copy.s05TrialBadge}
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-7 border-t border-[#25483F] pt-5 text-xs text-[#BED2C9]">
            {copy.footerBottomNote}
          </div>
        </div>
      </footer>

      <Sheet
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        side="start"
        title={copy.navMainAria}
        closeLabel={copy.navClose}
      >
        <nav aria-label={copy.navMainAria} className="flex flex-col gap-2">
          <Link
            href={homeHref}
            onClick={() => setDrawerOpen(false)}
            className="sf-touch-target flex items-center rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] px-4 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
          >
            {copy.navHome}
          </Link>
          <Link
            href={exploreHref}
            onClick={() => setDrawerOpen(false)}
            className="sf-touch-target flex items-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-4 text-sm font-semibold text-[var(--sf-on-action)]"
          >
            {copy.navExplore}
          </Link>
          <Link
            href={venuesHref}
            onClick={() => setDrawerOpen(false)}
            className="sf-touch-target flex items-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-4 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
          >
            {copy.navForVenues}
          </Link>
          <Link
            href={loginHref}
            onClick={() => setDrawerOpen(false)}
            className="sf-touch-target flex items-center rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] px-4 text-sm font-semibold text-[var(--sf-action)] hover:bg-[var(--sf-surface-selected)]"
          >
            {currentUser ? authCopy.navAccountLabel : authCopy.navSignIn}
          </Link>
        </nav>
      </Sheet>
    </div>
  );
}
