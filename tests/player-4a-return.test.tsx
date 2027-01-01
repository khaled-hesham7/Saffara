import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import BookingStatusPage from "@/app/[lang]/bookings/[booking]/page";

const getPlayerBookingMock = vi.fn();
const getCurrentUserMock = vi.fn();

vi.mock("@/data/checkout/get-player-booking", () => ({
  getPlayerBooking: (...args: unknown[]) => getPlayerBookingMock(...args),
}));
vi.mock("@/data/discovery/get-pitch-detail", () => ({ getPitchDetail: vi.fn() }));
vi.mock("@/data/identity/get-current-user", () => ({
  getCurrentUser: (...args: unknown[]) => getCurrentUserMock(...args),
}));
vi.mock("@/features/checkout/transfer-recipients", () => ({
  getVerifiedTransferRecipientsForBooking: () => [],
}));
vi.mock("@/features/checkout/components/BookingStatusClient", () => ({
  BookingStatusClient: () => null,
}));
vi.mock("@/features/discovery/components/PublicSiteShell", () => ({
  PublicSiteShell: ({ children }: { children: ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/i18n/get-dictionary", () => ({
  getDictionary: () => ({ common: { switchLanguageLabel: "Switch" } }),
}));
vi.mock("@/lib/public-support", () => ({ getApprovedPublicChannels: () => ({}) }));

describe("P4a-C — Booking detail re-auth return context", () => {
  it.each(["ar", "en"])(
    "preserves only validated from_page and recognized price_mismatch notice (%s)",
    async (lang) => {
      getPlayerBookingMock.mockResolvedValueOnce({
        ok: false,
        error: { code: "unauthorized", status: 401 },
      });
      getCurrentUserMock.mockResolvedValueOnce({ status: "expired" });

      const screen = render(
        await BookingStatusPage({
          params: Promise.resolve({ lang, booking: "16" }),
          searchParams: Promise.resolve({
            from_page: "2",
            notice: "price_mismatch",
            unexpected: "discard",
          }),
        })
      );
      const link = screen.container.querySelector("main a[href*='login?']") as HTMLAnchorElement;
      expect(link).toBeTruthy();
      const back = new URL(
        new URL(link.href).searchParams.get("return_to")!,
        "https://suffara.local"
      );
      expect(back.pathname).toBe((lang === "en" ? "/en" : "") + "/bookings/16");
      expect(Object.fromEntries(back.searchParams)).toEqual({
        from_page: "2",
        notice: "price_mismatch",
      });
    }
  );

  it("drops invalid from_page and unrecognized notice values while preserving clean return", async () => {
    getPlayerBookingMock.mockResolvedValueOnce({
      ok: false,
      error: { code: "unauthorized", status: 401 },
    });
    getCurrentUserMock.mockResolvedValueOnce({ status: "anonymous" });

    const screen = render(
      await BookingStatusPage({
        params: Promise.resolve({ lang: "en", booking: "16" }),
        searchParams: Promise.resolve({
          from_page: "0",
          notice: "fake_paid",
          token: "should_drop",
        }),
      })
    );
    const link = screen.container.querySelector("main a[href*='login?']") as HTMLAnchorElement;
    expect(link).toBeTruthy();
    const back = new URL(
      new URL(link.href).searchParams.get("return_to")!,
      "https://suffara.local"
    );
    expect(back.pathname).toBe("/en/bookings/16");
    expect(Array.from(back.searchParams.keys())).toEqual([]);
  });

  it("shows no login link on forbidden or wrong-account 404 outcomes", async () => {
    getPlayerBookingMock.mockResolvedValueOnce({
      ok: false,
      error: { code: "not_found", status: 404 },
    });
    getCurrentUserMock.mockResolvedValueOnce({
      status: "authenticated",
      identity: { id: 2, name: "Other", role: "player", status: "active" },
    });
    const notFoundView = render(
      await BookingStatusPage({
        params: Promise.resolve({ lang: "en", booking: "16" }),
        searchParams: Promise.resolve({ from_page: "2", notice: "price_mismatch" }),
      })
    );
    expect(notFoundView.container.querySelector("main a[href*='login?']")).toBeNull();
    notFoundView.unmount();

    getPlayerBookingMock.mockResolvedValueOnce({
      ok: false,
      error: { code: "forbidden", status: 403 },
    });
    getCurrentUserMock.mockResolvedValueOnce({
      status: "restricted_checkout",
    });
    const forbiddenView = render(
      await BookingStatusPage({
        params: Promise.resolve({ lang: "en", booking: "16" }),
        searchParams: Promise.resolve({ from_page: "2" }),
      })
    );
    expect(forbiddenView.container.querySelector("main a[href*='login?']")).toBeNull();
  });
});
