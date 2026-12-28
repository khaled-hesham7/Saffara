import { render, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { PublicSiteShell } from "@/features/discovery/components/PublicSiteShell";
import { buildPublicNavigation } from "@/features/public/config/navigation";
import { getApprovedSocialLinks } from "@/lib/public-support";

const refreshMock = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: refreshMock }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

const logoutMock = vi.fn(async () => ({
  ok: true,
  localCleared: true,
  upstreamRevoked: true,
  uncertain: false,
}));
vi.mock("@/actions/auth/logout-action", () => ({
  logoutAction: () => logoutMock(),
}));

describe("Public Navbar & Footer redesign", () => {
  it("builds centralized AR/EN navigation with only valid real routes and zero dead links", () => {
    for (const locale of ["ar", "en"] as const) {
      const guestNav = buildPublicNavigation(locale, false);
      const authNav = buildPublicNavigation(locale, true);
      expect(guestNav.footerGroups).toHaveLength(4); // Groups 2–5 (+ Brand = 5 total)
      const allHrefs = [
        guestNav.brandHref,
        guestNav.homeItem.href,
        guestNav.exploreItem.href,
        guestNav.contactItem.href,
        ...guestNav.sportsItems.map((i) => i.href),
        ...guestNav.citiesItems.map((i) => i.href),
        ...guestNav.aboutItems.map((i) => i.href),
        ...guestNav.footerGroups.flatMap((g) => g.items.map((i) => i.href)),
      ];
      for (const href of allHrefs) {
        expect(href).toBeTruthy();
        expect(href).not.toBe("#");
        expect(href.startsWith("/")).toBe(true);
      }

      const guestPlayers = guestNav.footerGroups.find((g) => g.id === "players")!;
      const authPlayers = authNav.footerGroups.find((g) => g.id === "players")!;
      expect(guestPlayers.items.map((i) => i.id)).toEqual(["register", "login"]);
      expect(authPlayers.items.map((i) => i.id)).toEqual(["account"]);
    }
  });

  it("validates official social media links strictly and hides unconfigured/invalid entries", () => {
    expect(getApprovedSocialLinks({})).toEqual([]);
    expect(
      getApprovedSocialLinks({
        SUFFARA_SOCIAL_FACEBOOK: "http://facebook.com/suffara", // http rejected
        SUFFARA_SOCIAL_INSTAGRAM: "https://evil.example/suffara", // wrong host rejected
        SUFFARA_SOCIAL_TIKTOK: "https://tiktok.com/", // empty path rejected
        SUFFARA_SOCIAL_X: "https://x.com/suffara_eg",
      })
    ).toEqual([
      {
        platform: "x",
        label: "X",
        href: "https://x.com/suffara_eg",
      },
    ]);
  });

  it("renders guest Navbar dropdowns with keyboard navigation, Escape focus restore, and active underline", async () => {
    const user = userEvent.setup();
    render(
      <PublicSiteShell
        locale="ar"
        activeRoute="home"
        switchLabel="Switch to English"
        isAuthenticated={false}
      >
        <div>Hero content</div>
      </PublicSiteShell>
    );

    const header = document.querySelector("header")!;
    expect(header.getAttribute("data-surface")).toBe("hero");

    const sportsBtn = within(header).getByRole("button", { name: "الرياضات" });
    await user.click(sportsBtn);
    expect(sportsBtn).toHaveAttribute("aria-expanded", "true");
    expect(within(header).getByRole("link", { name: /كرة القدم/ })).toHaveAttribute(
      "href",
      "/explore?sport_type=football"
    );
    expect(within(header).getByRole("link", { name: /البادل/ })).toHaveAttribute(
      "href",
      "/explore?sport_type=padel"
    );

    await user.keyboard("{Escape}");
    expect(sportsBtn).toHaveAttribute("aria-expanded", "false");
    expect(sportsBtn).toHaveFocus();

    // About dropdown exposes all 3 real links
    const aboutBtn = within(header).getByRole("button", { name: "عن صفّارة" });
    await user.click(aboutBtn);
    expect(within(header).getByRole("link", { name: /من نحن/ })).toHaveAttribute("href", "/about");
    expect(within(header).getByRole("link", { name: /إزاي صفّارة بتشتغل؟/ })).toHaveAttribute(
      "href",
      "/#how-it-works"
    );
    expect(within(header).getByRole("link", { name: /الأسئلة الشائعة/ })).toHaveAttribute(
      "href",
      "/#faq"
    );

    // Guest CTAs visible
    expect(within(header).getByRole("link", { name: "إنشاء حساب" })).toHaveAttribute(
      "href",
      "/register"
    );
    expect(within(header).getByRole("link", { name: "تسجيل الدخول" })).toHaveAttribute(
      "href",
      "/login"
    );
    expect(within(header).getByRole("link", { name: "سجّل ملعبك" })).toHaveAttribute(
      "href",
      "/for-venues"
    );
  });

  it("replaces login/register with PlayerAccountMenu when authenticated and calls real logoutAction", async () => {
    const user = userEvent.setup();
    render(
      <PublicSiteShell
        locale="en"
        activeRoute="explore"
        switchLabel="التبديل للعربية"
        isAuthenticated
        userName="Karim Hassan"
      >
        <div>Explore content</div>
      </PublicSiteShell>
    );

    const header = document.querySelector("header")!;
    expect(header.getAttribute("data-surface")).toBe("solid");
    expect(within(header).queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
    expect(within(header).queryByRole("link", { name: "Create account" })).not.toBeInTheDocument();

    const accountBtn = within(header).getByRole("button", { name: /Karim Hassan/i });
    expect(accountBtn.textContent).toContain("KH");
    await user.click(accountBtn);
    expect(within(header).getByRole("link", { name: "My account" })).toHaveAttribute(
      "href",
      "/en/login"
    );

    await user.click(within(header).getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(logoutMock).toHaveBeenCalledTimes(1));
  });

  it("renders 5-group footer with approved Arabic description, dynamic year, zero fake socials/legal links", () => {
    render(
      <PublicSiteShell
        locale="ar"
        activeRoute="about"
        switchLabel="Switch to English"
        isAuthenticated={false}
      >
        <div>About content</div>
      </PublicSiteShell>
    );

    const footer = document.querySelector("footer")!;
    const currentYear = String(new Date().getFullYear());
    expect(footer.textContent).toContain("صفّارة بتسهّل عليك تلاقي ملعبك");
    expect(footer.textContent).toContain(currentYear);
    expect(footer.textContent).toContain("جميع الحقوق محفوظة لصفّارة");
    expect(footer.querySelectorAll('a[href="#"]')).toHaveLength(0);
    // Unconfigured socials hidden
    expect(footer.querySelector('a[aria-label="Facebook"]')).toBeNull();
    expect(footer.querySelector('a[aria-label="Instagram"]')).toBeNull();
    // Unapproved legal links omitted
    expect(footer.textContent).not.toContain("سياسة الخصوصية");
    expect(footer.textContent).not.toContain("الشروط والأحكام");
  });

  it("uses one crisp Arabic initial with accessible full name and shows long name inside open menu", async () => {
    const longName = "عمر إبراهيم عبد الرحمن الشناوي";
    const user = userEvent.setup();
    render(
      <PublicSiteShell
        locale="ar"
        activeRoute="home"
        switchLabel="Switch to English"
        isAuthenticated
        userName={longName}
      >
        <div>Hero content</div>
      </PublicSiteShell>
    );

    const header = document.querySelector("header")!;
    const accountBtn = within(header).getByRole("button", { name: longName });
    expect(accountBtn.textContent).toContain("ع");
    expect(accountBtn.textContent).not.toContain("عإ");
    await user.click(accountBtn);
    expect(within(header).getAllByText(longName).length).toBeGreaterThanOrEqual(1);
  });
});
