"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { twMerge } from "tailwind-merge";
import { LocaleFlag, LocaleSwitcher } from "@/components/foundation/LocaleSwitcher";
import { MenuIcon } from "@/components/shells/ShellIcons";
import { WhistleMark } from "@/components/suffara";
import { persistActiveGuestSelection } from "@/features/discovery/selection-draft";
import type { ShellLogoutFeedback } from "@/features/discovery/components/PublicSiteShell";
import type { PublicNavigationConfig, PublicRouteKey } from "../../config/navigation";
import { DesktopNavigation } from "./DesktopNavigation";
import { MobileNavigation } from "./MobileNavigation";
import { PlayerAccountMenu } from "./PlayerAccountMenu";

export interface PublicNavbarProps {
  nav: PublicNavigationConfig;
  activeRoute: PublicRouteKey;
  switchLabel: string;
  isAuthenticated: boolean;
  userName?: string | null;
  transparentHeroHeader: boolean;
  showReviewBanner: boolean;
  onLogoutFeedback?: (feedback: ShellLogoutFeedback | null) => void;
}

/**
 * Premium Floodlights public navigation bar:
 * - Zero layout shift with smooth compact scroll transition.
 * - Hero pages start dark translucent over photography, morphing smoothly into a crisp solid white bar on scroll.
 * - Internal pages stay solid white with refined shadow elevation on scroll.
 * - Single visually dominant player action (Create account); venue registration stays secondary.
 */
export function PublicNavbar({
  nav,
  activeRoute,
  switchLabel,
  isAuthenticated,
  userName,
  transparentHeroHeader,
  showReviewBanner,
  onLogoutFeedback,
}: PublicNavbarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const updateScroll = () => setIsScrolled(window.scrollY > 36);
    updateScroll();
    window.addEventListener("scroll", updateScroll, { passive: true });
    return () => window.removeEventListener("scroll", updateScroll);
  }, []);

  const onDarkSurface = transparentHeroHeader && !isScrolled;

  const headerPositionClass = transparentHeroHeader
    ? showReviewBanner
      ? isScrolled
        ? "fixed inset-x-0 top-0"
        : "absolute inset-x-0 top-0"
      : "fixed inset-x-0 top-0"
    : "sticky top-0";

  const languageControl = (
    <Suspense
      fallback={
        <Link
          href={nav.isArabic ? "/en" : "/"}
          className={twMerge(
            "inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-1.5 rounded-[10px] px-2 text-xs font-bold transition-colors",
            onDarkSurface
              ? "text-white/95 hover:bg-white/10"
              : "text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
          )}
        >
          <LocaleFlag locale={nav.locale} />
          <span className="hidden sm:inline">{nav.isArabic ? "AR" : "EN"}</span>
        </Link>
      }
    >
      <LocaleSwitcher
        currentLocale={nav.locale}
        label={switchLabel}
        className={twMerge(
          "min-h-[40px] border-0 bg-transparent px-1.5 text-xs font-bold shadow-none sm:px-2",
          onDarkSurface
            ? "text-white/95 hover:bg-white/10 hover:text-white focus-visible:outline-white"
            : "text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
        )}
      />
    </Suspense>
  );

  return (
    <>
      <header
        data-scrolled={isScrolled ? "true" : "false"}
        data-surface={onDarkSurface ? "hero" : "solid"}
        className={twMerge(
          "z-[var(--sf-z-header)] w-full transition-[background-color,border-color,box-shadow,color] duration-200 motion-reduce:transition-none",
          headerPositionClass,
          onDarkSurface
            ? "border-b border-white/12 bg-[#062320]/45 text-white backdrop-blur-[8px]"
            : isScrolled
            ? "border-b border-[var(--sf-divider)] bg-white/96 text-[var(--sf-text)] shadow-[0_6px_24px_rgba(6,35,32,0.08)] backdrop-blur-md"
            : "border-b border-[var(--sf-divider)] bg-white/98 text-[var(--sf-text)] backdrop-blur-sm"
        )}
      >
        <div
          className={twMerge(
            "mx-auto flex max-w-[var(--sf-container-public)] items-center justify-between gap-1.5 px-2.5 transition-[height] duration-200 motion-reduce:transition-none sm:gap-2 sm:px-6 lg:grid lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:gap-4 lg:px-8",
            isScrolled ? "h-[3.75rem] sm:h-[4rem]" : "h-[4.25rem] sm:h-[4.5rem]"
          )}
        >
          {/* START: Mobile menu + Official Suffara logo lockup */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              aria-label={nav.isArabic ? "فتح القائمة" : "Open menu"}
              onClick={() => setDrawerOpen(true)}
              className={twMerge(
                "sf-touch-target inline-flex shrink-0 items-center justify-center rounded-[10px] transition-colors lg:hidden",
                onDarkSurface
                  ? "text-white hover:bg-white/10 focus-visible:outline-white"
                  : "text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
              )}
            >
              <MenuIcon className="h-5 w-5" />
            </button>

            <Link
              href={nav.brandHref}
              className={twMerge(
                "inline-flex min-h-[42px] shrink-0 items-center gap-2 rounded-[10px] pe-1 transition-opacity hover:opacity-90 sm:gap-2.5",
                onDarkSurface ? "focus-visible:outline-white" : ""
              )}
            >
              <span
                className={twMerge(
                  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[28%] transition-colors duration-200 sm:h-10 sm:w-10",
                  onDarkSurface
                    ? "bg-[#CBFA53] text-[#062320]"
                    : "bg-[#062320] text-[#CBFA53]"
                )}
              >
                <WhistleMark className="h-[22px] w-[22px] sm:h-[24px] sm:w-[24px]" />
              </span>
              <span className="flex flex-col items-start leading-none">
                <span
                  className={twMerge(
                    "text-[15px] font-extrabold leading-[1.08] tracking-tight transition-colors duration-200 sm:text-[17.5px]",
                    onDarkSurface ? "text-white" : "text-[#062320]"
                  )}
                >
                  {nav.brandNamePrimary}
                </span>
                <span
                  lang={nav.isArabic ? "en" : "ar"}
                  dir={nav.isArabic ? "ltr" : "rtl"}
                  className={twMerge(
                    "sf-bidi-isolate mt-0.5 text-[10px] font-semibold transition-colors duration-200 sm:text-[10.5px]",
                    onDarkSurface ? "text-white/85" : "text-[#062320]/75"
                  )}
                >
                  {nav.brandNameSecondary}
                </span>
              </span>
            </Link>
          </div>

          {/* CENTER: Balanced desktop links & dropdowns */}
          <DesktopNavigation
            nav={nav}
            activeRoute={activeRoute}
            onDarkSurface={onDarkSurface}
          />

          {/* END: Secondary venue entry + Auth (or PlayerAccountMenu) + Language dropdown */}
          <div className="flex shrink-0 items-center justify-end gap-1 sm:gap-1.5 xl:gap-2">
            <Link
              href={nav.venueEntryItem.href}
              aria-current={activeRoute === "for-venues" ? "page" : undefined}
              className={twMerge(
                "hidden min-h-[38px] items-center justify-center whitespace-nowrap rounded-[10px] px-2.5 text-[12.5px] font-semibold transition-colors lg:inline-flex xl:px-3 xl:text-[13px]",
                onDarkSurface
                  ? activeRoute === "for-venues"
                    ? "bg-white/14 font-bold text-[#CBFA53] focus-visible:outline-white"
                    : "text-white/88 hover:bg-white/10 hover:text-white focus-visible:outline-white"
                  : activeRoute === "for-venues"
                  ? "bg-[var(--sf-surface-selected)] font-bold text-[var(--sf-action)]"
                  : "text-[var(--sf-text-secondary)] hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-text)]"
              )}
            >
              {nav.venueEntryItem.label}
            </Link>

            <span
              aria-hidden="true"
              className={twMerge(
                "mx-0.5 hidden h-5 w-px lg:inline-block",
                onDarkSurface ? "bg-white/20" : "bg-[var(--sf-divider)]"
              )}
            />

            {isAuthenticated ? (
              <PlayerAccountMenu
                nav={nav}
                userName={userName}
                onDarkSurface={onDarkSurface}
                onLogoutFeedback={onLogoutFeedback}
              />
            ) : (
              <>
                <Link
                  href={nav.signInItem.href}
                  aria-current={activeRoute === "login" ? "page" : undefined}
                  onClick={() => persistActiveGuestSelection()}
                  className={twMerge(
                    "hidden min-h-[38px] items-center justify-center whitespace-nowrap rounded-[10px] px-2.5 text-[12.5px] font-semibold transition-colors sm:inline-flex xl:px-3 xl:text-[13px]",
                    onDarkSurface
                      ? "text-white/92 hover:bg-white/10 hover:text-white focus-visible:outline-white"
                      : "text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
                  )}
                >
                  {nav.signInItem.label}
                </Link>

                {/* Single visually dominant player CTA */}
                <Link
                  href={nav.registerItem.href}
                  aria-current={activeRoute === "register" ? "page" : undefined}
                  onClick={() => persistActiveGuestSelection()}
                  className={twMerge(
                    "inline-flex min-h-[38px] items-center justify-center whitespace-nowrap rounded-[10px] px-2.5 text-[11.5px] font-extrabold transition-all duration-150 sm:min-h-[40px] sm:px-4 sm:text-[13px]",
                    onDarkSurface
                      ? "bg-[#CBFA53] text-[#062320] hover:brightness-95 focus-visible:outline-white"
                      : "bg-[#062320] text-[#CBFA53] hover:bg-[#092C29]"
                  )}
                >
                  {nav.isArabic ? (
                    nav.registerItem.label
                  ) : (
                    <>
                      <span className="sm:hidden">Sign up</span>
                      <span className="hidden sm:inline">{nav.registerItem.label}</span>
                    </>
                  )}
                </Link>
              </>
            )}

            {languageControl}
          </div>
        </div>
      </header>

      <MobileNavigation
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        nav={nav}
        activeRoute={activeRoute}
        switchLabel={switchLabel}
        isAuthenticated={isAuthenticated}
        userName={userName}
        onLogoutFeedback={onLogoutFeedback}
      />
    </>
  );
}
