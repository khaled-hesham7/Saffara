"use client";

import { useState, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { Button, InlineAlert, LoadingRegion, Sheet, WhistleMark } from "@/components/suffara";
import {
  canAccessRoute,
  getAdminNavItems,
  getPartnerNavItems,
  getPermittedShell,
  normalizeAccessContext,
  type AccessContext,
  type AppRouteKey,
  type NavItemDescriptor,
} from "@/features/identity/access";
import { AccountMenu } from "./AccountMenu";
import { Breadcrumbs } from "./Breadcrumbs";
import { MenuIcon, NavGlyph, PanelToggleIcon } from "./ShellIcons";
import type { ShellCopy } from "./shell-copy";
import type { BreadcrumbItem, ShellNavigationEvent } from "./shell-types";

export interface WorkspaceShellProps {
  context: AccessContext;
  copy: ShellCopy;
  activeRoute: AppRouteKey;
  breadcrumbs: readonly BreadcrumbItem[];
  languageControl?: ReactNode;
  roleLabel?: string;
  /** Optional controlled collapsed state (e.g. auto-compact when a wide table + inspector open). */
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  initialCollapsed?: boolean;
  onNavigate?: (event: ShellNavigationEvent) => void;
  onSignOut?: () => void;
  children: ReactNode;
  className?: string;
}

/**
 * Adapted TailAdmin workspace shell for Venue Operators & Platform Administrators (D09 + D31).
 * - Logical CSS alignment only (`border-e`, `border-s-4`, mirrored drawer from logical `start`).
 * - Explicit Expand/Collapse rail toggle (`264px` <-> `76px`, discoverable labels via hover & focus).
 * - Omits empty desktop rails, collapse toggles, and mobile drawers when a role has zero nav items.
 * - Keeps account & sign-out recovery actions accessible wherever policy permits.
 */
export function WorkspaceShell({
  context,
  copy,
  activeRoute,
  breadcrumbs,
  languageControl,
  roleLabel,
  collapsed: controlledCollapsed,
  onCollapsedChange,
  initialCollapsed = false,
  onNavigate,
  onSignOut,
  children,
  className,
}: WorkspaceShellProps) {
  const [internalCollapsed, setInternalCollapsed] = useState(initialCollapsed);
  const collapsed = controlledCollapsed ?? internalCollapsed;
  const setCollapsed = (next: boolean) => {
    setInternalCollapsed(next);
    onCollapsedChange?.(next);
  };
  const [drawerOpen, setDrawerOpen] = useState(false);

  const normalized = normalizeAccessContext(context);
  const shellKind = getPermittedShell(context);
  const isAdmin = shellKind === "admin";
  const isLoading = shellKind === "loading";
  const isRestrictedPartner = shellKind === "restricted_partner";

  const navItems: readonly NavItemDescriptor[] = isLoading
    ? []
    : isAdmin
    ? getAdminNavItems(context)
    : getPartnerNavItems(context);

  const hasSidebar = isLoading || navItems.length > 0;
  const canOpenAccount = canAccessRoute(context, "account").allowed;

  const navLabel = isAdmin ? copy.adminNavLabel : copy.workspaceNavLabel;
  const workspaceHeading = isAdmin
    ? copy.adminWorkspaceTitle
    : normalized.tenantName ?? copy.partnerWorkspaceTitle;

  const isEmptyActiveStaff =
    !isLoading &&
    !isAdmin &&
    !isRestrictedPartner &&
    normalized.role === "tenant_staff" &&
    navItems.length === 0;

  const isRestrictedStaff =
    isRestrictedPartner && normalized.role === "tenant_staff";

  const isRestrictedOwnerNoBilling =
    isRestrictedPartner &&
    normalized.role === "tenant_owner" &&
    navItems.length === 0;

  const handleNavClick = (routeId: AppRouteKey, href: string) => {
    setDrawerOpen(false);
    onNavigate?.({ routeId, href });
  };

  const renderNavList = (isCompactRail: boolean) => {
    if (isLoading) {
      return (
        <div className="space-y-2 p-2">
          <div className="h-9 rounded-[var(--sf-radius-control)] bg-[var(--sf-neutral-200)] animate-pulse motion-reduce:animate-none" />
          <div className="h-9 rounded-[var(--sf-radius-control)] bg-[var(--sf-neutral-200)] animate-pulse motion-reduce:animate-none" />
        </div>
      );
    }

    if (navItems.length === 0) {
      return null;
    }

    const renderItem = (item: NavItemDescriptor) => {
      const active = activeRoute === item.id;
      const label = copy.routeLabels[item.id];
      return (
        <li key={item.id} className={isCompactRail ? "group relative" : undefined}>
          <button
            type="button"
            title={isCompactRail ? label : undefined}
            aria-label={isCompactRail ? label : undefined}
            aria-current={active ? "page" : undefined}
            onClick={() => handleNavClick(item.id, item.href)}
            className={twMerge(
              "flex min-h-[44px] w-full items-center gap-3 rounded-[var(--sf-radius-control)] text-sm font-semibold transition-colors duration-[var(--sf-duration-select)]",
              isCompactRail ? "justify-center px-2" : "px-3 text-start",
              active
                ? "border-s-4 border-s-[var(--sf-action)] bg-[var(--sf-surface-selected)] text-[var(--sf-action)]"
                : "text-[var(--sf-text)] hover:bg-[var(--sf-canvas)]"
            )}
          >
            <NavGlyph kind={item.icon} className="h-5 w-5 shrink-0" />
            {isCompactRail ? null : <span className="truncate">{label}</span>}
          </button>

          {isCompactRail ? (
            <span
              role="tooltip"
              aria-hidden="true"
              className="pointer-events-none invisible absolute start-full top-1/2 z-[var(--sf-z-popover)] ms-2.5 -translate-y-1/2 whitespace-nowrap rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--sf-text)] opacity-0 transition-opacity duration-[var(--sf-duration-hover)] group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100"
              style={{ boxShadow: "var(--sf-shadow-menu)" }}
            >
              {label}
            </span>
          ) : null}
        </li>
      );
    };

    if (isAdmin) {
      return (
        <div className="space-y-2">
          {!isCompactRail ? (
            <p className="px-3 text-xs font-semibold text-[var(--sf-text-secondary)]">
              {copy.adminStatusGroupLabel}
            </p>
          ) : null}
          <ul className="flex flex-col gap-1">{navItems.map(renderItem)}</ul>
        </div>
      );
    }

    const primaryOps = navItems.filter(
      (i) => i.id !== "partner_staff" && i.id !== "partner_subscription"
    );
    const ownerControls = navItems.filter(
      (i) => i.id === "partner_staff" || i.id === "partner_subscription"
    );

    return (
      <div className="space-y-5">
        {primaryOps.length > 0 ? (
          <div className="space-y-2">
            {!isCompactRail ? (
              <p className="px-3 text-xs font-semibold text-[var(--sf-text-secondary)]">
                {copy.partnerPrimaryGroupLabel}
              </p>
            ) : null}
            <ul className="flex flex-col gap-1">{primaryOps.map(renderItem)}</ul>
          </div>
        ) : null}

        {ownerControls.length > 0 ? (
          <div className="space-y-2 border-t border-[var(--sf-divider)] pt-4">
            {!isCompactRail ? (
              <p className="px-3 text-xs font-semibold text-[var(--sf-text-secondary)]">
                {copy.partnerOwnerGroupLabel}
              </p>
            ) : null}
            <ul className="flex flex-col gap-1">{ownerControls.map(renderItem)}</ul>
          </div>
        ) : null}
      </div>
    );
  };

  const sidebarWidthClass = collapsed ? "lg:w-[76px]" : "lg:w-[264px]";

  const showRecoveryPanel =
    !isLoading && (isRestrictedPartner || isEmptyActiveStaff);

  return (
    <div
      className={twMerge(
        "flex min-h-[28rem] w-full max-w-full rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] text-[var(--sf-text)]",
        className
      )}
    >
      {/* Desktop sidebar / compact rail (omitted completely when nav is empty) */}
      {hasSidebar ? (
        <aside
          data-collapsed={collapsed || undefined}
          className={twMerge(
            "relative z-[var(--sf-z-sticky)] hidden shrink-0 flex-col rounded-s-[var(--sf-radius-panel)] border-e border-[var(--sf-divider)] bg-[var(--sf-surface)] transition-[width] duration-[var(--sf-duration-overlay)] lg:flex",
            sidebarWidthClass
          )}
        >
          <div
            className={twMerge(
              "flex min-h-[64px] items-center border-b border-[var(--sf-divider)] px-3 py-3",
              collapsed ? "justify-center" : "justify-between gap-2"
            )}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] text-[var(--sf-on-action)]">
                <WhistleMark className="h-5 w-5" />
              </span>
              {collapsed ? null : (
                <div className="min-w-0">
                  <span
                    className="sf-bidi-isolate block text-sm font-bold leading-tight text-[var(--sf-text)]"
                    lang="en"
                  >
                    {copy.brandName}
                  </span>
                  <span className="line-clamp-2 text-xs leading-snug text-[var(--sf-text-secondary)]">
                    {workspaceHeading}
                  </span>
                </div>
              )}
            </div>
          </div>

          <nav aria-label={navLabel} className="flex-1 px-2 py-4">
            {renderNavList(collapsed)}
          </nav>

          <div className="border-t border-[var(--sf-divider)] p-2">
            <button
              type="button"
              aria-expanded={!collapsed}
              aria-label={
                collapsed ? copy.expandSidebarLabel : copy.collapseSidebarLabel
              }
              onClick={() => setCollapsed(!collapsed)}
              className={twMerge(
                "flex min-h-[44px] w-full items-center gap-2 rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] text-xs font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]",
                collapsed ? "justify-center px-2" : "px-3"
              )}
            >
              <PanelToggleIcon className="h-4 w-4 shrink-0" />
              {collapsed ? null : <span>{copy.collapseSidebarLabel}</span>}
            </button>
          </div>
        </aside>
      ) : null}

      {/* Main workspace column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className={twMerge(
            "flex min-h-[64px] flex-wrap items-center justify-between gap-2 border-b border-[var(--sf-divider)] bg-[var(--sf-surface)] px-3 py-3 sm:flex-nowrap sm:gap-3 sm:px-5",
            hasSidebar
              ? "rounded-t-[var(--sf-radius-panel)] lg:rounded-ss-none"
              : "rounded-t-[var(--sf-radius-panel)]"
          )}
          style={{ boxShadow: "var(--sf-shadow-nav)" }}
        >
          <div className="order-1 flex min-w-0 items-center gap-2.5 sm:flex-1">
            {hasSidebar ? (
              <button
                type="button"
                aria-label={copy.menuOpenLabel}
                onClick={() => setDrawerOpen(true)}
                className="sf-touch-target inline-flex shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)] lg:hidden"
              >
                <MenuIcon className="h-5 w-5" />
              </button>
            ) : (
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] text-[var(--sf-on-action)]">
                  <WhistleMark className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <span
                    className="sf-bidi-isolate block text-sm font-bold leading-tight text-[var(--sf-text)]"
                    lang="en"
                  >
                    {copy.brandName}
                  </span>
                  <span className="hidden truncate text-xs text-[var(--sf-text-secondary)] sm:block">
                    {workspaceHeading}
                  </span>
                </div>
              </div>
            )}

            <Breadcrumbs
              label={copy.breadcrumbLabel}
              items={breadcrumbs}
              className={twMerge(
                "hidden py-0.5 leading-snug sm:block",
                !hasSidebar && "border-s border-[var(--sf-divider)] ps-3"
              )}
            />
          </div>

          <div className="order-2 flex shrink-0 items-center gap-2 sm:order-3">
            {languageControl}
            {isLoading ? (
              <span className="inline-flex min-h-[44px] items-center rounded-[var(--sf-radius-control)] border border-dashed border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-3 text-xs text-[var(--sf-text-secondary)]">
                {copy.identityLoadingLabel}
              </span>
            ) : (
              <AccountMenu
                userName={normalized.userName ?? copy.myAccountLabel}
                roleLabel={roleLabel}
                copy={copy}
                onAccount={
                  canOpenAccount
                    ? () => handleNavClick("account", "/account")
                    : undefined
                }
                onSignOut={onSignOut}
              />
            )}
          </div>

          <Breadcrumbs
            label={copy.breadcrumbLabel}
            items={breadcrumbs}
            className="order-3 basis-full border-t border-[var(--sf-divider)] pt-2.5 sm:hidden"
          />
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-[var(--sf-container-workspace)] flex-1 space-y-4 p-4 outline-none sm:p-6"
        >
          {isLoading ? (
            <LoadingRegion label={copy.identityLoadingLabel} />
          ) : showRecoveryPanel ? (
            <div className="space-y-3">
              <InlineAlert
                tone="warning"
                title={
                  isRestrictedPartner
                    ? copy.restrictedPartnerTitle
                    : copy.emptyStaffTitle
                }
                description={
                  isRestrictedStaff
                    ? copy.restrictedStaffBody
                    : isRestrictedOwnerNoBilling
                    ? copy.restrictedOwnerNoBillingBody
                    : isRestrictedPartner
                    ? copy.restrictedOwnerBody
                    : copy.emptyStaffBody
                }
              />
              {!hasSidebar ? (
                <div className="flex flex-wrap gap-2">
                  {canOpenAccount ? (
                    <Button
                      variant="outline"
                      onClick={() => handleNavClick("account", "/account")}
                    >
                      {copy.myAccountLabel}
                    </Button>
                  ) : null}
                  {onSignOut ? (
                    <Button variant="primary" onClick={onSignOut}>
                      {copy.signOutLabel}
                    </Button>
                  ) : null}
                  <Button
                    variant="outline"
                    onClick={() => handleNavClick("explore", "/explore")}
                  >
                    {copy.returnPublicLabel}
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

          {!isLoading ? children : null}
        </main>
      </div>

      {/* Mobile navigation drawer anchored at logical start (omitted when nav is empty) */}
      {hasSidebar ? (
        <Sheet
          isOpen={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          side="start"
          title={workspaceHeading}
          closeLabel={copy.menuCloseLabel}
        >
          <nav aria-label={navLabel}>{renderNavList(false)}</nav>
        </Sheet>
      ) : null}
    </div>
  );
}
