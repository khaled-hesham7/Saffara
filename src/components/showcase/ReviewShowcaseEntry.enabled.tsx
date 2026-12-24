import { Suspense } from "react";
import type { Locale } from "@/i18n/config";
import { M04PrototypeWorkbench } from "./M04PrototypeWorkbench";

export function ReviewShowcaseEntry({
  locale,
  switchLabel,
}: {
  locale: Locale;
  switchLabel: string;
}) {
  return (
    <Suspense fallback={null}>
      <M04PrototypeWorkbench locale={locale} switchLabel={switchLabel} />
    </Suspense>
  );
}
