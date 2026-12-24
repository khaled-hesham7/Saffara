import { render, screen, waitFor, within } from "@testing-library/react";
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
  getEffectivePermissions,
  getOperatorActionVisibility,
  getPartnerNavItems,
  getPermittedShell,
  type AccessContext,
} from "@/features/identity/access";

describe("M03 navigation policy layer", () => {
  it("ignores unknown permissions and blocks staff.manage for tenant_staff", () => {
    const staff: AccessContext = {
      status: "active",
      role: "tenant_staff",
      permissions: ["slots.view", "pitches.view", "staff.manage", "custom.unknown_perm"],
    };
    const effective = getEffectivePermissions(staff);
    expect(effective.has("slots.view")).toBe(true);
    expect(effective.has("pitches.view")).toBe(true);
    expect(effective.has("staff.manage")).toBe(false);
    expect(getPartnerNavItems(staff).map((i) => i.id)).toEqual([
      "partner_schedule",
      "partner_pitches",
    ]);
    expect(canAccessRoute(staff, "partner_staff")).toEqual({
      allowed: false,
      reason: "owner_only",
    });
    expect(canAccessRoute(staff, "partner_subscription")).toEqual({
      allowed: false,
      reason: "owner_only",
    });
    expect(canAccessRoute(staff, "partner_recurring")).toEqual({
      allowed: false,
      reason: "missing_permission",
    });
    expect(getOperatorActionVisibility(staff).canManageStaff).toBe(false);
    expect(getOperatorActionVisibility(staff).canViewSubscription).toBe(false);
  });

  it("handles active owner, zero-right staff, restricted owner, and restricted staff", () => {
    const owner: AccessContext = { status: "active", role: "tenant_owner" };
    expect(getPermittedShell(owner)).toBe("partner");
    expect(getPartnerNavItems(owner).map((i) => i.id)).toEqual([
      "partner_schedule",
      "partner_pitches",
      "partner_recurring",
      "partner_staff",
      "partner_subscription",
    ]);

    const emptyStaff: AccessContext = {
      status: "active",
      role: "tenant_staff",
      permissions: [],
    };
    expect(getPartnerNavItems(emptyStaff)).toEqual([]);

    const restrictedOwner: AccessContext = {
      status: "awaiting_payment",
      role: "tenant_owner",
    };
    expect(getPermittedShell(restrictedOwner)).toBe("restricted_partner");
    expect(getPartnerNavItems(restrictedOwner).map((i) => i.id)).toEqual([
      "partner_subscription",
    ]);
    expect(canAccessRoute(restrictedOwner, "partner_schedule")).toEqual({
      allowed: false,
      reason: "restricted_owner_billing_only",
    });
    expect(canAccessRoute(restrictedOwner, "partner_subscription")).toEqual({
      allowed: true,
    });

    const restrictedStaff: AccessContext = {
      status: "suspended",
      role: "tenant_staff",
      permissions: ["slots.view", "pitches.view"],
    };
    expect(getPermittedShell(restrictedStaff)).toBe("restricted_partner");
    expect(getPartnerNavItems(restrictedStaff)).toEqual([]);
    expect(canAccessRoute(restrictedStaff, "partner_subscription")).toEqual({
      allowed: false,
      reason: "restricted_staff_contact_owner",
    });
  });

  it("isolates super_admin from partner workspaces and suppresses private nav while loading", () => {
    const admin: AccessContext = { status: "active", role: "super_admin" };
    expect(getPermittedShell(admin)).toBe("admin");
    expect(getAdminNavItems(admin).length).toBe(6);
    expect(getPartnerNavItems(admin)).toEqual([]);
    expect(canAccessRoute(admin, "admin_applications")).toEqual({ allowed: true });
    expect(canAccessRoute(admin, "partner_schedule")).toEqual({
      allowed: false,
      reason: "admin_isolated_from_partner",
    });

    const loading: AccessContext = { status: "loading", role: "guest" };
    expect(getPermittedShell(loading)).toBe("loading");
    expect(getPartnerNavItems(loading)).toEqual([]);
    expect(getAdminNavItems(loading)).toEqual([]);
    expect(canAccessRoute(loading, "partner_schedule")).toEqual({
      allowed: false,
      reason: "identity_loading",
    });
  });
});

describe("PublicShell & Mobile Drawer", () => {
  it("keeps both primary actions visible for guest, player, and loading without flashing private nav", async () => {
    const user = userEvent.setup();
    const copy = getShellCopy("en");
    const onNavigate = vi.fn();

    const { rerender } = render(
      <PublicShell
        context={{ status: "active", role: "guest" }}
        copy={copy}
        activeRoute="home"
        onNavigate={onNavigate}
      >
        <p>Body</p>
      </PublicShell>
    );

    expect(screen.getAllByRole("button", { name: "Find a pitch" }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByRole("button", { name: "List your venue" }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("button", { name: "Sign in" })).toBeInTheDocument();

    // Open mobile drawer from logical start, close with Escape, restore focus
    const menuTrigger = screen.getByRole("button", { name: "Open menu" });
    await user.click(menuTrigger);
    const dialog = await screen.findByRole("dialog", { name: "Navigation" });
    expect(dialog.parentElement?.className).toContain("justify-start");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(menuTrigger).toHaveFocus();

    // Loading state keeps CTAs usable and hides account/sign-in controls
    rerender(
      <PublicShell
        context={{ status: "loading", role: "guest" }}
        copy={copy}
        activeRoute="home"
      >
        <p>Body</p>
      </PublicShell>
    );
    expect(screen.getByRole("status")).toHaveTextContent("Checking access...");
    expect(screen.queryByRole("button", { name: /Account menu/i })).not.toBeInTheDocument();

    // Player shows account menu
    rerender(
      <PublicShell
        context={{ status: "active", role: "player", userName: "Omar Hassan" }}
        copy={copy}
        activeRoute="home"
      >
        <p>Body</p>
      </PublicShell>
    );
    expect(screen.getByRole("button", { name: /Account menu: Omar Hassan/i })).toBeInTheDocument();
  });
});

describe("WorkspaceShell & AccountMenu", () => {
  it("supports explicit sidebar expand/collapse, active route state, and role-filtered items", async () => {
    const user = userEvent.setup();
    const copy = getShellCopy("ar");
    const onNavigate = vi.fn();

    const { rerender } = render(
      <div dir="rtl">
        <WorkspaceShell
          context={{
            status: "active",
            role: "tenant_owner",
            userName: "خالد",
            tenantName: "ملعب التجربة",
          }}
          copy={copy}
          activeRoute="partner_schedule"
          breadcrumbs={[{ label: "ملعب التجربة" }, { label: "الجدول اليومي" }]}
          onNavigate={onNavigate}
        >
          <p>Content</p>
        </WorkspaceShell>
      </div>
    );

    const nav = screen.getByRole("navigation", { name: copy.workspaceNavLabel });
    expect(within(nav).getByRole("button", { name: "الجدول اليومي" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(within(nav).getByRole("button", { name: "إدارة الموظفين" })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: "الاشتراك" })).toBeInTheDocument();

    // Collapse & expand explicitly
    const collapseBtn = screen.getByRole("button", { name: copy.collapseSidebarLabel });
    expect(collapseBtn).toHaveAttribute("aria-expanded", "true");
    await user.click(collapseBtn);
    const expandBtn = screen.getByRole("button", { name: copy.expandSidebarLabel });
    expect(expandBtn).toHaveAttribute("aria-expanded", "false");

    // Restricted staff sees NO billing link and contact-owner alert
    rerender(
      <div dir="rtl">
        <WorkspaceShell
          context={{
            status: "suspended",
            role: "tenant_staff",
            permissions: ["slots.view", "pitches.view"],
            userName: "كريم",
          }}
          copy={copy}
          activeRoute="partner_subscription"
          breadcrumbs={[{ label: "الحساب" }]}
        >
          <p>Content</p>
        </WorkspaceShell>
      </div>
    );
    expect(screen.getByText(copy.restrictedStaffBody)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "الاشتراك" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "إدارة الموظفين" })).not.toBeInTheDocument();
  });

  it("AccountMenu supports ArrowDown, ArrowUp, Escape, and restores trigger focus", async () => {
    const user = userEvent.setup();
    const copy = getShellCopy("en");
    const onAccount = vi.fn();
    const onSignOut = vi.fn();

    render(
      <AccountMenu
        userName="Omar Hassan"
        roleLabel="Player"
        copy={copy}
        onAccount={onAccount}
        onSignOut={onSignOut}
      />
    );

    const trigger = screen.getByRole("button", { name: /Account menu: Omar Hassan/i });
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
  });
});
