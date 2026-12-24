import { notFound } from "next/navigation";
import { M02Showcase } from "@/components/showcase/M02Showcase";
import { normalizeLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { isReviewSurfaceEnabled } from "@/lib/review-gate";

// Evaluated per request so normal production deployments never expose the M02 showcase.
export const dynamic = "force-dynamic";

export default async function ReviewShowcasePage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  if (!isReviewSurfaceEnabled()) {
    notFound();
  }

  const { lang: rawLang } = await params;
  const lang = normalizeLocale(rawLang);

  if (!lang) {
    notFound();
  }

  const dict = getDictionary(lang);

  return (
    <M02Showcase
      locale={lang}
      switchLabel={dict.common.switchLanguageLabel}
    />
  );
}
