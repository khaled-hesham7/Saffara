"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useState } from "react";
import { twMerge } from "tailwind-merge";
import { logoutAction } from "@/actions/auth/logout-action";
import { LocaleFlag, LocaleSwitcher } from "@/components/foundation/LocaleSwitcher";
import { ChevronDownIcon, Sheet, WhistleMark } from "@/components/suffara";
import {
  clearGuestSelectionDraft,
  persistActiveGuestSelection,
} from "@/features/discovery/selection-draft";
import type { ShellLogoutFeedback } from "@/features/discovery/components/PublicSiteShell";
import { getAuthCopy } from "@/features/identity/copy";
import type { PublicNavigationConfig, PublicRouteKey } from "../../config/navigation";
import { CalendarCheckNavIcon, LogOutNavIcon, renderNavIcon, UserNavIcon } from "./icons";

export interface MobileNavigationProps {
  isOpen: boolean;
  onClose: () => void;
  nav: PublicNavigationConfig;
  activeRoute: PublicRouteKey;
  switchLabel: string;
  isAuthenticated: boolean;
  userName?: string | null;
  onLogoutFeedback?: (feedback: ShellLogoutFeedback | null) => void;
}

/**
 * Premium RTL/LTR slide-in mobile navigation drawer:
 * - Reuses accessible Sheet (focus trap, inert background, Escape, outside click, scroll lock, restore focus).
 * - Grouped collapsible sections with smooth chevron feedback and 44px+ touch targets.
 * - Adapts cleanly for authenticated vs guest players with real sign-out.
 */
export function MobileNavigation({
  isOpen,
  onClose,
  nav,
  activeRoute,
  switchLabel,
  isAuthenticated,
  userName,
  onLogoutFeedback,
}: MobileNavigationProps) {
  const router = useRouter();
  const authCopy = getAuthCopy(nav.locale);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    setLocalError(null);
    onLogoutFeedback?.(null);
    try {
      const result = await logoutAction();
      if (!result.localCleared) {
        setLocalError(authCopy.logoutFailedTitle);
        onLogoutFeedback?.({
          tone: "danger",
          title: authCopy.logoutFailedTitle,
          body: authCopy.logoutFailedBody,
          canRetry: true,
        });
        return;
      }
      clearGuestSelectionDraft();
      if (typeof BroadcastChannel !== "undefined") {
        try {
          const ch = new BroadcastChannel("suffara_auth_events");
          ch.postMessage({ type: "signed_out" });
          ch.close();
        } catch {
          // Ignore unsupported broadcast environments
        }
      }
      if (result.uncertain) {
        onLogoutFeedback?.({
          tone: "warning",
          title: authCopy.signedOutUncertainTitle,
          body: authCopy.signedOutUncertainBody,
        });
      }
      onClose();
      router.refresh();
    } catch {
      setLocalError(authCopy.logoutFailedTitle);
      onLogoutFeedback?.({
        tone: "danger",
        title: authCopy.logoutFailedTitle,
        body: authCopy.logoutFailedBody,
        canRetry: true,
      });
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      side="start"
      title={nav.mainNavAria}
      closeLabel={nav.isArabic ? "إغلاق" : "Close"}
    >
      <div className="flex flex-col gap-5 pb-2">
        {/* Brand lockup inside drawer */}
        <div className="flex items-center gap-2.5 border-b border-[var(--sf-divider)] pb-4">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[28%] bg-[#062320] text-[#CBFA53]">
            <WhistleMark className="h-6 w-6" />
          </span>
          <span className="flex flex-col items-start leading-none">
            <span className="text-base font-extrabold text-[#062320]">
              {nav.brandNamePrimary}
            </span>
            <span
              lang={nav.isArabic ? "en" : "ar"}
              dir={nav.isArabic ? "ltr" : "rtl"}
              className="mt-0.5 text-[11px] font-semibold text-[var(--sf-text-secondary)]"
            >
              {nav.brandNameSecondary}
            </span>
          </span>
        </div>

        {/* Account block (dominant CTA when guest, clean profile card when signed in) */}
        <div className="flex flex-col gap-2">
          {isAuthenticated ? (
            <div className="rounded-[12px] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-3">
              <div className="flex items-center gap-2.5 pb-2.5">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#062320] text-xs font-extrabold text-[#CBFA53]">
                  {userName?.trim()?.slice(0, 1).toUpperCase() || (
                    <UserNavIcon className="h-4 w-4" />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-extrabold text-[var(--sf-text)]">
                    <bdi dir="auto">{userName?.trim() || nav.accountItem.label}</bdi>
                  </p>
                </div>
              </div>
              <div className="flex flex-col gap-1.5 border-t border-[var(--sf-divider)] pt-2.5">
                {nav.myBookingsItem ? (
                  <Link
                    href={nav.myBookingsItem.href}
                    aria-current={activeRoute === "bookings" ? "page" : undefined}
                    onClick={onClose}
                    className={twMerge(
                      "sf-touch-target flex items-center gap-2 rounded-[10px] px-3 text-sm font-semibold",
                      activeRoute === "bookings"
                        ? "bg-[var(--sf-surface-selected)] font-bold text-[var(--sf-action)]"
                        : "bg-white text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
                    )}
                  >
                    <CalendarCheckNavIcon className="h-4 w-4 text-[var(--sf-action)]" />
                    <span>{nav.myBookingsItem.label}</span>
                  </Link>
                ) : null}
                <Link
                  href={nav.accountItem.href}
                  onClick={onClose}
                  className="sf-touch-target flex items-center gap-2 rounded-[10px] bg-white px-3 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
                >
                  <UserNavIcon className="h-4 w-4 text-[var(--sf-action)]" />
                  <span>{nav.accountItem.label}</span>
                </Link>
                {localError ? (
                  <p
                    role="alert"
                    className="rounded-[8px] bg-[#FEF2F4] px-3 py-2 text-xs font-semibold text-[var(--sf-danger)]"
                  >
                    {localError}
                  </p>
                ) : null}
                <button
                  type="button"
                  disabled={isLoggingOut}
                  onClick={() => void handleLogout()}
                  className="sf-touch-target flex w-full items-center gap-2 rounded-[10px] px-3 text-start text-sm font-semibold text-[var(--sf-danger)] hover:bg-[#FEF2F4] disabled:opacity-60"
                >
                  <LogOutNavIcon className="h-4 w-4" />
                  <span>{isLoggingOut ? nav.signingOutLabel : nav.signOutLabel}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2">
              <Link
                href={nav.registerItem.href}
                onClick={() => {
                  persistActiveGuestSelection();
                  onClose();
                }}
                className="sf-touch-target flex items-center justify-center rounded-[10px] bg-[#062320] px-4 text-sm font-extrabold text-[#CBFA53] transition-opacity hover:opacity-95"
              >
                {nav.registerItem.label}
              </Link>
              <Link
                href={nav.signInItem.href}
                onClick={() => {
                  persistActiveGuestSelection();
                  onClose();
                }}
                className="sf-touch-target flex items-center justify-center rounded-[10px] border border-[var(--sf-border-control)] bg-white px-4 text-sm font-bold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
              >
                {nav.signInItem.label}
              </Link>
            </div>
          )}
        </div>

        {/* Primary top links */}
        <nav aria-label={nav.mainNavAria} className="flex flex-col gap-1">
          <Link
            href={nav.homeItem.href}
            aria-current={activeRoute === "home" ? "page" : undefined}
            onClick={onClose}
            className={twMerge(
              "sf-touch-target flex items-center rounded-[10px] px-3.5 text-sm font-bold transition-colors",
              activeRoute === "home"
                ? "bg-[var(--sf-surface-selected)] text-[var(--sf-action)]"
                : "text-[var(--sf-text)] hover:bg-[var(--sf-canvas)]"
            )}
          >
            {nav.homeItem.label}
          </Link>

          <Link
            href={nav.exploreItem.href}
            aria-current={activeRoute === "explore" ? "page" : undefined}
            onClick={onClose}
            className={twMerge(
              "sf-touch-target flex items-center rounded-[10px] px-3.5 text-sm font-bold transition-colors",
              activeRoute === "explore"
                ? "bg-[var(--sf-surface-selected)] text-[var(--sf-action)]"
                : "bg-[var(--sf-action)] text-white"
            )}
          >
            {nav.exploreItem.label}
          </Link>

          {/* Collapsible Sports */}
          <details open className="group mt-1 rounded-[12px] border border-[var(--sf-divider)] bg-[var(--sf-canvas)]/60">
            <summary className="sf-touch-target flex cursor-pointer list-none items-center justify-between px-3.5 text-sm font-bold text-[var(--sf-text)] marker:hidden [&::-webkit-details-marker]:hidden">
              <span>{nav.sportsLabel}</span>
              <ChevronDownIcon className="h-4 w-4 text-[var(--sf-text-secondary)] transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
            </summary>
            <div className="flex flex-col gap-0.5 px-2 pb-2">
              {nav.sportsItems.map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={onClose}
                  className="flex min-h-[42px] items-center gap-2.5 rounded-[10px] px-2.5 text-sm font-semibold text-[var(--sf-text)] hover:bg-white"
                >
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-[7px] bg-[var(--sf-surface-selected)] text-[var(--sf-action)]">
                    {renderNavIcon(item.icon, "h-3.5 w-3.5")}
                  </span>
                  <span>{item.label}</span>
                </Link>
              ))}
            </div>
          </details>

          {/* Collapsible Cities */}
          <details className="group rounded-[12px] border border-[var(--sf-divider)] bg-[var(--sf-canvas)]/60">
            <summary className="sf-touch-target flex cursor-pointer list-none items-center justify-between px-3.5 text-sm font-bold text-[var(--sf-text)] marker:hidden [&::-webkit-details-marker]:hidden">
              <span>{nav.citiesLabel}</span>
              <ChevronDownIcon className="h-4 w-4 text-[var(--sf-text-secondary)] transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
            </summary>
            <div className="flex flex-wrap gap-2 px-3 pb-3 pt-1">
              {nav.citiesItems.map((item) => (
                <Link
                  key={item.id}
                  href={item.href}
                  onClick={onClose}
                  className="inline-flex min-h-[40px] items-center rounded-full border border-[var(--sf-divider)] bg-white px-4 text-xs font-bold text-[var(--sf-text)] hover:border-[var(--sf-action)] hover:text-[var(--sf-action)]"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </details>

          {/* Collapsible About Suffara */}
          <details className="group rounded-[12px] border border-[var(--sf-divider)] bg-[var(--sf-canvas)]/60">
            <summary className="sf-touch-target flex cursor-pointer list-none items-center justify-between px-3.5 text-sm font-bold text-[var(--sf-text)] marker:hidden [&::-webkit-details-marker]:hidden">
              <span>{nav.aboutLabel}</span>
              <ChevronDownIcon className="h-4 w-4 text-[var(--sf-text-secondary)] transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
            </summary>
            <div className="flex flex-col gap-0.5 px-2 pb-2">
              {nav.aboutItems.map((item) => {
                const isActive = Boolean(item.activeMatch && item.activeMatch === activeRoute);
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    onClick={onClose}
                    className={twMerge(
                      "flex min-h-[42px] items-center gap-2.5 rounded-[10px] px-2.5 text-sm font-semibold",
                      isActive
                        ? "bg-[var(--sf-surface-selected)] font-bold text-[var(--sf-action)]"
                        : "text-[var(--sf-text-secondary)] hover:bg-white hover:text-[var(--sf-text)]"
                    )}
                  >
                    {renderNavIcon(item.icon, "h-4 w-4 text-[var(--sf-action)]")}
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </details>

          <Link
            href={nav.contactItem.href}
            aria-current={activeRoute === "contact" ? "page" : undefined}
            onClick={onClose}
            className={twMerge(
              "sf-touch-target mt-1 flex items-center gap-2.5 rounded-[10px] px-3.5 text-sm font-semibold transition-colors",
              activeRoute === "contact"
                ? "bg-[var(--sf-surface-selected)] font-bold text-[var(--sf-action)]"
                : "text-[var(--sf-text)] hover:bg-[var(--sf-canvas)]"
            )}
          >
            {renderNavIcon("mail", "h-4 w-4 text-[var(--sf-action)]")}
            <span>{nav.contactItem.label}</span>
          </Link>
        </nav>

        {/* Secondary owner entry */}
        <div className="border-t border-[var(--sf-divider)] pt-4">
          <Link
            href={nav.venueEntryItem.href}
            onClick={onClose}
            className="sf-touch-target flex items-center justify-between rounded-[10px] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-3.5 text-sm font-semibold text-[var(--sf-text)] hover:border-[var(--sf-action)]/40 hover:text-[var(--sf-action)]"
          >
            <span>{nav.venueEntryItem.label}</span>
            <span aria-hidden="true" className="text-[var(--sf-action)] rtl:rotate-180">
              →
            </span>
          </Link>
        </div>

        {/* Language switcher footer row inside drawer */}
        <div className="flex items-center justify-between border-t border-[var(--sf-divider)] pt-3">
          <span className="text-xs font-semibold text-[var(--sf-text-secondary)]">
            {nav.isArabic ? "اللغة" : "Language"}
          </span>
          <Suspense
            fallback={
              <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                <LocaleFlag locale={nav.locale} />
                {nav.isArabic ? "العربية" : "English"}
              </span>
            }
          >
            <LocaleSwitcher
              currentLocale={nav.locale}
              label={switchLabel}
              className="min-h-[40px] border border-[var(--sf-divider)] bg-white px-2.5 text-xs font-bold text-[var(--sf-text)]"
            />
          </Suspense>
        </div>
      </div>
    </Sheet>
  );
}
