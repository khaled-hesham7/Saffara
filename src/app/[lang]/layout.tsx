import type { Metadata } from "next";
import { Alexandria, Barlow_Condensed } from "next/font/google";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import {
  LOCALES,
  getDirection,
  normalizeLocale,
  type Locale,
} from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { LocaleProvider } from "@/i18n/LocaleContext";
import { isReviewSurfaceEnabled } from "@/lib/review-gate";
import "@/styles/suffara.css";

const alexandria = Alexandria({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-alexandria",
  display: "swap",
});

const barlowCondensed = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["700"],
  variable: "--font-barlow-condensed",
  display: "swap",
});

export function generateStaticParams(): Array<{ lang: Locale }> {
  return LOCALES.map((lang) => ({ lang }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  if (!isReviewSurfaceEnabled()) {
    return {
      title: "Suffara",
      robots: {
        index: false,
        follow: false,
      },
    };
  }
  const { lang: rawLang } = await params;
  const lang = normalizeLocale(rawLang);
  if (!lang) {
    return {};
  }
  const dict = getDictionary(lang);
  return {
    title: dict.meta.title,
    description: dict.meta.description,
    robots: {
      index: false,
      follow: false,
    },
  };
}

export default async function SuffaraLocaleLayout({
  children,
  params,
}: Readonly<{
  children: ReactNode;
  params: Promise<{ lang: string }>;
}>) {
  const { lang: rawLang } = await params;
  const lang = normalizeLocale(rawLang);

  if (!lang) {
    notFound();
  }

  const dir = getDirection(lang);
  const dict = getDictionary(lang);

  return (
    <html
      lang={lang}
      dir={dir}
      className={`${alexandria.variable} ${barlowCondensed.variable}`}
    >
      <body>
        <LocaleProvider
          locale={lang}
          notFound={{
            title: dict.common.notFoundTitle,
            body: dict.common.notFoundBody,
            backHome: dict.common.backHome,
          }}
        >
          <a href="#main-content" className="sf-skip-link">
            {dict.common.skipToContent}
          </a>
          {children}
        </LocaleProvider>
      </body>
    </html>
  );
}
