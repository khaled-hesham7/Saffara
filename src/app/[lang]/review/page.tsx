import { notFound } from "next/navigation";
import { ReviewShowcaseEntry } from "@/components/showcase/ReviewShowcaseEntry.enabled";
import { normalizeLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { isReviewSurfaceEnabled } from "@/lib/review-gate";

// Preserves the gated M02–M04 review workbench at /review & /en/review.
// Build-time alias replaces ReviewShowcaseEntry.enabled with disabled stub in normal prod.
export const dynamic = "force-dynamic";

export default async function ReviewWorkbenchPage({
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
