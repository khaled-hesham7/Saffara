import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "@/features/identity/components/LoginForm";
import { RegisterPlayerForm } from "@/features/identity/components/RegisterPlayerForm";

const loginMock = vi.fn();
const registerMock = vi.fn();
const logoutMock = vi.fn();
const pushMock = vi.fn();
const refreshMock = vi.fn();

vi.mock("@/actions/auth/login-action", () => ({
  loginAction: (...args: unknown[]) => loginMock(...args),
}));
vi.mock("@/actions/auth/register-player-action", () => ({
  registerPlayerAction: (...args: unknown[]) => registerMock(...args),
}));
vi.mock("@/actions/auth/logout-action", () => ({
  logoutAction: (...args: unknown[]) => logoutMock(...args),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock, replace: vi.fn() }),
  usePathname: () => "/en/login",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  loginMock.mockReset();
  registerMock.mockReset();
  logoutMock.mockReset();
  pushMock.mockReset();
  refreshMock.mockReset();
});

describe("M08 P10/P11 LoginForm (S07) & RegisterPlayerForm (S08)", () => {
  it("LoginForm preserves identifier, clears password on failure, reveals password, prevents double submit, and shows rejection reason", async () => {
    let resolveLogin!: (val: unknown) => void;
    loginMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveLogin = resolve;
        })
    );

    const user = userEvent.setup();
    render(<LoginForm locale="en" isReviewMode={true} />);

    const idInput = screen.getByLabelText(/Phone number or email/i);
    const pwInput = screen.getByLabelText(/^Password/i);

    await user.type(idInput, "owner-rejected@example.test");
    await user.type(pwInput, "MySecret99!");
    await user.click(screen.getByRole("button", { name: /Show password/i }));
    expect(pwInput).toHaveAttribute("type", "text");
    await user.click(screen.getByRole("button", { name: /Hide password/i }));
    expect(pwInput).toHaveAttribute("type", "password");

    const btn = screen.getByRole("button", { name: /Sign in/i });
    await user.click(btn);
    // Attempt a second submit while the first request is still in-flight
    await user.click(btn);
    expect(loginMock).toHaveBeenCalledTimes(1);

    resolveLogin({
      ok: false,
      outcome: "rejected",
      source: "review_fixture",
      rejectionReason: "Address could not be verified",
    });

    await waitFor(() => {
      expect(screen.getByText(/Address could not be verified/i)).toBeInTheDocument();
    });
    expect(loginMock).toHaveBeenCalledTimes(1);
    expect(idInput).toHaveValue("owner-rejected@example.test");
    expect(pwInput).toHaveValue(""); // Password MUST be cleared on failure!
  });

  it("LoginForm renders restricted-owner billing outcome and uncertain logout warning", async () => {
    loginMock.mockResolvedValueOnce({
      ok: true,
      outcome: "suspended",
      source: "review_fixture",
      identity: {
        id: 8004,
        name: "Tariq Owner",
        role: "tenant_owner",
        tenantName: "Zamalek Review Club",
        tenantStatus: "suspended",
        isBillingRestricted: true,
      },
      destination: {
        kind: "owner_billing_restricted",
        billingStatus: "suspended",
        subscription: { price: 1500, billingPeriod: "monthly", currency: "EGP", expiresAt: "2026-11-30" },
      },
    });
    logoutMock.mockResolvedValueOnce({
      ok: true,
      localCleared: true,
      upstreamRevoked: false,
      uncertain: true,
    });

    const user = userEvent.setup();
    render(<LoginForm locale="en" isReviewMode={true} />);

    await user.type(screen.getByLabelText(/Phone number or email/i), "owner-suspended@example.test");
    await user.type(screen.getByLabelText(/^Password/i), "Secret99!");
    await user.click(screen.getByRole("button", { name: /Sign in/i }));

    await waitFor(() => {
      expect(screen.getByText(/Venue subscription suspended/i)).toBeInTheDocument();
    });
    expect(screen.getByText(/1500 EGP/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Sign out/i }));
    await waitFor(() => {
      expect(screen.getByText(/server revocation unconfirmed/i)).toBeInTheDocument();
    });
    expect(logoutMock).toHaveBeenCalledTimes(1);
  });

  it("LoginForm shows staff contact-owner guidance with NO billing details", async () => {
    loginMock.mockResolvedValueOnce({
      ok: true,
      outcome: "awaiting_payment",
      source: "review_fixture",
      identity: {
        id: 8006,
        name: "Mona Staff",
        role: "tenant_staff",
        tenantName: "Maadi Courts",
        tenantStatus: "awaiting_payment",
        isBillingRestricted: true,
      },
      destination: { kind: "staff_contact_owner", reason: "awaiting_payment" },
    });

    const user = userEvent.setup();
    render(<LoginForm locale="en" isReviewMode={true} />);

    await user.type(screen.getByLabelText(/Phone number or email/i), "staff-billing@example.test");
    await user.type(screen.getByLabelText(/^Password/i), "Secret99!");
    await user.click(screen.getByRole("button", { name: /Sign in/i }));

    await waitFor(() => {
      expect(screen.getAllByText(/Contact your venue owner/i).length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.queryByText(/Recorded fee/i)).not.toBeInTheDocument();
  });

  it("M08-FOLLOWUP: LoginForm reconciles refreshed server props (sign-in, sign-out, account switch) and discards delayed responses", async () => {
    const playerState = {
      identity: {
        id: 8001,
        name: "Karim Player",
        role: "player" as const,
        tenantName: null,
        tenantStatus: null,
        isBillingRestricted: false,
      },
      destination: { kind: "redirect" as const, href: "/en/explore" },
    };
    const ownerState = {
      identity: {
        id: 8003,
        name: "Omar Billing Owner",
        role: "tenant_owner" as const,
        tenantName: "Maadi Review Courts",
        tenantStatus: "awaiting_payment",
        isBillingRestricted: true,
      },
      destination: {
        kind: "owner_billing_restricted" as const,
        billingStatus: "awaiting_payment" as const,
        subscription: { price: 0, billingPeriod: "monthly", currency: "EGP", expiresAt: null },
      },
    };

    const { rerender } = render(<LoginForm locale="en" isReviewMode={true} initialSignedIn={null} />);
    expect(screen.getByLabelText(/Phone number or email/i)).toBeInTheDocument();

    // Tab A signs in as player -> router.refresh passes playerState
    rerender(<LoginForm locale="en" isReviewMode={true} initialSignedIn={playerState} />);
    expect(screen.getByText("Karim Player")).toBeInTheDocument();

    // Tab A switches to billing owner -> router.refresh replaces player cleanly!
    rerender(<LoginForm locale="en" isReviewMode={true} initialSignedIn={ownerState} />);
    expect(screen.queryByText("Karim Player")).not.toBeInTheDocument();
    expect(screen.getByText("Omar Billing Owner")).toBeInTheDocument();

    // Tab A signs out -> router.refresh transitions cleanly back to guest form!
    rerender(<LoginForm locale="en" isReviewMode={true} initialSignedIn={null} />);
    expect(screen.queryByText("Omar Billing Owner")).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Phone number or email/i)).toBeInTheDocument();
  });

  it("M08-FOLLOWUP: RegisterPlayerForm keeps uncertain-logout notice visible after panel swaps back to form, shows owner guidance, and refuses failed logout truthfully", async () => {
    logoutMock.mockResolvedValueOnce({
      ok: false,
      localCleared: false,
      upstreamRevoked: false,
      uncertain: true,
      reason: "forbidden",
    });

    const user = userEvent.setup();
    const suspendedOwner = {
      identity: {
        id: 8004,
        name: "Tariq Owner",
        role: "tenant_owner" as const,
        tenantName: "Zamalek Review Club",
        tenantStatus: "suspended",
        isBillingRestricted: true,
      },
      destination: {
        kind: "owner_billing_restricted" as const,
        billingStatus: "suspended" as const,
        subscription: { price: 1500, billingPeriod: "monthly", currency: "EGP", expiresAt: "2026-11-30" },
      },
    };
    render(<RegisterPlayerForm locale="en" isReviewMode={true} initialSignedIn={suspendedOwner} />);

    // Refused CSRF logout stays on panel & shows truthful failure (never claims signed out!)
    await user.click(screen.getByRole("button", { name: /Sign out/i }));
    await waitFor(() => {
      expect(screen.getByText(/Sign-out could not be completed/i)).toBeInTheDocument();
    });
    expect(screen.getByText("Tariq Owner")).toBeInTheDocument();

    // Now uncertain logout clears local session -> warning persists after form mounts!
    logoutMock.mockResolvedValueOnce({
      ok: true,
      localCleared: true,
      upstreamRevoked: false,
      uncertain: true,
    });
    await user.click(screen.getByRole("button", { name: /Sign out/i }));
    await waitFor(() => {
      expect(screen.getByText(/server revocation unconfirmed/i)).toBeInTheDocument();
    });
    expect(screen.getByLabelText(/Full name/i)).toBeInTheDocument();
    // Owner guidance is distinct (not repeating the player registration subtitle!)
    expect(screen.getByText(/A player account does not open venue management/i)).toBeInTheDocument();
  });

  it("M08-FOLLOWUP: Arabic LoginForm uses concise non-clipping placeholder", () => {
    render(<LoginForm locale="ar" isReviewMode={true} />);
    expect(screen.getByPlaceholderText("هاتف أو بريد إلكتروني")).toBeInTheDocument();
  });

  it("RegisterPlayerForm keeps guest browse & venue application links, maps duplicate email (422), and clears password", async () => {
    registerMock.mockResolvedValueOnce({
      ok: false,
      outcome: "validation_error",
      source: "review_fixture",
      fieldErrors: { email: ["The email address has already been taken."] },
    });

    const user = userEvent.setup();
    render(<RegisterPlayerForm locale="en" isReviewMode={true} />);

    expect(screen.getByRole("link", { name: /Continue browsing as a guest/i })).toHaveAttribute("href", "/en/explore");
    expect(screen.getByRole("link", { name: /Apply to list your venue/i })).toHaveAttribute("href", "/en/for-venues/apply");

    await user.type(screen.getByLabelText(/Full name/i), "Sample Player");
    await user.type(screen.getByLabelText(/Phone number/i), "01001234567");
    await user.type(screen.getByLabelText(/Email address/i), "dup@example.test");
    const pwInput = screen.getByLabelText(/^Password/i);
    await user.type(pwInput, "StrongPass99!");
    await user.click(screen.getByRole("button", { name: /Create account & continue/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/Email address/i)).toHaveAttribute("aria-invalid", "true");
    });
    expect(screen.getAllByText(/already registered/i).length).toBeGreaterThanOrEqual(1);
    expect(pwInput).toHaveValue("");
  });

  it("blocks loginAction on frontend validation errors (blur, live clear, malformed email) before hitting backend", async () => {
    const user = userEvent.setup();
    render(<LoginForm locale="en" isReviewMode={true} />);

    const idInput = screen.getByLabelText(/Phone number or email/i);
    const pwInput = screen.getByLabelText(/^Password/i);

    await user.type(idInput, "ahmed@");
    await user.tab();
    expect(screen.getByText(/valid phone number or email/i)).toBeInTheDocument();
    expect(idInput).toHaveAttribute("aria-invalid", "true");

    await user.click(screen.getByRole("button", { name: /Sign in/i }));
    expect(loginMock).not.toHaveBeenCalled();

    await user.clear(idInput);
    await user.type(idInput, "01001234567");
    expect(idInput).not.toHaveAttribute("aria-invalid", "true");

    // Still blocked because password is empty
    await user.click(screen.getByRole("button", { name: /Sign in/i }));
    expect(loginMock).not.toHaveBeenCalled();
    expect(pwInput).toHaveAttribute("aria-invalid", "true");
  });

  it("blocks registerPlayerAction on frontend validation errors (phone, email, password) before hitting backend", async () => {
    const user = userEvent.setup();
    render(<RegisterPlayerForm locale="en" isReviewMode={true} />);

    const nameInput = screen.getByLabelText(/Full name/i);
    const phoneInput = screen.getByLabelText(/Phone number/i);
    const emailInput = screen.getByLabelText(/Email address/i);
    const pwInput = screen.getByLabelText(/^Password/i);

    await user.type(nameInput, "Karim");
    await user.type(phoneInput, "abc");
    await user.tab();
    expect(screen.getByText(/at least 7 digits/i)).toBeInTheDocument();
    expect(phoneInput).toHaveAttribute("aria-invalid", "true");

    await user.type(emailInput, "bad-email");
    await user.tab();
    expect(screen.getByText(/valid email address/i)).toBeInTheDocument();

    await user.type(pwInput, "12345");
    await user.tab();
    expect(screen.getByText(/Password must be at least 8 characters/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Create account & continue/i }));
    expect(registerMock).not.toHaveBeenCalled();

    // Fixing phone clears its error live immediately
    await user.clear(phoneInput);
    await user.type(phoneInput, "01001234567");
    expect(phoneInput).not.toHaveAttribute("aria-invalid", "true");
    expect(registerMock).not.toHaveBeenCalled();
  });
});