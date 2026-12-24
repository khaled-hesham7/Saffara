import { notFound } from "next/navigation";
import type { Locale } from "@/i18n/config";

export function ReviewShowcaseEntry(_props: {
  locale: Locale;
  switchLabel: string;
}) {
  void _props;
  notFound();
}
