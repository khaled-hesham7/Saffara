import Link from "next/link";
import { arDictionary } from "@/i18n/messages/ar";

export default function LocaleNotFound() {
  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-[70svh] max-w-[34rem] flex-col items-start justify-center gap-4 px-6 py-12"
    >
      <p className="sf-bidi-isolate sf-tabular text-sm font-semibold text-[var(--sf-danger)]">
        404
      </p>
      <h1 className="text-2xl font-bold text-[var(--sf-text)]">
        {arDictionary.common.notFoundTitle}
      </h1>
      <p className="text-base text-[var(--sf-text-secondary)]">
        {arDictionary.common.notFoundBody}
      </p>
      <Link
        href="/"
        className="sf-touch-target inline-flex items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-5 text-sm font-semibold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
      >
        {arDictionary.common.backHome}
      </Link>
    </main>
  );
}
