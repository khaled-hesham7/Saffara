import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { arDictionary } from "@/i18n/messages/ar";
import { enDictionary } from "@/i18n/messages/en";

vi.mock("@/i18n/get-dictionary", () => ({
  getDictionary: (locale: string) => (locale === "ar" ? arDictionary : enDictionary),
}));

import AboutPage from "@/app/[lang]/about/page";
import ContactPage from "@/app/[lang]/contact/page";
import HomePage from "@/app/[lang]/page";
import { getApprovedSupportChannels } from "@/lib/public-support";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/contact",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/data/identity/get-current-user", () => ({
  getCurrentUser: vi.fn(async () => ({ status: "unauthenticated" })),
}));

vi.mock("@/lib/review-gate", () => ({
  isReviewSurfaceEnabled: () => false,
}));

describe("Public Landing Step 2 — Contact Suffara", () => {
  it("omits unconfigured or malformed platform support details without falling back to placeholders", () => {
    expect(getApprovedSupportChannels({})).toEqual({
      email: null,
      emailHref: null,
      whatsappLabel: null,
      whatsappHref: null,
    });

    expect(
      getApprovedSupportChannels({
        SUFFARA_SUPPORT_EMAIL: "not-an-email",
        SUFFARA_SUPPORT_WHATSAPP: "123",
      })
    ).toEqual({
      email: null,
      emailHref: null,
      whatsappLabel: null,
      whatsappHref: null,
    });

    const configured = getApprovedSupportChannels({
      SUFFARA_SUPPORT_EMAIL: "help@suffara.example",
      SUFFARA_SUPPORT_WHATSAPP: "+20 100 000 0000",
    });
    expect(configured.emailHref).toBe("mailto:help@suffara.example");
    expect(configured.whatsappHref).toBe("https://wa.me/201000000000");
  });

  it("renders three distinct destinations in Arabic RTL with honest pending support copy and no form", async () => {
    const prevEmail = process.env.SUFFARA_SUPPORT_EMAIL;
    const prevWa = process.env.SUFFARA_SUPPORT_WHATSAPP;
    delete process.env.SUFFARA_SUPPORT_EMAIL;
    delete process.env.SUFFARA_SUPPORT_WHATSAPP;

    try {
      const ui = await ContactPage({ params: Promise.resolve({ lang: "ar" }) });
      const { container } = render(ui);

      const main = container.querySelector("main")!;
      expect(within(main).getByRole("link", { name: /افتح الملاعب للتواصل مع الملعب/ })).toHaveAttribute(
        "href",
        "/explore"
      );
      expect(within(main).getByRole("link", { name: /قدّم طلب تسجيل ملعبك/ })).toHaveAttribute(
        "href",
        "/for-venues/apply"
      );
      expect(within(main).getByText(/قنوات الدعم الرسمية للمنصة/)).toBeInTheDocument();
      expect(container.querySelector("form")).toBeNull();
      expect(container.querySelector('a[href^="mailto:"]')).toBeNull();
      expect(container.querySelector('a[href^="tel:"]')).toBeNull();
      expect(container.querySelector('a[href*="wa.me"]')).toBeNull();
    } finally {
      if (prevEmail !== undefined) process.env.SUFFARA_SUPPORT_EMAIL = prevEmail;
      if (prevWa !== undefined) process.env.SUFFARA_SUPPORT_WHATSAPP = prevWa;
    }
  });

  it("renders three distinct destinations in English LTR with localized links", async () => {
    const prevEmail = process.env.SUFFARA_SUPPORT_EMAIL;
    const prevWa = process.env.SUFFARA_SUPPORT_WHATSAPP;
    delete process.env.SUFFARA_SUPPORT_EMAIL;
    delete process.env.SUFFARA_SUPPORT_WHATSAPP;

    try {
      const ui = await ContactPage({ params: Promise.resolve({ lang: "en" }) });
      const { container } = render(ui);

      expect(screen.getByRole("link", { name: /Explore pitches to contact a venue/i })).toHaveAttribute(
        "href",
        "/en/explore"
      );
      expect(screen.getByRole("link", { name: /Apply to list your venue/i })).toHaveAttribute(
        "href",
        "/en/for-venues/apply"
      );
      expect(screen.getByText(/Official platform support contact details/i)).toBeInTheDocument();
      expect(container.querySelector("form")).toBeNull();
    } finally {
      if (prevEmail !== undefined) process.env.SUFFARA_SUPPORT_EMAIL = prevEmail;
      if (prevWa !== undefined) process.env.SUFFARA_SUPPORT_WHATSAPP = prevWa;
    }
  });
});

describe("Public support destinations", () => {
  for (const lang of ["ar", "en"]) {
    for (const mode of ["email", "whatsapp", "both"]) {
      it(`shows only the configured ${mode} links for ${lang}`, async () => {
        try {
          vi.stubEnv("SUFFARA_SUPPORT_EMAIL", mode === "whatsapp" ? "" : "help@example.test");
          vi.stubEnv("SUFFARA_SUPPORT_WHATSAPP", mode === "email" ? "" : "+20 100 000 0000");
          const { container } = render(await ContactPage({ params: Promise.resolve({ lang }) }));
          const main = container.querySelector("main")!;
          expect(main.querySelector('a[href^="mailto:"]')?.getAttribute("href")).toEqual(
            mode === "whatsapp" ? undefined : "mailto:help@example.test"
          );
          expect(main.querySelector('a[href^="https://wa.me/"]')?.getAttribute("href")).toEqual(
            mode === "email" ? undefined : "https://wa.me/201000000000"
          );
          expect(main.querySelector('[role="note"]')).toBeNull();
        } finally {
          vi.unstubAllEnvs();
        }
      });
    }
  }
  it.each(["000000000000", "invalid201000000000", "01000000000", "+20 100 ext 1", "++201000000000"])(
    "rejects a malformed or local WhatsApp destination %s",
    (s) => {
      expect(getApprovedSupportChannels({ SUFFARA_SUPPORT_WHATSAPP: s }).whatsappHref).toBeNull();
    }
  );
});

describe("Configured public footer", () => {
  for (const lang of ["ar", "en"]) {
    for (const [name, Page] of [
      ["Contact", ContactPage],
      ["About", AboutPage],
      ["Home", HomePage],
    ] as const) {
      it(`shows the approved destinations in the ${name} footer (${lang})`, async () => {
        try {
          vi.stubEnv("SUFFARA_SUPPORT_EMAIL", "help@example.test");
          vi.stubEnv("SUFFARA_SUPPORT_WHATSAPP", "+20 100 000 0000");
          vi.stubEnv("SUFFARA_SOCIAL_INSTAGRAM", "https://www.instagram.com/example/");
          const { container } = render(await Page({ params: Promise.resolve({ lang }) }));
          const footer = container.querySelector("footer")!;
          for (const url of [
            "mailto:help@example.test",
            "https://wa.me/201000000000",
            "https://www.instagram.com/example/",
          ]) {
            expect.soft(footer.querySelector(`a[href="${url}"]`), url).toBeInTheDocument();
          }
        } finally {
          vi.unstubAllEnvs();
        }
      });
    }
  }
});
