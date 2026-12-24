"use client";

import Link from "next/link";
import { useLocaleContext } from "@/i18n/LocaleContext";
import { localizePath } from "@/i18n/routing";

export default function LocaleNotFound() {
  const { locale, notFound } = useLocaleContext();
  const homeHref = localizePath(locale, "/");

  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-[70svh] max-w-[34rem] flex-col items-start justify-center gap-4 px-6 py-12"
    >
      <p className="sf-bidi-isolate sf-tabular text-sm font-semibold text-[var(--sf-danger)]">
        404
      </p>
      <h1 className="text-2xl font-bold text-[var(--sf-text)]">
        {notFound.title}
      </h1>
      <p className="text-base text-[var(--sf-text-secondary)]">
        {notFound.body}
      </p>
      <Link
        href={homeHref}
        className="sf-touch-target inline-flex items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-5 text-sm font-semibold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
      >
        {notFound.backHome}
      </Link>
    </main>
  );
}
