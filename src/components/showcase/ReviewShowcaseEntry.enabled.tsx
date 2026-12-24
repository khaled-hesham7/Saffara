import { Suspense } from "react";
import type { Locale } from "@/i18n/config";
import { M03ShellReview } from "./M03ShellReview";

export function ReviewShowcaseEntry({
  locale,
  switchLabel,
}: {
  locale: Locale;
  switchLabel: string;
}) {
  return (
    <Suspense fallback={null}>
      <M03ShellReview locale={locale} switchLabel={switchLabel} />
    </Suspense>
  );
}
