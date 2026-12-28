"use client";

import Link from "next/link";
import { twMerge } from "tailwind-merge";
import type { PublicNavigationConfig, PublicRouteKey } from "../../config/navigation";
import { NavigationDropdown } from "./NavigationDropdown";

export interface DesktopNavigationProps {
  nav: PublicNavigationConfig;
  activeRoute: PublicRouteKey;
  onDarkSurface: boolean;
}

/**
 * Balanced desktop center navigation:
 * - At 1280px+ (xl): Home, Pitches, Sports▾, Cities▾, About▾, Contact.
 * - At 1024–1279px (lg): Home, Pitches, Sports▾, Cities▾, More▾ (prevents wrapping/crowding).
 */
export function DesktopNavigation({
  nav,
  activeRoute,
  onDarkSurface,
}: DesktopNavigationProps) {
  const linkClass = (isActive: boolean) =>
    twMerge(
      "relative inline-flex min-h-[40px] items-center whitespace-nowrap rounded-[10px] px-2.5 text-[13px] font-semibold transition-colors duration-150 xl:px-3 xl:text-[13.5px]",
      onDarkSurface
        ? isActive
          ? "text-white focus-visible:outline-white"
          : "text-white/90 hover:bg-white/10 hover:text-white focus-visible:outline-white"
        : isActive
        ? "font-bold text-[var(--sf-action)]"
        : "text-[var(--sf-text-secondary)] hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-text)]"
    );

  const renderUnderline = (isActive: boolean) =>
    isActive ? (
      <span
        aria-hidden="true"
        className={twMerge(
          "pointer-events-none absolute inset-x-2.5 bottom-1 h-[2px] rounded-full transition-colors duration-150",
          onDarkSurface ? "bg-[#CBFA53]" : "bg-[var(--sf-action)]"
        )}
      />
    ) : null;

  return (
    <nav
      aria-label={nav.mainNavAria}
      className="hidden items-center justify-center gap-0.5 lg:flex xl:gap-1"
    >
      <Link
        href={nav.homeItem.href}
        aria-current={activeRoute === "home" ? "page" : undefined}
        className={linkClass(activeRoute === "home")}
      >
        <span>{nav.homeItem.label}</span>
        {renderUnderline(activeRoute === "home")}
      </Link>

      <Link
        href={nav.exploreItem.href}
        aria-current={activeRoute === "explore" ? "page" : undefined}
        className={linkClass(activeRoute === "explore")}
      >
        <span>{nav.exploreItem.label}</span>
        {renderUnderline(activeRoute === "explore")}
      </Link>

      <NavigationDropdown
        label={nav.sportsLabel}
        items={nav.sportsItems}
        activeRoute={activeRoute}
        onDarkSurface={onDarkSurface}
      />

      <NavigationDropdown
        label={nav.citiesLabel}
        items={nav.citiesItems}
        footerLink={nav.browseAllPitchesItem}
        activeRoute={activeRoute}
        onDarkSurface={onDarkSurface}
      />

      {/* Full About▾ + Contact at xl+ */}
      <div className="hidden items-center gap-1 xl:flex">
        <NavigationDropdown
          label={nav.aboutLabel}
          items={nav.aboutItems}
          activeRoute={activeRoute}
          onDarkSurface={onDarkSurface}
        />

        <Link
          href={nav.contactItem.href}
          aria-current={activeRoute === "contact" ? "page" : undefined}
          className={linkClass(activeRoute === "contact")}
        >
          <span>{nav.contactItem.label}</span>
          {renderUnderline(activeRoute === "contact")}
        </Link>
      </div>

      {/* Grouped More▾ at 1024–1279px so header never crowds or wraps */}
      <div className="flex items-center xl:hidden">
        <NavigationDropdown
          label={nav.moreLabel}
          items={[...nav.aboutItems, nav.contactItem]}
          activeRoute={activeRoute}
          onDarkSurface={onDarkSurface}
          align="end"
        />
      </div>
    </nav>
  );
}
