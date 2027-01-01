import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MixedTitle } from "@/features/discovery/components/MixedTitle";
import { PublicSiteShell } from "@/features/discovery/components/PublicSiteShell";
import {
  readGuestSelectionDraft,
  saveGuestSelectionDraft,
} from "@/features/discovery/selection-draft";
import { AccessOutcomePanel } from "@/features/identity/components/AccessOutcomePanel";
import { AuthCrossTabSync } from "@/features/identity/components/AuthCrossTabSync";
import { LoginForm } from "@/features/identity/components/LoginForm";
import { RegisterPlayerForm } from "@/features/identity/components/RegisterPlayerForm";

const logoutMock = vi.fn();
const refreshMock = vi.fn();
const pushMock = vi.fn();
const getCurrentUserMock = vi.fn();
const getRestrictedCheckoutMock = vi.fn();

vi.mock("@/actions/auth/login-action", () => ({
  loginAction: vi.fn(),
}));
vi.mock("@/actions/auth/register-player-action", () => ({
  registerPlayerAction: vi.fn(),
}));
vi.mock("@/actions/auth/logout-action", () => ({
  logoutAction: () => logoutMock(),
}));
vi.mock("@/data/identity/get-current-user", () => ({
  getCurrentUser: () => getCurrentUserMock(),
}));
vi.mock("@/data/identity/get-restricted-checkout", () => ({
  getRestrictedCheckoutState: () => getRestrictedCheckoutMock(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock, replace: vi.fn() }),
  usePathname: () => "/en",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  logoutMock.mockReset();
  refreshMock.mockReset();
  pushMock.mockReset();
  getCurrentUserMock.mockReset();
  getRestrictedCheckoutMock.mockReset();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("M08 Round B — Shared auth session resolution (/login & /register)", () => {
  it("resolves restricted_checkout, expired, and invalid states identically without granting access via return_to", async () => {
    const { resolveAuthPageSessionState } = await import(
      "@/features/identity/server-session-view"
    );

    getCurrentUserMock.mockResolvedValueOnce({ status: "restricted_checkout", identity: null });
    getRestrictedCheckoutMock.mockResolvedValueOnce({
      status: "restricted",
      tenantName: "Zamalek Club",
      billingStatus: "suspended",
    });
    const restricted = await resolveAuthPageSessionState("en", "/en/pitches/134");
    expect(restricted.initialSignedIn?.destination).toEqual({
      kind: "restricted_subscription_checkout",
      billingStatus: "suspended",
      identityVerified: false,
    });
    expect(restricted.initialSignedIn?.identity.role).toBe("tenant_owner");

    getCurrentUserMock.mockResolvedValueOnce({ status: "expired", identity: null });
    const expired = await resolveAuthPageSessionState("ar", "/pitches/134");
    expect(expired.initialExpired).toBe(true);
    expect(expired.initialSignedIn).toBeNull();

    getCurrentUserMock.mockResolvedValueOnce({
      status: "invalid",
      identity: null,
      reason: "contradictory_identity",
    });
    const invalid = await resolveAuthPageSessionState("en", "/en/pitches/134");
    expect(invalid.initialInvalidReason).toBe("contradictory_identity");
    expect(invalid.initialSignedIn).toBeNull();
  });

  it("renders expired/restricted notices in RegisterPlayerForm without duplicate nested alerts and uses registration error title", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <RegisterPlayerForm
        locale="ar"
        isReviewMode={false}
        initialExpired={true}
      />
    );
    expect(screen.getByText(/انتهت صلاحية الجلسة/)).toBeInTheDocument();
    // Ensure NO role="alert" element wraps another role="alert"
    expect(container.querySelectorAll('[role="alert"] [role="alert"]')).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: /إنشاء الحساب والمتابعة/ }));
    await waitFor(() => {
      expect(screen.getByText(/يُرجى مراجعة بيانات إنشاء الحساب/)).toBeInTheDocument();
    });
    expect(screen.queryByText(/يُرجى مراجعة بيانات الدخول/)).not.toBeInTheDocument();
    await waitFor(() => expect(document.getElementById("s08-name")).toHaveFocus());
    expect(container.querySelectorAll('[role="alert"] [role="alert"]')).toHaveLength(0);
  });

  it("LoginForm renders alerts without duplicate nested role=alert wrappers", async () => {
    const user = userEvent.setup();
    const { container } = render(<LoginForm locale="en" isReviewMode={false} />);
    await user.click(screen.getByRole("button", { name: /^Sign in$/i }));
    await waitFor(() => {
      expect(screen.getByText(/Please review your sign-in details/i)).toBeInTheDocument();
    });
    expect(container.querySelectorAll('[role="alert"] [role="alert"]')).toHaveLength(0);
    await waitFor(() => expect(document.getElementById("s07-login")).toHaveFocus());
  });

  it("keeps active player AccessOutcomePanel player-focused with visually secondary outline Sign out button", () => {
    render(
      <AccessOutcomePanel
        locale="en"
        identity={{
          id: 10,
          name: "Omar Ibrahim",
          role: "player",
          tenantName: null,
          tenantStatus: null,
          isBillingRestricted: false,
        }}
        destination={{ kind: "redirect", href: "/en/explore" }}
      />
    );
    expect(screen.getByRole("link", { name: /Find a pitch/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /For venue owners/i })).not.toBeInTheDocument();
    const signOutBtn = screen.getByRole("button", { name: /Sign out/i });
    expect(signOutBtn.className).toContain("bg-[var(--sf-surface)]");
  });
});

describe("M08 Round B — Honest logout feedback in PlayerAccountMenu & MobileNavigation", () => {
  const seedDraft = () =>
    saveGuestSelectionDraft({
      pitchId: 134,
      playingDate: "2027-01-01",
      orderedSlotIds: [11],
      operatingDates: ["2027-01-01"],
      slotActualDates: ["2027-01-01"],
      slotEndActualDates: ["2027-01-01"],
      slotStartTimes: ["19:00"],
      slotEndTimes: ["20:00"],
      expectedPriceHints: [300],
      expectedCurrencyHints: ["EGP"],
    });

  it.each(["auth", "public"] as const)("clears a tab-local draft on a received logout in %s", (surface) => {
    let receive: ((event: MessageEvent) => void) | null = null;
    const postMessage = vi.fn();
    vi.stubGlobal("BroadcastChannel", class {
      set onmessage(value: ((event: MessageEvent) => void) | null) { receive = value; }
      postMessage = postMessage;
      close() {}
    });
    seedDraft();
    render(surface === "auth"
      ? <AuthCrossTabSync />
      : <PublicSiteShell locale="en" activeRoute="explore" switchLabel="Arabic">
          <span>Test</span>
        </PublicSiteShell>);
    expect(readGuestSelectionDraft()).not.toBeNull();
    expect(receive).toBeTypeOf("function");
    const deliver = receive as unknown as (event: MessageEvent) => void;
    deliver(new MessageEvent("message", { data: { type: "signed_out" } }));
    expect(refreshMock).toHaveBeenCalledTimes(1);
    expect(postMessage).not.toHaveBeenCalled();
    expect(readGuestSelectionDraft()).toBeNull();
  });

  it("keeps session state, avoids broadcast, and allows retry when logout fails locally or throws in PlayerAccountMenu", async () => {
    const postMessage = vi.fn();
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        onmessage = null;
        postMessage = postMessage;
        close() {}
      }
    );
    seedDraft();
    logoutMock
      .mockResolvedValueOnce({
        ok: false,
        localCleared: false,
        upstreamRevoked: false,
        uncertain: true,
        reason: "forbidden",
      })
      .mockRejectedValueOnce(new Error("network drop"))
      .mockResolvedValueOnce({
        ok: true,
        localCleared: true,
        upstreamRevoked: false,
        uncertain: true,
      });

    const user = userEvent.setup();
    render(
      <PublicSiteShell
        locale="en"
        activeRoute="explore"
        switchLabel="Switch to Arabic"
        isAuthenticated={true}
        userName="Omar Ibrahim"
      >
        <div>Body</div>
      </PublicSiteShell>
    );

    const header = document.querySelector("header")!;
    await user.click(within(header).getByRole("button", { name: "Omar Ibrahim" }));
    await user.click(within(header).getByRole("button", { name: /Sign out/i }));

    await waitFor(() => {
      expect(screen.getAllByText(/Sign-out could not be completed/i).length).toBeGreaterThan(0);
    });
    expect(postMessage).not.toHaveBeenCalled();
    expect(readGuestSelectionDraft()).not.toBeNull();

    // Retry -> throws -> still no broadcast or draft wipe
    await user.click(within(header).getByRole("button", { name: /Sign out/i }));
    await waitFor(() => {
      expect(logoutMock).toHaveBeenCalledTimes(2);
    });
    expect(postMessage).not.toHaveBeenCalled();
    expect(readGuestSelectionDraft()).not.toBeNull();

    // Retry -> localCleared: true + uncertain: true -> broadcasts, clears draft, keeps warning visible after menu closes!
    await user.click(within(header).getByRole("button", { name: /Sign out/i }));
    await waitFor(() => {
      expect(screen.getByText(/Local session cleared — server revocation unconfirmed/i)).toBeInTheDocument();
    });
    expect(postMessage).toHaveBeenCalledWith({ type: "signed_out" });
    expect(readGuestSelectionDraft()).toBeNull();
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("MobileNavigation keeps uncertain logout warning visible in PublicSiteShell after closing drawer", async () => {
    const postMessage = vi.fn();
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        onmessage = null;
        postMessage = postMessage;
        close() {}
      }
    );
    seedDraft();
    logoutMock.mockResolvedValueOnce({
      ok: true,
      localCleared: true,
      upstreamRevoked: false,
      uncertain: true,
    });

    const user = userEvent.setup();
    render(
      <PublicSiteShell
        locale="ar"
        activeRoute="explore"
        switchLabel="Switch to English"
        isAuthenticated={true}
        userName="عمر إبراهيم"
      >
        <div>Body</div>
      </PublicSiteShell>
    );

    await user.click(screen.getByRole("button", { name: "فتح القائمة" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /تسجيل الخروج/ }));

    await waitFor(() => {
      expect(
        screen.getByText(/تم مسح جلستك المحلية — تعذّر تأكيد الإلغاء على الخادم/)
      ).toBeInTheDocument();
    });
    expect(postMessage).toHaveBeenCalledWith({ type: "signed_out" });
    expect(readGuestSelectionDraft()).toBeNull();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("M08 Round B — MixedTitle pure-Arabic separator preservation", () => {
  it("wraps pure-Arabic multi-segment pitch titles in a single RTL isolate", () => {
    const { container } = render(
      <MixedTitle text="ملعب الأبطال السباعي · ملاعب الصفوة المعمورة" />
    );
    const bdis = container.querySelectorAll("bdi");
    expect(bdis).toHaveLength(1);
    expect(bdis[0].getAttribute("dir")).toBe("rtl");
    expect(bdis[0].textContent).toBe("ملعب الأبطال السباعي · ملاعب الصفوة المعمورة");
  });
});
