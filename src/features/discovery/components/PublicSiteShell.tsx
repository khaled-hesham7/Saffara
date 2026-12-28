"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { LocaleSwitcher } from "@/components/foundation/LocaleSwitcher";
import { MenuIcon } from "@/components/shells/ShellIcons";
import { Sheet, WhistleMark } from "@/components/suffara";
import { getAuthCopy } from "@/features/identity/copy";
import type { Locale } from "@/i18n/config";
import { getDiscoveryCopy } from "../copy";
import { buildExploreHref, localizePath } from "../utils";

export interface PublicSiteShellProps {
  locale: Locale;
  activeRoute: "home" | "explore" | "pitch" | "for-venues" | "login" | "register";
  switchLabel: string;
  showReviewBanner?: boolean;
  /** Minimal boolean auth state (never passes email, phone, permissions, or billing to shell!). */
  isAuthenticated?: boolean;
  /** Renders the header transparently over a dark full-bleed hero band (defaults to true on Home). */
  transparentHeroHeader?: boolean;
  children: ReactNode;
}

/**
 * Redesigned Floodlights public shell (S01–S08):
 * - Single compact header row on BOTH desktop and mobile (zero double stacked bars!).
 * - Transparent dusk overlay header on hero pages; calm solid surface header on inner pages.
 * - Direct owner entry ("سجّل ملعبك" / "List venue") stays visible on mobile without opening a menu.
 * - Clean, quiet footer with zero duplicated marketing copy.
 */
export function PublicSiteShell({
  locale,
  activeRoute,
  switchLabel,
  showReviewBanner = false,
  isAuthenticated = false,
  transparentHeroHeader,
  children,
}: PublicSiteShellProps) {
  const copy = getDiscoveryCopy(locale);
  const authCopy = getAuthCopy(locale);
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isHomeHeroHeader = transparentHeroHeader ?? activeRoute === "home";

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
          className={twMerge(
            "inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--sf-radius-control)] px-2.5 text-xs font-bold transition-colors",
            isHomeHeroHeader
              ? "text-white/90 hover:bg-white/10 hover:text-white"
              : "text-[var(--sf-text-secondary)] hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-text)]"
          )}
        >
          {locale === "ar" ? "EN" : "ع"}
        </Link>
      }
    >
      <LocaleSwitcher
        currentLocale={locale}
        label={switchLabel}
        className={twMerge(
          "border-0 bg-transparent px-2.5 text-xs font-bold shadow-none",
          isHomeHeroHeader
            ? "text-white/90 hover:bg-white/10 hover:text-white focus-visible:outline-white"
            : "text-[var(--sf-text-secondary)] hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-text)]"
        )}
      />
    </Suspense>
  );

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-clip bg-[var(--sf-canvas)] text-[var(--sf-text)]">
      {showReviewBanner ? (
        <div
          role="note"
          className="relative z-30 border-b border-[var(--sf-warning)]/30 bg-[#FEF7E8] px-3 py-1.5 text-center text-[11px] leading-snug text-[#6E3B00]"
        >
          <span className="font-bold">{copy.reviewBannerTitle} · </span>
          <span>{copy.reviewBannerBody}</span>
        </div>
      ) : null}

      <div className="relative flex flex-1 flex-col">
      <header
        className={twMerge(
          "z-[var(--sf-z-header)] w-full",
          isHomeHeroHeader
            ? "absolute inset-x-0 top-0 bg-transparent text-white"
            : "sticky top-0 border-b border-[var(--sf-divider)] bg-[var(--sf-surface)]/95 backdrop-blur-sm text-[var(--sf-text)]"
        )}
      >
        <div
          className={twMerge(
            "mx-auto flex h-[4.25rem] max-w-[var(--sf-container-public)] items-center justify-between gap-1.5 px-3 sm:h-[4.75rem] sm:gap-2 sm:px-6 lg:px-8",
            isHomeHeroHeader ? "border-b border-white/10" : ""
          )}
        >
          {/* START: Mobile menu + Official stacked Suffara brand lockup */}
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-6">
            <button
              type="button"
              aria-label={copy.navMenuOpen}
              onClick={() => setDrawerOpen(true)}
              className={twMerge(
                "sf-touch-target inline-flex shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] transition-colors lg:hidden",
                isHomeHeroHeader
                  ? "text-white hover:bg-white/10 focus-visible:outline-white"
                  : "text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
              )}
            >
              <MenuIcon className="h-5 w-5" />
            </button>

            <Link
              href={homeHref}
              className={twMerge(
                "inline-flex min-h-[44px] items-center gap-2 rounded-[var(--sf-radius-control)] pe-1 transition-opacity hover:opacity-90 sm:gap-2.5",
                isHomeHeroHeader ? "focus-visible:outline-white" : ""
              )}
            >
              <span
                className={twMerge(
                  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[28%] sm:h-[42px] sm:w-[42px]",
                  isHomeHeroHeader
                    ? "bg-[var(--sf-campaign-accent)] text-[#062320]"
                    : "bg-[#062320] text-[var(--sf-campaign-accent)]"
                )}
              >
                <WhistleMark className="h-[22px] w-[22px] sm:h-[26px] sm:w-[26px]" />
              </span>
              <span className="flex flex-col items-start leading-none">
                {locale === "ar" ? (
                  <>
                    <span
                      className={twMerge(
                        "text-[15px] font-extrabold leading-[1.08] tracking-tight sm:text-[18px]",
                        isHomeHeroHeader ? "text-white" : "text-[#062320]"
                      )}
                    >
                      صفّارة
                    </span>
                    <span
                      lang="en"
                      className={twMerge(
                        "sf-bidi-isolate mt-0.5 text-[10px] font-semibold tracking-[0.02em] sm:text-[11px]",
                        isHomeHeroHeader
                          ? "text-white/85"
                          : "text-[#062320]/80"
                      )}
                    >
                      Suffara
                    </span>
                  </>
                ) : (
                  <>
                    <span
                      lang="en"
                      className={twMerge(
                        "sf-bidi-isolate text-[16px] font-extrabold leading-[1.05] tracking-tight sm:text-[19px]",
                        isHomeHeroHeader ? "text-white" : "text-[#062320]"
                      )}
                    >
                      Suffara
                    </span>
                    <span
                      lang="ar"
                      dir="rtl"
                      className={twMerge(
                        "mt-0.5 text-[10px] font-semibold sm:text-[11px]",
                        isHomeHeroHeader
                          ? "text-white/80"
                          : "text-[#062320]/75"
                      )}
                    >
                      صفّارة
                    </span>
                  </>
                )}
              </span>
            </Link>

            {/* Desktop primary navigation — quiet text link (no crowded boxes!) */}
            <nav aria-label={copy.navMainAria} className="hidden items-center gap-1 lg:flex">
              <Link
                href={exploreHref}
                aria-current={activeRoute === "explore" ? "page" : undefined}
                className={twMerge(
                  "inline-flex min-h-[44px] items-center rounded-[var(--sf-radius-control)] px-3.5 text-sm font-semibold transition-colors",
                  isHomeHeroHeader
                    ? "text-white/90 hover:bg-white/10 hover:text-white focus-visible:outline-white"
                    : activeRoute === "explore"
                    ? "bg-[var(--sf-surface-selected)] text-[var(--sf-action)]"
                    : "text-[var(--sf-text-secondary)] hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-text)]"
                )}
              >
                {copy.navExplore}
              </Link>
            </nav>
          </div>

          {/* END: Distinct owner entry (always visible, even on 360px/390px!) + Auth + Locale */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            <Link
              href={venuesHref}
              aria-current={activeRoute === "for-venues" ? "page" : undefined}
              className={twMerge(
                "inline-flex min-h-[40px] items-center justify-center rounded-[var(--sf-radius-control)] px-2.5 text-[11px] font-bold whitespace-nowrap transition-colors sm:min-h-[42px] sm:px-4 sm:text-sm",
                isHomeHeroHeader
                  ? "border border-white/30 bg-white/[0.06] text-white backdrop-blur-[2px] hover:bg-white/15 focus-visible:outline-white"
                  : activeRoute === "for-venues"
                  ? "bg-[var(--sf-action)] text-[var(--sf-on-action)]"
                  : "border border-[var(--sf-action)]/30 bg-[var(--sf-surface-selected)] text-[var(--sf-action)] hover:bg-[var(--sf-action)] hover:text-[var(--sf-on-action)]"
              )}
            >
              {copy.navForVenues}
            </Link>

            <Link
              href={loginHref}
              aria-current={activeRoute === "login" ? "page" : undefined}
              className={twMerge(
                "hidden min-h-[42px] items-center justify-center rounded-[var(--sf-radius-control)] px-3 text-xs font-semibold whitespace-nowrap transition-colors sm:inline-flex sm:text-sm",
                isHomeHeroHeader
                  ? "text-white/90 hover:bg-white/10 hover:text-white focus-visible:outline-white"
                  : isAuthenticated
                  ? "bg-[var(--sf-surface-selected)] font-bold text-[var(--sf-action)]"
                  : activeRoute === "login"
                  ? "bg-[var(--sf-surface-selected)] font-bold text-[var(--sf-action)]"
                  : "text-[var(--sf-text-secondary)] hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-text)]"
              )}
            >
              {isAuthenticated ? authCopy.navAccountLabel : authCopy.navSignIn}
            </Link>

            {languageControl}
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>
      </div>

      <footer className="border-t border-[var(--sf-divider)] bg-[var(--sf-campaign-bg)] text-[var(--sf-campaign-text)]">
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
          <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
            <div className="space-y-2.5">
              <div className="inline-flex items-center gap-2.5">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-[28%] bg-[var(--sf-accent)] text-[#062320]">
                  <WhistleMark className="h-[24px] w-[24px]" />
                </span>
                <span className="flex flex-col items-start leading-none">
                  {locale === "ar" ? (
                    <>
                      <span className="text-[17px] font-extrabold leading-[1.08] text-white">
                        صفّارة
                      </span>
                      <span
                        lang="en"
                        className="sf-bidi-isolate mt-0.5 text-[11px] font-semibold text-white/80"
                      >
                        Suffara
                      </span>
                    </>
                  ) : (
                    <>
                      <span
                        lang="en"
                        className="sf-bidi-isolate text-[18px] font-extrabold leading-[1.05] text-white"
                      >
                        Suffara
                      </span>
                      <span
                        lang="ar"
                        dir="rtl"
                        className="mt-0.5 text-[11px] font-semibold text-white/75"
                      >
                        صفّارة
                      </span>
                    </>
                  )}
                </span>
              </div>
              <p className="max-w-[38ch] text-xs leading-relaxed text-[#BED2C9] sm:text-sm">
                {copy.footerDescription}
              </p>
            </div>

            <div className="flex flex-wrap gap-x-10 gap-y-5 text-sm">
              <div className="space-y-2">
                <h2 className="text-xs font-bold text-[var(--sf-accent)]">
                  {copy.footerDiscoverHeading}
                </h2>
                <ul className="space-y-1.5 text-[#F3F7F2]">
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
                      {locale === "ar" ? "كرة قدم" : "Football"}
                    </Link>
                  </li>
                  <li>
                    <Link
                      href={buildExploreHref(locale, { sportType: "padel" })}
                      className="hover:underline"
                    >
                      {locale === "ar" ? "بادل" : "Padel"}
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="space-y-2">
                <h2 className="text-xs font-bold text-[var(--sf-accent)]">
                  {copy.footerCitiesHeading}
                </h2>
                <ul className="space-y-1.5 text-[#F3F7F2]">
                  <li>
                    <Link href={buildExploreHref(locale, { city: "Cairo" })} className="hover:underline">
                      {locale === "ar" ? "القاهرة" : "Cairo"}
                    </Link>
                  </li>
                  <li>
                    <Link href={buildExploreHref(locale, { city: "Giza" })} className="hover:underline">
                      {locale === "ar" ? "الجيزة" : "Giza"}
                    </Link>
                  </li>
                  <li>
                    <Link href={buildExploreHref(locale, { city: "Alexandria" })} className="hover:underline">
                      {locale === "ar" ? "الإسكندرية" : "Alexandria"}
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="space-y-2">
                <h2 className="text-xs font-bold text-[var(--sf-accent)]">
                  {copy.footerOwnersHeading}
                </h2>
                <ul className="space-y-1.5 text-[#F3F7F2]">
                  <li>
                    <Link href={venuesHref} className="hover:underline">
                      {copy.navForVenues}
                    </Link>
                  </li>
                  <li>
                    <Link href={loginHref} className="hover:underline">
                      {isAuthenticated ? authCopy.navAccountLabel : authCopy.navSignIn}
                    </Link>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          <div className="mt-7 border-t border-white/10 pt-4 text-xs text-[#BED2C9]">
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
            className="sf-touch-target flex items-center rounded-[var(--sf-radius-control)] px-4 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
          >
            {copy.navHome}
          </Link>
          <Link
            href={exploreHref}
            onClick={() => setDrawerOpen(false)}
            className="sf-touch-target flex items-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-4 text-sm font-bold text-[var(--sf-on-action)]"
          >
            {copy.navExplore}
          </Link>
          <Link
            href={venuesHref}
            onClick={() => setDrawerOpen(false)}
            className="sf-touch-target flex items-center rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] px-4 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
          >
            {copy.navForVenues}
          </Link>
          <Link
            href={loginHref}
            onClick={() => setDrawerOpen(false)}
            className="sf-touch-target flex items-center rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] px-4 text-sm font-semibold text-[var(--sf-action)] hover:bg-[var(--sf-surface-selected)]"
          >
            {isAuthenticated ? authCopy.navAccountLabel : authCopy.navSignIn}
          </Link>
        </nav>
      </Sheet>
    </div>
  );
}