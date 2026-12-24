import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  AccountMenu,
  PublicShell,
  WorkspaceShell,
  getShellCopy,
} from "@/components/shells";
import {
  canAccessRoute,
  getAdminNavItems,
  getDefaultLandingRoute,
  getEffectivePermissions,
  getOperatorActionVisibility,
  getPartnerNavItems,
  getPermittedShell,
  getWorkspaceHomeRoute,
  normalizeAccessContext,
  type AccessContext,
} from "@/features/identity/access";

describe("M03 centralized permission policy & runtime validation", () => {
  it("fails closed for missing, null, malformed, or unrecognized status/role values", () => {
    const malformedCases: unknown[] = [
      null,
      undefined,
      "tenant_owner",
      [],
      { role: "tenant_owner" }, // missing status
      { role: "tenant_owner", status: null },
      { role: "tenant_owner", status: "" },
      { role: "tenant_owner", status: "verified_ish" }, // unrecognized status
      { role: "tenant_owner", status: 123 },
      { role: "unknown_role", status: "active" },
      { role: null, status: "active" },
    ];

    for (const raw of malformedCases) {
      const ctx = raw as AccessContext;
      expect(normalizeAccessContext(raw).isValid).toBe(false);
      expect(getPermittedShell(ctx)).toBe("public");
      expect(getPartnerNavItems(ctx)).toEqual([]);
      expect(getAdminNavItems(ctx)).toEqual([]);
      expect(getWorkspaceHomeRoute(ctx)).toBeNull();
      expect(getEffectivePermissions(ctx).size).toBe(0);
      expect(canAccessRoute(ctx, "partner_schedule")).toEqual({
        allowed: false,
        reason: "invalid_identity",
      });
      expect(canAccessRoute(ctx, "partner_staff")).toEqual({
        allowed: false,
        reason: "invalid_identity",
      });
      expect(canAccessRoute(ctx, "partner_subscription")).toEqual({
        allowed: false,
        reason: "invalid_identity",
      });
      expect(canAccessRoute(ctx, "admin_applications")).toEqual({
        allowed: false,
        reason: "invalid_identity",
      });
      const actions = getOperatorActionVisibility(ctx);
      expect(actions.canManageStaff).toBe(false);
      expect(actions.canViewSubscription).toBe(false);
      expect(actions.canManualBook).toBe(false);
      expect(actions.canManagePitches).toBe(false);
    }
  });

  it("allows subscription only for explicitly documented restricted-owner statuses", () => {
    const awaiting: AccessContext = { status: "awaiting_payment", role: "tenant_owner" };
    expect(getPermittedShell(awaiting)).toBe("restricted_partner");
    expect(getPartnerNavItems(awaiting).map((i) => i.id)).toEqual(["partner_subscription"]);
    expect(canAccessRoute(awaiting, "partner_subscription")).toEqual({ allowed: true });
    expect(canAccessRoute(awaiting, "partner_schedule")).toEqual({
      allowed: false,
      reason: "restricted_owner_billing_only",
    });
    expect(getOperatorActionVisibility(awaiting).canViewSubscription).toBe(true);
    expect(getOperatorActionVisibility(awaiting).canManageStaff).toBe(false);

    const suspended: AccessContext = { status: "suspended", role: "tenant_owner" };
    expect(getPartnerNavItems(suspended).map((i) => i.id)).toEqual(["partner_subscription"]);
    expect(getOperatorActionVisibility(suspended).canViewSubscription).toBe(true);

    // Non-billing restricted owner statuses must NOT gain subscription access
    for (const status of ["pending", "rejected", "inactive", "banned"] as const) {
      const restricted: AccessContext = { status, role: "tenant_owner" };
      expect(getPermittedShell(restricted)).toBe("restricted_partner");
      expect(getPartnerNavItems(restricted)).toEqual([]);
      expect(getWorkspaceHomeRoute(restricted)).toBeNull();
      expect(getDefaultLandingRoute(restricted)).toBe("access_status");
      expect(canAccessRoute(restricted, "partner_subscription")).toEqual({
        allowed: false,
        reason: "restricted_owner_no_billing",
      });
      expect(getOperatorActionVisibility(restricted).canViewSubscription).toBe(false);
    }
  });

  it("enforces action capability prerequisites separately from raw granted permissions", () => {
    // Staff has action permissions WITHOUT required view permissions
    const writeOnlyStaff: AccessContext = {
      status: "active",
      role: "tenant_staff",
      permissions: [
        "bookings.manual_create",
        "bookings.cancel",
        "slots.toggle_status",
        "slots.update_price",
        "pitches.manage",
        "recurring.create",
        "recurring.pause",
        "reports.financial_view",
        "staff.manage",
        "custom.unknown_perm",
      ],
    };

    const raw = getEffectivePermissions(writeOnlyStaff);
    expect(raw.has("bookings.manual_create")).toBe(true);
    expect(raw.has("pitches.manage")).toBe(true);
    expect(raw.has("staff.manage")).toBe(false); // owner-only

    // Zero navigable destinations -> zero actionable UI capabilities!
    expect(getPartnerNavItems(writeOnlyStaff)).toEqual([]);
    const actions = getOperatorActionVisibility(writeOnlyStaff);
    expect(actions.hasScheduleAccess).toBe(false);
    expect(actions.hasPitchesAccess).toBe(false);
    expect(actions.hasRecurringAccess).toBe(false);
    expect(actions.canManualBook).toBe(false);
    expect(actions.canCancelBooking).toBe(false);
    expect(actions.canToggleSlot).toBe(false);
    expect(actions.canUpdatePrice).toBe(false);
    expect(actions.canViewFinancials).toBe(false);
    expect(actions.canManagePitches).toBe(false);
    expect(actions.canCreateRecurring).toBe(false);
    expect(actions.canPauseRecurring).toBe(false);
    expect(actions.canManageStaff).toBe(false);
    expect(actions.canViewSubscription).toBe(false);

    // Recurring creation requires recurring.view + recurring.create + pitches.view
    const recurringNoPitches: AccessContext = {
      status: "active",
      role: "tenant_staff",
      permissions: ["recurring.view", "recurring.create", "recurring.pause"],
    };
    const recVis = getOperatorActionVisibility(recurringNoPitches);
    expect(recVis.hasRecurringAccess).toBe(true);
    expect(recVis.canPauseRecurring).toBe(true);
    expect(recVis.canCreateRecurring).toBe(false); // missing pitches.view

    // Schedule + pitches + bookings enables schedule actions
    const fullOpsStaff: AccessContext = {
      status: "active",
      role: "tenant_staff",
      permissions: ["slots.view", "pitches.view", "bookings.view", "bookings.manual_create", "bookings.cancel", "pitches.manage"],
    };
    const fullVis = getOperatorActionVisibility(fullOpsStaff);
    expect(fullVis.hasScheduleAccess).toBe(true);
    expect(fullVis.canManualBook).toBe(true);
    expect(fullVis.canCancelBooking).toBe(true);
    expect(fullVis.canManagePitches).toBe(true);
    expect(fullVis.canManageStaff).toBe(false);
  });

  it("defaults restricted staff and zero-right staff to access_status (never subscription)", () => {
    const restrictedStaff: AccessContext = {
      status: "suspended",
      role: "tenant_staff",
      permissions: ["slots.view", "pitches.view"],
    };
    expect(getDefaultLandingRoute(restrictedStaff)).toBe("access_status");
    expect(getWorkspaceHomeRoute(restrictedStaff)).toBeNull();
    expect(canAccessRoute(restrictedStaff, "access_status")).toEqual({ allowed: true });
    expect(canAccessRoute(restrictedStaff, "partner_subscription")).toEqual({
      allowed: false,
      reason: "restricted_staff_contact_owner",
    });

    const zeroStaff: AccessContext = {
      status: "active",
      role: "tenant_staff",
      permissions: [],
    };
    expect(getDefaultLandingRoute(zeroStaff)).toBe("access_status");
    expect(getWorkspaceHomeRoute(zeroStaff)).toBeNull();
    expect(canAccessRoute(zeroStaff, "access_status")).toEqual({ allowed: true });
  });

  it("assigns distinct icons for admin status filters and isolates super_admin", () => {
    const admin: AccessContext = { status: "active", role: "super_admin" };
    const items = getAdminNavItems(admin);
    expect(items.length).toBe(6);
    const uniqueIcons = new Set(items.map((i) => i.icon));
    expect(uniqueIcons.size).toBe(6);
    expect(getPartnerNavItems(admin)).toEqual([]);
    expect(canAccessRoute(admin, "partner_schedule")).toEqual({
      allowed: false,
      reason: "admin_isolated_from_partner",
    });
  });
});

describe("PublicShell & WorkspaceShell accessibility", () => {
  it("exposes exactly one #main-content target for the skip link in PublicShell and WorkspaceShell", async () => {
    const user = userEvent.setup();
    const copy = getShellCopy("en");

    const { unmount } = render(
      <PublicShell
        context={{ status: "active", role: "guest" }}
        copy={copy}
        activeRoute="home"
      >
        <p>Body</p>
      </PublicShell>
    );

    const publicMains = document.querySelectorAll("main#main-content");
    expect(publicMains).toHaveLength(1);
    expect(document.querySelectorAll("main")).toHaveLength(1);

    // Drawer opens from logical start, Escape closes and restores focus
    const menuTrigger = screen.getByRole("button", { name: "Open menu" });
    await user.click(menuTrigger);
    const dialog = await screen.findByRole("dialog", { name: "Navigation" });
    expect(dialog.parentElement?.className).toContain("justify-start");
    await user.keyboard("{Escape}");
    expect(menuTrigger).toHaveFocus();
    unmount();

    render(
      <WorkspaceShell
        context={{ status: "active", role: "tenant_owner", tenantName: "Demo Pitch" }}
        copy={copy}
        activeRoute="partner_schedule"
        breadcrumbs={[{ label: "Demo Pitch" }, { label: "Day schedule" }]}
      >
        <p>Content</p>
      </WorkspaceShell>
    );
    expect(document.querySelectorAll("main#main-content")).toHaveLength(1);
    expect(document.querySelectorAll("main")).toHaveLength(1);
  });

  it("omits empty sidebar, collapse toggle, and drawer button for restricted and zero-right staff", () => {
    const copy = getShellCopy("ar");
    const onSignOut = vi.fn();
    const onNavigate = vi.fn();

    const { rerender } = render(
      <div dir="rtl">
        <WorkspaceShell
          context={{
            status: "suspended",
            role: "tenant_staff",
            permissions: ["slots.view", "pitches.view"],
            userName: "كريم",
          }}
          copy={copy}
          activeRoute="access_status"
          breadcrumbs={[{ label: copy.accessStatusTitle }]}
          onNavigate={onNavigate}
          onSignOut={onSignOut}
        >
          <p>Status</p>
        </WorkspaceShell>
      </div>
    );

    expect(screen.getByText(copy.restrictedStaffBody)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: copy.collapseSidebarLabel })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: copy.menuOpenLabel })).not.toBeInTheDocument();
    expect(document.querySelector("aside")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.signOutLabel })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: copy.myAccountLabel })).toBeInTheDocument();

    // Zero-right active staff
    rerender(
      <div dir="rtl">
        <WorkspaceShell
          context={{
            status: "active",
            role: "tenant_staff",
            permissions: [],
            userName: "أحمد",
          }}
          copy={copy}
          activeRoute="access_status"
          breadcrumbs={[{ label: copy.accessStatusTitle }]}
          onNavigate={onNavigate}
          onSignOut={onSignOut}
        >
          <p>Status</p>
        </WorkspaceShell>
      </div>
    );
    expect(screen.getByText(copy.emptyStaffTitle)).toBeInTheDocument();
    expect(document.querySelector("aside")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: copy.menuOpenLabel })).not.toBeInTheDocument();
  });

  it("renders discoverable tooltip labels in collapsed rail for keyboard focus & hover", async () => {
    const user = userEvent.setup();
    const copy = getShellCopy("en");

    render(
      <WorkspaceShell
        context={{ status: "active", role: "super_admin", userName: "Admin" }}
        copy={copy}
        activeRoute="admin_applications"
        initialCollapsed={true}
        breadcrumbs={[{ label: copy.adminWorkspaceTitle }]}
      >
        <p>Admin content</p>
      </WorkspaceShell>
    );

    const pendingBtn = screen.getByRole("button", { name: "Pending review" });
    const tooltip = pendingBtn.parentElement?.querySelector('[role="tooltip"]');
    expect(tooltip).toHaveTextContent("Pending review");
    expect(tooltip?.className).toContain("group-focus-within:opacity-100");
    expect(tooltip?.className).toContain("group-hover:opacity-100");

    // Expand toggle works explicitly
    const expandBtn = screen.getByRole("button", { name: copy.expandSidebarLabel });
    expect(expandBtn).toHaveAttribute("aria-expanded", "false");
    await user.click(expandBtn);
    expect(screen.getByRole("button", { name: copy.collapseSidebarLabel })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
  });

  it("AccountMenu closes on Tab out, does not hijack unrelated keys, and preserves Escape focus restore", async () => {
    const user = userEvent.setup();
    const copy = getShellCopy("en");

    render(
      <div>
        <button type="button">Before button</button>
        <AccountMenu
          userName="Omar Hassan"
          roleLabel="Player"
          copy={copy}
          onAccount={vi.fn()}
          onSignOut={vi.fn()}
        />
        <button type="button">Outside button</button>
      </div>
    );

    const beforeBtn = screen.getByRole("button", { name: "Before button" });
    const trigger = screen.getByRole("button", { name: /Account menu: Omar Hassan/i });
    const outsideBtn = screen.getByRole("button", { name: "Outside button" });

    // Open, navigate with ArrowDown/ArrowUp, Escape restores trigger focus
    await user.click(trigger);
    const accountItem = await screen.findByRole("menuitem", { name: "My account" });
    const signOutItem = screen.getByRole("menuitem", { name: "Sign out" });
    await waitFor(() => expect(accountItem).toHaveFocus());

    await user.keyboard("{ArrowDown}");
    expect(signOutItem).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(accountItem).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Re-open, Tab past last item -> menu closes automatically and focus stays on outside button
    await user.click(trigger);
    await waitFor(() =>
      expect(screen.getByRole("menuitem", { name: "My account" })).toHaveFocus()
    );
    await user.tab();
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toHaveFocus();
    await user.tab();
    expect(outsideBtn).toHaveFocus();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    // Arrow keys outside the closed menu do not reopen or hijack focus
    await user.keyboard("{ArrowDown}");
    expect(outsideBtn).toHaveFocus();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    // Shift+Tab backwards out of trigger closes menu without hijacking focus
    await user.click(trigger);
    await waitFor(() =>
      expect(screen.getByRole("menuitem", { name: "My account" })).toHaveFocus()
    );
    await user.tab({ shift: true });
    expect(trigger).toHaveFocus();
    await user.tab({ shift: true });
    expect(beforeBtn).toHaveFocus();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
