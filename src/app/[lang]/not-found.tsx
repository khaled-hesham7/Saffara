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
      className="mx-auto flex min-h-[75svh] max-w-[32rem] flex-col items-start justify-center gap-4 px-6 py-16"
    >
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="inline-block h-[2px] w-7 bg-[var(--sf-action)]"
        />
        <p className="sf-bidi-isolate sf-tabular text-xs font-bold tracking-wide text-[var(--sf-action)]">
          404
        </p>
      </div>
      <h1 className="text-2xl font-extrabold text-[var(--sf-text)] sm:text-3xl">
        {notFound.title}
      </h1>
      <p className="max-w-[44ch] text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-base">
        {notFound.body}
      </p>
      <Link
        href={homeHref}
        className="sf-touch-target mt-2 inline-flex min-h-[48px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-6 text-sm font-bold text-[var(--sf-on-action)] transition-colors hover:bg-[var(--sf-action-hover)]"
      >
        {notFound.backHome}
      </Link>
    </main>
  );
}
