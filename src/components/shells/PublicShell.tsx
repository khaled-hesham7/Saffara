"use client";

import { useState, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { Sheet, WhistleMark } from "@/components/suffara";
import {
  getPublicPrimaryNav,
  getWorkspaceHomeRoute,
  type AccessContext,
  type AppRouteKey,
} from "@/features/identity/access";
import { AccountMenu } from "./AccountMenu";
import { MenuIcon, NavGlyph } from "./ShellIcons";
import type { ShellCopy } from "./shell-copy";
import type { ShellNavigationEvent } from "./shell-types";

export interface PublicShellProps {
  context: AccessContext;
  copy: ShellCopy;
  activeRoute: AppRouteKey;
  languageControl?: ReactNode;
  onNavigate?: (event: ShellNavigationEvent) => void;
  onSignOut?: () => void;
  children: ReactNode;
  className?: string;
}

/**
 * Custom Suffara Public & Player Shell (D09 + D13 + D31 Floodlights).
 * - Keeps BOTH primary actions (Find a pitch & List your venue) visible on
 *   desktop AND narrow phone screens without hiding them inside a menu.
 * - Never flashes unauthorized private links while identity is loading.
 */
export function PublicShell({
  context,
  copy,
  activeRoute,
  languageControl,
  onNavigate,
  onSignOut,
  children,
  className,
}: PublicShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const primaryNav = getPublicPrimaryNav();
  const isLoading = context.status === "loading";
  const isSignedIn = !isLoading && context.role !== "guest";
  const workspaceHome = getWorkspaceHomeRoute(context);

  const handleNavClick = (routeId: AppRouteKey, href: string) => {
    setDrawerOpen(false);
    onNavigate?.({ routeId, href });
  };

  return (
    <div className={twMerge("flex min-h-[24rem] flex-col bg-[var(--sf-canvas)] text-[var(--sf-text)]", className)}>
      <header
        className="border-b border-[var(--sf-divider)] bg-[var(--sf-surface)]"
        style={{ boxShadow: "var(--sf-shadow-nav)" }}
      >
        <div className="mx-auto flex max-w-[var(--sf-container-public)] flex-col gap-2 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between gap-3">
            {/* Brand + mobile drawer trigger */}
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                aria-label={copy.menuOpenLabel}
                onClick={() => setDrawerOpen(true)}
                className="sf-touch-target inline-flex shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)] lg:hidden"
              >
                <MenuIcon className="h-5 w-5" />
              </button>

              <button
                type="button"
                onClick={() => handleNavClick("home", "/")}
                className="inline-flex min-h-[44px] items-center gap-2.5 rounded-[var(--sf-radius-control)] pe-2 text-start hover:opacity-90"
              >
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] text-[var(--sf-on-action)]">
                  <WhistleMark className="h-5 w-5" />
                </span>
                <span className="sf-bidi-isolate text-base font-bold text-[var(--sf-text)]" lang="en">
                  {copy.brandName}
                </span>
              </button>
            </div>

            {/* Desktop equal-weight primary navigation */}
            <nav aria-label={copy.mainNavLabel} className="hidden items-center gap-2 lg:flex">
              {primaryNav.map((item) => {
                const active = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => handleNavClick(item.id, item.href)}
                    className={twMerge(
                      "sf-touch-target inline-flex min-w-[9.5rem] items-center justify-center gap-2 rounded-[var(--sf-radius-control)] border px-4 text-sm font-semibold transition-colors duration-[var(--sf-duration-hover)]",
                      item.id === "explore"
                        ? active
                          ? "border-[var(--sf-action)] bg-[var(--sf-action-pressed)] text-[var(--sf-on-action)]"
                          : "border-transparent bg-[var(--sf-action)] text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
                        : active
                        ? "border-2 border-[var(--sf-call)] bg-[var(--sf-surface-selected)] text-[var(--sf-text)]"
                        : "border-[var(--sf-border-control)] bg-[var(--sf-surface)] text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
                    )}
                  >
                    <NavGlyph kind={item.icon} className="h-4 w-4 shrink-0" />
                    <span>{copy.routeLabels[item.id]}</span>
                  </button>
                );
              })}
            </nav>

            {/* Locale + identity controls */}
            <div className="flex shrink-0 items-center gap-2">
              {languageControl}

              {isLoading ? (
                <span
                  role="status"
                  aria-live="polite"
                  className="inline-flex min-h-[44px] items-center rounded-[var(--sf-radius-control)] border border-dashed border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-3 text-xs font-medium text-[var(--sf-text-secondary)]"
                >
                  {copy.identityLoadingLabel}
                </span>
              ) : isSignedIn ? (
                <AccountMenu
                  userName={context.userName ?? copy.myAccountLabel}
                  workspaceLabel={workspaceHome ? copy.workspaceShortcutLabel : undefined}
                  copy={copy}
                  onAccount={() => handleNavClick("account", "/account")}
                  onWorkspace={
                    workspaceHome
                      ? () => handleNavClick(workspaceHome.id, workspaceHome.href)
                      : undefined
                  }
                  onSignOut={onSignOut}
                />
              ) : (
                <div className="hidden items-center gap-2 sm:flex">
                  <button
                    type="button"
                    onClick={() => handleNavClick("login", "/login")}
                    className="sf-touch-target inline-flex items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-3.5 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
                  >
                    {copy.signInLabel}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Mobile & tablet equal-weight primary CTAs (always visible, never buried in menu per D13) */}
          <nav
            aria-label={copy.mainNavLabel}
            className="grid grid-cols-2 gap-2 lg:hidden"
          >
            {primaryNav.map((item) => {
              const active = activeRoute === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => handleNavClick(item.id, item.href)}
                  className={twMerge(
                    "sf-touch-target inline-flex items-center justify-center gap-1.5 rounded-[var(--sf-radius-control)] border px-2 text-xs font-semibold sm:text-sm",
                    item.id === "explore"
                      ? "border-transparent bg-[var(--sf-action)] text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
                      : "border-[var(--sf-border-control)] bg-[var(--sf-surface)] text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
                  )}
                >
                  <NavGlyph kind={item.icon} className="h-4 w-4 shrink-0" />
                  <span className="truncate">{copy.routeLabels[item.id]}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[var(--sf-container-public)] flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8"
      >
        {children}
      </main>

      {/* Mobile navigation drawer anchored at logical start */}
      <Sheet
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        side="start"
        title={copy.drawerTitle}
        closeLabel={copy.menuCloseLabel}
      >
        <div className="flex flex-col gap-2">
          {primaryNav.map((item) => {
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => handleNavClick(item.id, item.href)}
                className={twMerge(
                  "flex min-h-[44px] w-full items-center gap-3 rounded-[var(--sf-radius-control)] px-3 text-start text-sm font-semibold",
                  active
                    ? "border-s-4 border-s-[var(--sf-action)] bg-[var(--sf-surface-selected)] text-[var(--sf-action)]"
                    : "text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
                )}
              >
                <NavGlyph kind={item.icon} className="h-5 w-5 shrink-0" />
                <span>{copy.routeLabels[item.id]}</span>
              </button>
            );
          })}

          <div className="my-2 border-t border-[var(--sf-divider)]" />

          {isLoading ? (
            <p className="px-3 text-sm text-[var(--sf-text-secondary)]">
              {copy.identityLoadingLabel}
            </p>
          ) : isSignedIn ? (
            <>
              {workspaceHome ? (
                <button
                  type="button"
                  onClick={() => handleNavClick(workspaceHome.id, workspaceHome.href)}
                  className="flex min-h-[44px] w-full items-center gap-3 rounded-[var(--sf-radius-control)] px-3 text-start text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
                >
                  <NavGlyph kind="schedule" className="h-5 w-5 shrink-0" />
                  <span>{copy.workspaceShortcutLabel}</span>
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => handleNavClick("account", "/account")}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-[var(--sf-radius-control)] px-3 text-start text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
              >
                <NavGlyph kind="account" className="h-5 w-5 shrink-0" />
                <span>{copy.myAccountLabel}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onSignOut?.();
                }}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-[var(--sf-radius-control)] px-3 text-start text-sm font-semibold text-[var(--sf-danger)] hover:bg-[var(--sf-surface-selected)]"
              >
                <span>{copy.signOutLabel}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleNavClick("login", "/login")}
                className="flex min-h-[44px] w-full items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-4 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
              >
                {copy.signInLabel}
              </button>
              <button
                type="button"
                onClick={() => handleNavClick("register", "/register")}
                className="flex min-h-[44px] w-full items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-surface-selected)] px-4 text-sm font-semibold text-[var(--sf-action)] hover:opacity-90"
              >
                {copy.registerLabel}
              </button>
            </>
          )}
        </div>
      </Sheet>
    </div>
  );
}
