"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { LocaleFlag, LocaleSwitcher } from "@/components/foundation/LocaleSwitcher";
import { MenuIcon } from "@/components/shells/ShellIcons";
import { ChevronDownIcon, Sheet, WhistleMark } from "@/components/suffara";
import { getAuthCopy } from "@/features/identity/copy";
import type { Locale } from "@/i18n/config";
import { getPublicHelpCopy } from "@/i18n/public-help";
import { getDiscoveryCopy } from "../copy";
import { buildExploreHref, localizePath } from "../utils";

export interface PublicSiteShellProps {
  locale: Locale;
  activeRoute:
    | "home"
    | "explore"
    | "pitch"
    | "for-venues"
    | "about"
    | "contact"
    | "login"
    | "register";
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
 * - Single compact header row with complete, real, working navigation links.
 * - Custom accessible Cities dropdown on desktop; organized grouped drawer on mobile.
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
  const help = getPublicHelpCopy(locale);
  const authCopy = getAuthCopy(locale);
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [citiesOpen, setCitiesOpen] = useState(false);

  const citiesRef = useRef<HTMLDivElement | null>(null);
  const citiesTriggerRef = useRef<HTMLButtonElement | null>(null);
  const citiesMenuId = useId();

  const isHomeHeroHeader = transparentHeroHeader ?? activeRoute === "home";
  const isPlayerLandingHeader = activeRoute === "home";
  const isArabic = locale === "ar";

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

  // Dismiss desktop Cities dropdown on outside click, Escape, or focus leaving
  useEffect(() => {
    if (!citiesOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        citiesRef.current &&
        e.target instanceof Node &&
        !citiesRef.current.contains(e.target)
      ) {
        setCitiesOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setCitiesOpen(false);
        citiesTriggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [citiesOpen]);

  const homeHref = localizePath(locale, "/");
  const exploreHref = localizePath(locale, "/explore");
  const footballHref = buildExploreHref(locale, { sportType: "football" });
  const padelHref = buildExploreHref(locale, { sportType: "padel" });
  const howItWorksHref = `${homeHref}#how-it-works`;
  const aboutHref = localizePath(locale, "/about");
  const contactHref = localizePath(locale, "/contact");
  const faqHref = `${homeHref}#faq`;
  const venuesHref = localizePath(locale, "/for-venues");
  const applyHref = localizePath(locale, "/for-venues/apply");
  const loginHref = localizePath(locale, "/login");
  const registerHref = localizePath(locale, "/register");

  const cities = [
    {
      key: "Cairo",
      label: isArabic ? "القاهرة" : "Cairo",
      href: buildExploreHref(locale, { city: "Cairo" }),
    },
    {
      key: "Giza",
      label: isArabic ? "الجيزة" : "Giza",
      href: buildExploreHref(locale, { city: "Giza" }),
    },
    {
      key: "Alexandria",
      label: isArabic ? "الإسكندرية" : "Alexandria",
      href: buildExploreHref(locale, { city: "Alexandria" }),
    },
  ];

  const desktopNavLinkClass = (isActive: boolean) =>
    twMerge(
      "inline-flex min-h-[40px] items-center whitespace-nowrap rounded-[var(--sf-radius-control)] px-3 text-[13px] font-semibold transition-colors xl:px-3.5 xl:text-sm",
      isHomeHeroHeader
        ? isActive
          ? "bg-white/12 text-white focus-visible:outline-white"
          : "text-white/88 hover:bg-white/10 hover:text-white focus-visible:outline-white"
        : isActive
        ? "bg-[var(--sf-surface-selected)] font-bold text-[var(--sf-action)]"
        : "text-[var(--sf-text-secondary)] hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-text)]"
    );

  const languageControl = (
    <Suspense
      fallback={
        <Link
          href={isArabic ? "/en" : "/"}
          className={twMerge(
            "inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-[var(--sf-radius-control)] px-2 text-xs font-bold transition-colors",
            isHomeHeroHeader
              ? "text-white/90 hover:bg-white/10 hover:text-white"
              : "text-[var(--sf-text-secondary)] hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-text)]"
          )}
        >
          <LocaleFlag locale={locale} />
          <span className="hidden sm:inline">{isArabic ? "العربية" : "English"}</span>
        </Link>
      }
    >
      <LocaleSwitcher
        currentLocale={locale}
        label={switchLabel}
        className={twMerge(
          "min-h-[40px] border-0 bg-transparent px-2 text-xs font-bold shadow-none sm:px-2.5",
          isHomeHeroHeader
            ? "text-white/95 hover:bg-white/10 hover:text-white focus-visible:outline-white"
            : "text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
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
              "mx-auto flex h-[4.25rem] max-w-[var(--sf-container-public)] items-center justify-between gap-2 px-3 sm:h-[4.75rem] sm:px-6 lg:px-8",
              isHomeHeroHeader ? "border-b border-white/10" : ""
            )}
          >
            {/* START: Mobile menu + Official stacked Suffara brand lockup + Desktop nav */}
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-5 xl:gap-7">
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
                  "inline-flex min-h-[44px] shrink-0 items-center gap-2 rounded-[var(--sf-radius-control)] pe-1 transition-opacity hover:opacity-90 sm:gap-2.5",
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
                  {isArabic ? (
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
                          isHomeHeroHeader ? "text-white/85" : "text-[#062320]/80"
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
                          isHomeHeroHeader ? "text-white/80" : "text-[#062320]/75"
                        )}
                      >
                        صفّارة
                      </span>
                    </>
                  )}
                </span>
              </Link>

              {/* Complete desktop navigation — concise, real, zero dead links */}
              <nav
                aria-label={copy.navMainAria}
                className="hidden items-center gap-0.5 lg:flex xl:gap-1"
              >
                <Link
                  href={homeHref}
                  aria-current={activeRoute === "home" ? "page" : undefined}
                  className={desktopNavLinkClass(activeRoute === "home")}
                >
                  {copy.navHome}
                </Link>

                <Link
                  href={exploreHref}
                  aria-current={activeRoute === "explore" ? "page" : undefined}
                  className={desktopNavLinkClass(activeRoute === "explore")}
                >
                  {copy.navExplore}
                </Link>

                <Link href={footballHref} className={desktopNavLinkClass(false)}>
                  {isArabic ? "كرة القدم" : "Football"}
                </Link>

                <Link href={padelHref} className={desktopNavLinkClass(false)}>
                  {isArabic ? "بادل" : "Padel"}
                </Link>

                {/* Accessible Cities dropdown */}
                <div
                  ref={citiesRef}
                  className="relative"
                  onBlur={(e) => {
                    if (!citiesRef.current?.contains(e.relatedTarget as Node | null)) {
                      setCitiesOpen(false);
                    }
                  }}
                >
                  <button
                    ref={citiesTriggerRef}
                    type="button"
                    aria-expanded={citiesOpen}
                    aria-controls={citiesMenuId}
                    aria-haspopup="true"
                    onClick={() => setCitiesOpen((prev) => !prev)}
                    className={twMerge(desktopNavLinkClass(citiesOpen), "gap-1")}
                  >
                    <span>{isArabic ? "المدن" : "Cities"}</span>
                    <ChevronDownIcon
                      className={twMerge(
                        "h-3.5 w-3.5 shrink-0 transition-transform duration-150",
                        citiesOpen ? "rotate-180" : ""
                      )}
                    />
                  </button>

                  {citiesOpen ? (
                    <div
                      id={citiesMenuId}
                      className="absolute start-0 top-[calc(100%+0.5rem)] z-50 min-w-[13.5rem] overflow-hidden rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-white p-1.5 text-[var(--sf-text)]"
                      style={{ boxShadow: "0 20px 50px rgba(6, 35, 32, 0.2)" }}
                    >
                      <ul className="space-y-0.5">
                        {cities.map((c) => (
                          <li key={c.key}>
                            <Link
                              href={c.href}
                              onClick={() => setCitiesOpen(false)}
                              className="flex min-h-[40px] items-center justify-between gap-3 rounded-[var(--sf-radius-control)] px-3.5 py-2 text-sm font-semibold text-[var(--sf-text)] transition-colors hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-action)]"
                            >
                              <span>{c.label}</span>
                              <span
                                aria-hidden="true"
                                className="text-xs text-[var(--sf-action)] rtl:rotate-180"
                              >
                                →
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                      <div className="my-1.5 border-t border-[var(--sf-divider)]" />
                      <Link
                        href={exploreHref}
                        onClick={() => setCitiesOpen(false)}
                        className="flex min-h-[38px] items-center rounded-[var(--sf-radius-control)] px-3.5 py-1.5 text-xs font-bold text-[var(--sf-action)] transition-colors hover:bg-[var(--sf-surface-selected)]"
                      >
                        {isArabic ? "تصفّح كل الملاعب" : "Browse all pitches"}
                      </Link>
                    </div>
                  ) : null}
                </div>

                <Link
                  href={howItWorksHref}
                  className={twMerge(desktopNavLinkClass(false), "hidden xl:inline-flex")}
                >
                  {isArabic ? "إزاي بتشتغل" : "How it works"}
                </Link>
              </nav>
            </div>

            {/* END: Player-focused auth on Home ("Create account" + "Sign in"); owner entry on other routes */}
            <div className="flex shrink-0 items-center gap-1 sm:gap-1.5 xl:gap-2">
              {isPlayerLandingHeader ? (
                isAuthenticated ? (
                  <Link
                    href={loginHref}
                    className="inline-flex min-h-[40px] items-center justify-center rounded-[var(--sf-radius-control)] border border-white/30 bg-white/[0.1] px-3 text-[12px] font-bold whitespace-nowrap text-white backdrop-blur-[2px] transition-colors hover:bg-white/20 focus-visible:outline-white sm:min-h-[42px] sm:px-4 sm:text-sm"
                  >
                    {authCopy.navAccountLabel}
                  </Link>
                ) : (
                  <>
                    <Link
                      href={loginHref}
                      className="hidden min-h-[40px] items-center justify-center rounded-[var(--sf-radius-control)] px-2.5 text-[13px] font-semibold whitespace-nowrap text-white/90 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-white sm:inline-flex xl:px-3 xl:text-sm"
                    >
                      {authCopy.navSignIn}
                    </Link>
                    <Link
                      href={registerHref}
                      className="inline-flex min-h-[40px] items-center justify-center rounded-[var(--sf-radius-control)] border border-white/30 bg-white/[0.08] px-3 text-[12px] font-bold whitespace-nowrap text-white backdrop-blur-[2px] transition-colors hover:bg-white/18 focus-visible:outline-white sm:min-h-[42px] sm:px-4 sm:text-[13px] xl:text-sm"
                    >
                      {isArabic ? "إنشاء حساب" : "Create account"}
                    </Link>
                  </>
                )
              ) : (
                <>
                  <Link
                    href={venuesHref}
                    aria-current={activeRoute === "for-venues" ? "page" : undefined}
                    className={twMerge(
                      "inline-flex min-h-[40px] items-center justify-center rounded-[var(--sf-radius-control)] px-2.5 text-[11px] font-bold whitespace-nowrap transition-colors sm:min-h-[42px] sm:px-3.5 sm:text-[13px] xl:px-4 xl:text-sm",
                      isHomeHeroHeader
                        ? activeRoute === "for-venues"
                          ? "border border-[#CBFA53]/50 bg-[#CBFA53]/15 text-[#CBFA53] focus-visible:outline-white"
                          : "border border-white/30 bg-white/[0.06] text-white backdrop-blur-[2px] hover:bg-white/15 focus-visible:outline-white"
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
                      "hidden min-h-[40px] items-center justify-center rounded-[var(--sf-radius-control)] px-2.5 text-[13px] font-semibold whitespace-nowrap transition-colors sm:inline-flex xl:px-3 xl:text-sm",
                      isHomeHeroHeader
                        ? isAuthenticated || activeRoute === "login"
                          ? "bg-white/12 font-bold text-white focus-visible:outline-white"
                          : "text-white/90 hover:bg-white/10 hover:text-white focus-visible:outline-white"
                        : isAuthenticated || activeRoute === "login"
                        ? "bg-[var(--sf-surface-selected)] font-bold text-[var(--sf-action)]"
                        : "text-[var(--sf-text-secondary)] hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-text)]"
                    )}
                  >
                    {isAuthenticated ? authCopy.navAccountLabel : authCopy.navSignIn}
                  </Link>
                </>
              )}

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
                  {isArabic ? (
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
                    <Link href={footballHref} className="hover:underline">
                      {isArabic ? "كرة قدم" : "Football"}
                    </Link>
                  </li>
                  <li>
                    <Link href={padelHref} className="hover:underline">
                      {isArabic ? "بادل" : "Padel"}
                    </Link>
                  </li>
                </ul>
              </div>

              <div className="space-y-2">
                <h2 className="text-xs font-bold text-[var(--sf-accent)]">
                  {copy.footerCitiesHeading}
                </h2>
                <ul className="space-y-1.5 text-[#F3F7F2]">
                  {cities.map((c) => (
                    <li key={c.key}>
                      <Link href={c.href} className="hover:underline">
                        {c.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2">
                <h2 className="text-xs font-bold text-[var(--sf-accent)]">
                  {help.footerAboutHeading}
                </h2>
                <ul className="space-y-1.5 text-[#F3F7F2]">
                  <li>
                    <Link
                      href={aboutHref}
                      className="rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    >
                      {help.navAbout}
                    </Link>
                  </li>
                  <li>
                    <Link
                      href={faqHref}
                      className="rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    >
                      {help.navFaq}
                    </Link>
                  </li>
                  <li>
                    <Link
                      href={contactHref}
                      className="rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    >
                      {help.navContact}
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
                    <Link href={applyHref} className="hover:underline">
                      {isArabic ? "قدّم طلب تسجيل ملعبك" : "Apply to list venue"}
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
        <nav aria-label={copy.navMainAria} className="flex flex-col gap-5">
          {/* Primary discovery */}
          <div className="flex flex-col gap-1.5">
            <Link
              href={homeHref}
              onClick={() => setDrawerOpen(false)}
              className={twMerge(
                "sf-touch-target flex items-center rounded-[var(--sf-radius-control)] px-4 text-sm font-semibold",
                activeRoute === "home"
                  ? "bg-[var(--sf-surface-selected)] font-bold text-[var(--sf-action)]"
                  : "text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
              )}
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
              href={footballHref}
              onClick={() => setDrawerOpen(false)}
              className="sf-touch-target flex items-center rounded-[var(--sf-radius-control)] px-4 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
            >
              {isArabic ? "كرة القدم" : "Football"}
            </Link>
            <Link
              href={padelHref}
              onClick={() => setDrawerOpen(false)}
              className="sf-touch-target flex items-center rounded-[var(--sf-radius-control)] px-4 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
            >
              {isArabic ? "بادل" : "Padel"}
            </Link>
            <Link
              href={howItWorksHref}
              onClick={() => setDrawerOpen(false)}
              className="sf-touch-target flex items-center rounded-[var(--sf-radius-control)] px-4 text-sm font-semibold text-[var(--sf-text-secondary)] hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-text)]"
            >
              {isArabic ? "إزاي بتشتغل" : "How it works"}
            </Link>
            <Link
              href={aboutHref}
              onClick={() => setDrawerOpen(false)}
              className={twMerge(
                "sf-touch-target flex items-center rounded-[var(--sf-radius-control)] px-4 text-sm font-semibold",
                activeRoute === "about"
                  ? "bg-[var(--sf-surface-selected)] font-bold text-[var(--sf-action)]"
                  : "text-[var(--sf-text-secondary)] hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-text)]"
              )}
            >
              {help.navAbout}
            </Link>
            <Link
              href={faqHref}
              onClick={() => setDrawerOpen(false)}
              className="sf-touch-target flex items-center rounded-[var(--sf-radius-control)] px-4 text-sm font-semibold text-[var(--sf-text-secondary)] hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-text)]"
            >
              {help.navFaq}
            </Link>
            <Link
              href={contactHref}
              onClick={() => setDrawerOpen(false)}
              className={twMerge(
                "sf-touch-target flex items-center rounded-[var(--sf-radius-control)] px-4 text-sm font-semibold",
                activeRoute === "contact"
                  ? "bg-[var(--sf-surface-selected)] font-bold text-[var(--sf-action)]"
                  : "text-[var(--sf-text-secondary)] hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-text)]"
              )}
            >
              {help.navContact}
            </Link>
          </div>

          {/* Cities quick pills */}
          <div className="space-y-2 border-t border-[var(--sf-divider)] pt-4">
            <p className="px-1 text-xs font-bold text-[var(--sf-text-secondary)]">
              {isArabic ? "تصفّح حسب المدينة" : "Browse by city"}
            </p>
            <div className="flex flex-wrap gap-2">
              {cities.map((c) => (
                <Link
                  key={c.key}
                  href={c.href}
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex min-h-[40px] items-center rounded-full border border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-4 text-xs font-bold text-[var(--sf-text)] hover:border-[var(--sf-action)] hover:text-[var(--sf-action)]"
                >
                  {c.label}
                </Link>
              ))}
            </div>
          </div>

          {/* Account (prioritized on Home!) */}
          <div className="flex flex-col gap-2 border-t border-[var(--sf-divider)] pt-4">
            <p className="px-1 text-xs font-bold text-[var(--sf-text-secondary)]">
              {isArabic ? "حسابك" : "Your account"}
            </p>
            {isAuthenticated ? (
              <Link
                href={loginHref}
                onClick={() => setDrawerOpen(false)}
                className="sf-touch-target flex items-center rounded-[var(--sf-radius-control)] bg-[#062320] px-4 text-sm font-bold text-[#CBFA53]"
              >
                {authCopy.navAccountLabel}
              </Link>
            ) : (
              <>
                <Link
                  href={registerHref}
                  onClick={() => setDrawerOpen(false)}
                  className="sf-touch-target flex items-center rounded-[var(--sf-radius-control)] bg-[#062320] px-4 text-sm font-bold text-[#CBFA53]"
                >
                  {isArabic ? "إنشاء حساب" : "Create account"}
                </Link>
                <Link
                  href={loginHref}
                  onClick={() => setDrawerOpen(false)}
                  className="sf-touch-target flex items-center rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] px-4 text-sm font-semibold text-[var(--sf-action)] hover:bg-[var(--sf-surface-selected)]"
                >
                  {authCopy.navSignIn}
                </Link>
              </>
            )}
          </div>

          {/* Owners — prominent on non-home routes, subtle secondary link on player homepage */}
          {isPlayerLandingHeader ? (
            <div className="border-t border-[var(--sf-divider)] pt-3">
              <Link
                href={venuesHref}
                onClick={() => setDrawerOpen(false)}
                className="inline-flex min-h-[40px] items-center gap-1.5 px-1 text-xs font-semibold text-[var(--sf-text-secondary)] hover:text-[var(--sf-action)]"
              >
                <span>
                  {isArabic ? "عندك ملعب؟ صفحة أصحاب الملاعب" : "Own a venue? For venues"}
                </span>
                <span aria-hidden="true" className="rtl:rotate-180">
                  →
                </span>
              </Link>
            </div>
          ) : (
            <div className="flex flex-col gap-2 border-t border-[var(--sf-divider)] pt-4">
              <p className="px-1 text-xs font-bold text-[var(--sf-text-secondary)]">
                {copy.footerOwnersHeading}
              </p>
              <Link
                href={venuesHref}
                onClick={() => setDrawerOpen(false)}
                className="sf-touch-target flex items-center rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] px-4 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
              >
                {copy.navForVenues}
              </Link>
              <Link
                href={applyHref}
                onClick={() => setDrawerOpen(false)}
                className="sf-touch-target flex items-center rounded-[var(--sf-radius-control)] bg-[#062320] px-4 text-sm font-bold text-[#CBFA53]"
              >
                {isArabic ? "قدّم طلب تسجيل ملعبك" : "Apply to list your venue"}
              </Link>
            </div>
          )}
        </nav>
      </Sheet>
    </div>
  );
}
