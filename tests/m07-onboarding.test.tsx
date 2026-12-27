import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VenueApplicationForm } from "@/features/applications/components/VenueApplicationForm";

const actionMock = vi.fn();

vi.mock("@/actions/applications/submit-venue-application", () => ({
  submitVenueApplicationAction: (...args: unknown[]) => actionMock(...args),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/en/for-venues/apply",
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  actionMock.mockReset();
  vi.restoreAllMocks();
});

async function fillRequiredValid(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/Owner full name/i), "Sample Owner");
  await user.type(screen.getByLabelText(/Owner phone/i), "01001234567");
  await user.type(screen.getByLabelText(/Owner email/i), "owner@example.test");
  await user.type(screen.getByLabelText(/^Password/i), "SecretPass99!");
  await user.type(screen.getByLabelText(/Venue or complex name/i), "Floodlight Test Pitch");
  await user.type(screen.getByLabelText(/City/i), "Cairo");
  await user.type(screen.getByLabelText(/Street address/i), "15 Sample Street");
  await user.type(screen.getByLabelText(/Venue contact phone/i), "01209876543");
}

describe("M07 P09 VenueApplicationForm (S06) via D33 Server Action", () => {
  it("submits text-only via Server Action without logo, hides password in summary, prevents double submit, and ends at pending review", async () => {
    actionMock.mockImplementationOnce(async (fd: FormData) => {
      expect(fd).toBeInstanceOf(FormData);
      expect(fd.get("logo")).toBeNull();
      expect(fd.get("owner_phone")).toBe("01001234567");
      expect(fd.get("phone")).toBe("01209876543");
      return {
        ok: true,
        source: "review_fixture",
        data: {
          tenant: {
            id: 9001,
            name: "Floodlight Test Pitch",
            slug: "floodlight-test-pitch",
            companyName: null,
            logoUrl: null,
            phone: "01209876543",
            city: "Cairo",
            address: "15 Sample Street",
            description: null,
            status: "pending",
            preferredPlan: null,
            owner: { id: 9501, name: "Sample Owner", status: "inactive" },
            createdAt: "2026-12-27 16:00:00",
          },
          message: "Under review.",
        },
      };
    });

    const user = userEvent.setup();
    render(<VenueApplicationForm locale="en" isReviewMode={true} />);

    await fillRequiredValid(user);
    await user.click(screen.getByRole("button", { name: /Review details before submitting/i }));

    // Summary MUST NOT contain the raw password!
    expect(screen.getByText(/Password entered \(hidden for security\)/i)).toBeInTheDocument();
    expect(screen.queryByText("SecretPass99!")).not.toBeInTheDocument();
    expect(screen.getByText(/No logo attached/i)).toBeInTheDocument();

    const submitBtn = screen.getByRole("button", { name: /Submit application for review/i });
    await user.dblClick(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/Your venue application is pending review/i)).toBeInTheDocument();
    });
    expect(actionMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText("#9001")).toBeInTheDocument();
    expect(screen.getByText(/Inactive until approved/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /sign in|login/i })).not.toBeInTheDocument();
  });

  it("maps duplicate owner email (422) back to the exact owner email control and handles oversized logos before submit", async () => {
    actionMock.mockResolvedValueOnce({
      ok: false,
      source: "review_fixture",
      error: {
        code: "validation_error",
        status: 422,
        message: "The owner email address has already been taken.",
        fieldErrors: {
          owner_email: ["The owner email address has already been taken."],
        },
      },
    });

    const user = userEvent.setup();
    render(<VenueApplicationForm locale="en" isReviewMode={true} />);

    await fillRequiredValid(user);

    // Oversized logo rejected client-side with clear replace/remove action
    const input = screen.getByLabelText(/Venue logo or preview image/i);
    const oversized = new File([new Uint8Array(4_300_000)], "huge.png", { type: "image/png" });
    await user.upload(input, oversized);
    expect(screen.getByRole("alert")).toHaveTextContent(/4 MB/i);

    // Remove logo so text-only submission proceeds cleanly
    await user.click(screen.getByRole("button", { name: /Remove image/i }));
    await user.click(screen.getByRole("button", { name: /Review details before submitting/i }));
    await user.click(screen.getByRole("button", { name: /Submit application for review/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/Owner email/i)).toHaveAttribute("aria-invalid", "true");
    });
    expect(
      screen.getAllByText(/This owner email address is already registered/i).length
    ).toBeGreaterThanOrEqual(2);
  });

  it("explains uncertain timeout outcome (504) without auto-retrying", async () => {
    actionMock.mockResolvedValueOnce({
      ok: false,
      source: "review_fixture",
      error: {
        code: "timeout",
        status: 504,
        message: "Timeout",
        fieldErrors: null,
      },
    });

    const user = userEvent.setup();
    render(<VenueApplicationForm locale="en" isReviewMode={true} />);

    await fillRequiredValid(user);
    await user.click(screen.getByRole("button", { name: /Review details before submitting/i }));
    await user.click(screen.getByRole("button", { name: /Submit application for review/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Submission outcome could not be confirmed/i)
      ).toBeInTheDocument();
    });
    expect(actionMock).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/never auto-retry/i)).toBeInTheDocument();
  });
});
