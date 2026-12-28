import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { normalizeLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";

/**
 * Dynamic catch-all inside `[lang]` so unknown root paths rewritten by `next.config.ts`
 * (e.g. `/nonexistent-public-check` -> `/ar/nonexistent-public-check`) AND
 * unknown `/en/*` paths SSR the branded localized `src/app/[lang]/not-found.tsx`
 * with a genuine HTTP 404 status, correct `<html lang dir>`, and `noindex`.
 */
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const { lang: rawLang } = await params;
  const lang = normalizeLocale(rawLang);
  if (!lang) {
    return { robots: { index: false, follow: false } };
  }
  const dict = getDictionary(lang);
  return {
    title: `${dict.common.notFoundTitle} | Suffara`,
    robots: { index: false, follow: false },
  };
}

export default async function LocalizedCatchAllNotFound({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<never> {
  const { lang: rawLang } = await params;
  const lang = normalizeLocale(rawLang);
  if (!lang) {
    notFound();
  }
  notFound();
}
