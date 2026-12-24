import { notFound } from "next/navigation";
import { ReviewShowcaseEntry } from "@/components/showcase/ReviewShowcaseEntry.enabled";
import { normalizeLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { isReviewSurfaceEnabled } from "@/lib/review-gate";

// Build-time alias (@/review-entry) excludes showcase/fixture code from normal prod bundles.
// Runtime gate provides defense-in-depth if a review build runs without the runtime env flag.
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
    <ReviewShowcaseEntry
      locale={lang}
      switchLabel={dict.common.switchLanguageLabel}
    />
  );
}
