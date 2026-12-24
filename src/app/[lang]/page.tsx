import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LocaleSwitcher } from "@/components/foundation/LocaleSwitcher";
import {
  LOCALE_METADATA,
  getDirection,
  normalizeLocale,
} from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import {
  formatCurrency,
  formatDate,
  formatPhoneDisplay,
  formatTime,
  normalizeDigits,
  resolveActualCalendarDate,
} from "@/lib/format";
import { isReviewSurfaceEnabled } from "@/lib/review-gate";

// Evaluated per request so a production build never bakes in the M01 review surface.
export const dynamic = "force-dynamic";

export default async function FoundationReviewPage({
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

  const dir = getDirection(lang);
  const meta = LOCALE_METADATA[lang];
  const dict = getDictionary(lang);
  const copy = dict.foundationReview;

  const sampleOperatingDate = "2026-12-24";
  const sampleShiftOpening = "08:00";
  const sampleShiftClosing = "02:00";
  const sampleOvernightClock = "01:00";
  const sampleActualDateResult = resolveActualCalendarDate(
    sampleOperatingDate,
    sampleOvernightClock,
    sampleShiftOpening,
    sampleShiftClosing
  );
  const sampleActualDateDisplay =
    sampleActualDateResult.status === "resolved"
      ? sampleActualDateResult.actualDate
      : dict.common.unavailable;
  const samplePhone = formatPhoneDisplay("01012345678");
  const sampleEmail = "review@suffara.example";
  const sampleNormalizedDigits = normalizeDigits("١٢٣٠");

  const semanticSwatches = [
    {
      key: "canvas",
      label: copy.roleLabels.canvas,
      cssVar: "var(--sf-canvas)",
      hex: "#F3F7F2",
      textHex: "#0C2823",
    },
    {
      key: "surface",
      label: copy.roleLabels.surface,
      cssVar: "var(--sf-surface)",
      hex: "#FFFFFF",
      textHex: "#0C2823",
    },
    {
      key: "surfaceSelected",
      label: copy.roleLabels.surfaceSelected,
      cssVar: "var(--sf-surface-selected)",
      hex: "#E1F2E9",
      textHex: "#0C2823",
    },
    {
      key: "text",
      label: copy.roleLabels.text,
      cssVar: "var(--sf-text)",
      hex: "#0C2823",
      textHex: "#FFFFFF",
    },
    {
      key: "textSecondary",
      label: copy.roleLabels.textSecondary,
      cssVar: "var(--sf-text-secondary)",
      hex: "#405B54",
      textHex: "#FFFFFF",
    },
    {
      key: "action",
      label: copy.roleLabels.action,
      cssVar: "var(--sf-action)",
      hex: "#005442",
      textHex: "#FFFFFF",
    },
    {
      key: "call",
      label: copy.roleLabels.call,
      cssVar: "var(--sf-call)",
      hex: "#092C29",
      textHex: "#FFFFFF",
    },
    {
      key: "accent",
      label: copy.roleLabels.accent,
      cssVar: "var(--sf-accent)",
      hex: "#CBFA53",
      textHex: "#092C29",
    },
    {
      key: "success",
      label: copy.roleLabels.success,
      cssVar: "var(--sf-success)",
      hex: "#14633B",
      textHex: "#FFFFFF",
    },
    {
      key: "warning",
      label: copy.roleLabels.warning,
      cssVar: "var(--sf-warning)",
      hex: "#804500",
      textHex: "#FFFFFF",
    },
    {
      key: "danger",
      label: copy.roleLabels.danger,
      cssVar: "var(--sf-danger)",
      hex: "#AC213A",
      textHex: "#FFFFFF",
    },
    {
      key: "info",
      label: copy.roleLabels.info,
      cssVar: "var(--sf-info)",
      hex: "#135488",
      textHex: "#FFFFFF",
    },
  ] as const;

  const fallbackSwitchHref = lang === "ar" ? "/en" : "/";
  const fallbackSwitchText = lang === "ar" ? "English" : "العربية";

  return (
    <div className="min-h-screen bg-[var(--sf-canvas)] text-[var(--sf-text)]">
      <header
        className="sticky top-0 z-[var(--sf-z-header)] border-b border-[var(--sf-divider)] bg-[var(--sf-surface)]"
        style={{ boxShadow: "var(--sf-shadow-nav)" }}
      >
        <div className="mx-auto flex max-w-[var(--sf-container-public)] flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] text-sm font-bold text-[var(--sf-on-action)]"
              aria-hidden="true"
            >
              S
            </span>
            <div className="min-w-0">
              <span
                className="sf-bidi-isolate block text-base font-bold leading-tight text-[var(--sf-text)]"
                lang="en"
              >
                {dict.common.brandName}
              </span>
              <span className="block text-xs text-[var(--sf-text-secondary)]">
                {copy.badge}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-[var(--sf-radius-xs)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--sf-text-secondary)]">
              <span>{dict.common.currentLocaleLabel}:</span>
              <span className="sf-bidi-isolate font-semibold text-[var(--sf-text)]">
                {meta.code}
              </span>
              <span aria-hidden="true">·</span>
              <span>{dict.common.directionLabel}:</span>
              <span className="sf-bidi-isolate font-semibold uppercase text-[var(--sf-text)]">
                {dir}
              </span>
            </div>

            <Suspense
              fallback={
                <Link
                  href={fallbackSwitchHref}
                  className="sf-touch-target inline-flex items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-4 text-sm font-semibold text-[var(--sf-text)]"
                >
                  {fallbackSwitchText}
                </Link>
              }
            >
              <LocaleSwitcher
                currentLocale={lang}
                label={dict.common.switchLanguageLabel}
              />
            </Suspense>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto max-w-[var(--sf-container-public)] space-y-12 px-4 py-8 sm:px-6 sm:py-12 lg:px-8"
      >
        <section className="space-y-4">
          <p className="inline-flex items-center rounded-[var(--sf-radius-xs)] border border-[var(--sf-border-control)] bg-[var(--sf-surface-selected)] px-3 py-1 text-xs font-semibold text-[var(--sf-action)]">
            {copy.badge}
          </p>
          <h1 className="max-w-[30ch] text-[1.625rem] font-bold leading-[1.45] text-[var(--sf-text)] sm:text-[2rem] sm:leading-[1.35]">
            {copy.heading}
          </h1>
          <p className="max-w-[var(--sf-measure-reading)] text-base text-[var(--sf-text-secondary)]">
            {copy.lead}
          </p>
          <aside className="max-w-[var(--sf-measure-reading)] rounded-[var(--sf-radius-control)] border-s-4 border-s-[var(--sf-warning)] bg-[var(--sf-surface)] px-4 py-4 text-sm leading-[1.8] text-[var(--sf-text)]">
            {copy.scopeNotice}
          </aside>
        </section>

        <section
          aria-labelledby="campaign-band-heading"
          className="sf-on-dark-band overflow-hidden rounded-[var(--sf-radius-media)] bg-[var(--sf-campaign-bg)] p-6 text-[var(--sf-campaign-text)] sm:p-10"
        >
          <div className="max-w-[64ch] space-y-5">
            <h2
              id="campaign-band-heading"
              className="text-sm font-semibold text-[var(--sf-campaign-accent)]"
            >
              {copy.campaignSectionTitle} · {copy.campaignEyebrow}
            </h2>
            <p
              className={
                lang === "en"
                  ? "sf-campaign-headline-en text-[2.5rem] sm:text-[3.75rem]"
                  : "sf-campaign-headline-ar text-[2.125rem] sm:text-[3.25rem]"
              }
            >
              {copy.campaignHeadline}
            </p>
            <p className="text-base text-[var(--sf-neutral-200)]">
              {copy.campaignSubcopy}
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <span className="sf-touch-target inline-flex min-w-[10.5rem] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-campaign-accent)] px-6 text-base font-semibold text-[var(--sf-campaign-on-accent)]">
                {copy.primaryActionSample}
              </span>
              <span className="sf-touch-target inline-flex min-w-[10.5rem] items-center justify-center rounded-[var(--sf-radius-control)] border-2 border-[var(--sf-white)] bg-transparent px-6 text-base font-semibold text-[var(--sf-white)]">
                {copy.secondaryActionSample}
              </span>
            </div>
          </div>
        </section>

        <section aria-labelledby="tokens-heading" className="space-y-5">
          <div className="space-y-2">
            <h2
              id="tokens-heading"
              className="text-[1.5rem] font-semibold text-[var(--sf-text)]"
            >
              {copy.tokensSectionTitle}
            </h2>
            <p className="max-w-[var(--sf-measure-reading)] text-sm text-[var(--sf-text-secondary)]">
              {copy.tokensSectionLead}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {semanticSwatches.map((swatch) => (
              <div
                key={swatch.key}
                className="overflow-hidden rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-surface)]"
              >
                <div
                  className="flex h-16 items-end justify-between px-3 py-2 text-xs font-semibold"
                  style={{
                    backgroundColor: swatch.cssVar,
                    color: swatch.textHex,
                  }}
                >
                  <span className="sf-bidi-isolate sf-tabular">{swatch.hex}</span>
                </div>
                <div className="px-3 py-2.5 text-sm font-medium text-[var(--sf-text)]">
                  {swatch.label}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="type-heading" className="sf-panel space-y-6 p-6">
          <h2
            id="type-heading"
            className="text-[1.5rem] font-semibold text-[var(--sf-text)]"
          >
            {copy.typeSectionTitle}
          </h2>
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="space-y-2 border-s-4 border-s-[var(--sf-action)] ps-4">
              <p className="text-xs font-medium text-[var(--sf-text-secondary)]">
                {copy.typeArabicLabel}
              </p>
              <p lang="ar" dir="rtl" className="sf-campaign-headline-ar text-2xl">
                حجز واضح لكل ملعب ولكل وردية
              </p>
              <p className="text-base text-[var(--sf-text-secondary)]">
                {copy.typeBodySample}
              </p>
            </div>
            <div className="space-y-2 border-s-4 border-s-[var(--sf-call)] ps-4">
              <p className="text-xs font-medium text-[var(--sf-text-secondary)]">
                {copy.typeEnglishLabel}
              </p>
              <p lang="en" dir="ltr" className="sf-campaign-headline-en text-[2.25rem] text-start">
                Night Match Under Floodlights
              </p>
              <p lang="en" dir="ltr" className="sf-tabular text-start text-base text-[var(--sf-text-secondary)]">
                01:00 · 25 Dec 2026 · EGP 400
              </p>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="formatting-heading"
          className="sf-panel space-y-5 p-6"
        >
          <div className="space-y-2">
            <h2
              id="formatting-heading"
              className="text-[1.5rem] font-semibold text-[var(--sf-text)]"
            >
              {copy.formattingSectionTitle}
            </h2>
            <p className="max-w-[var(--sf-measure-reading)] text-sm text-[var(--sf-text-secondary)]">
              {copy.formattingSectionLead}
            </p>
          </div>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-4">
              <dt className="text-xs font-medium text-[var(--sf-text-secondary)]">
                {copy.dateLabel}
              </dt>
              <dd className="mt-1 text-base font-semibold text-[var(--sf-text)]">
                {formatDate(sampleOperatingDate, lang)}
              </dd>
            </div>
            <div className="rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-4">
              <dt className="text-xs font-medium text-[var(--sf-text-secondary)]">
                {copy.overnightOperatingLabel}
              </dt>
              <dd className="mt-1 sf-tabular text-base font-semibold text-[var(--sf-text)]">
                <span className="sf-bidi-isolate">{sampleOperatingDate}</span>
              </dd>
            </div>
            <div className="rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-surface-selected)] p-4">
              <dt className="text-xs font-medium text-[var(--sf-action)]">
                {copy.overnightActualLabel}
              </dt>
              <dd className="mt-1 sf-tabular text-base font-semibold text-[var(--sf-text)]">
                <span className="sf-bidi-isolate">{sampleActualDateDisplay}</span>
              </dd>
            </div>
            <div className="rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-4">
              <dt className="text-xs font-medium text-[var(--sf-text-secondary)]">
                {copy.playerTimeLabel}
              </dt>
              <dd className="mt-1 sf-tabular text-base font-semibold text-[var(--sf-text)]">
                <span className="sf-bidi-isolate">
                  {formatTime(sampleOvernightClock, lang, "player")}
                </span>
              </dd>
            </div>
            <div className="rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-4">
              <dt className="text-xs font-medium text-[var(--sf-text-secondary)]">
                {copy.staffTimeLabel}
              </dt>
              <dd className="mt-1 sf-tabular text-base font-semibold text-[var(--sf-text)]">
                <span className="sf-bidi-isolate">
                  {formatTime(sampleOvernightClock, lang, "staff")}
                </span>
              </dd>
            </div>
            <div className="rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-4">
              <dt className="text-xs font-medium text-[var(--sf-text-secondary)]">
                {copy.currencyPriceLabel}
              </dt>
              <dd className="mt-1 sf-tabular text-base font-semibold text-[var(--sf-text)]">
                <span className="sf-bidi-isolate">
                  {formatCurrency(400, lang, "EGP")}
                </span>
              </dd>
            </div>
            <div className="rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-4">
              <dt className="text-xs font-medium text-[var(--sf-text-secondary)]">
                {copy.currencyZeroLabel}
              </dt>
              <dd className="mt-1 sf-tabular text-base font-semibold text-[var(--sf-text)]">
                <span className="sf-bidi-isolate">
                  {formatCurrency(0, lang, "EGP")}
                </span>
              </dd>
            </div>
            <div className="rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-4">
              <dt className="text-xs font-medium text-[var(--sf-text-secondary)]">
                {copy.currencyMissingLabel}
              </dt>
              <dd className="mt-1 text-base font-semibold text-[var(--sf-text-secondary)]">
                {formatCurrency(null, lang, "EGP")}
              </dd>
            </div>
            <div className="rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-4">
              <dt className="text-xs font-medium text-[var(--sf-text-secondary)]">
                {copy.phoneLabel}
              </dt>
              <dd className="mt-1 sf-tabular text-base font-semibold text-[var(--sf-text)]">
                <span className="sf-bidi-isolate">{samplePhone}</span>
              </dd>
            </div>
            <div className="rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-4">
              <dt className="text-xs font-medium text-[var(--sf-text-secondary)]">
                {copy.emailLabel}
              </dt>
              <dd className="mt-1 text-base font-semibold text-[var(--sf-text)]">
                <span className="sf-bidi-isolate break-all">{sampleEmail}</span>
              </dd>
            </div>
            <div className="rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-4">
              <dt className="text-xs font-medium text-[var(--sf-text-secondary)]">
                {copy.normalizedDigitsLabel}
              </dt>
              <dd className="mt-1 sf-tabular text-base font-semibold text-[var(--sf-text)]">
                <span className="sf-bidi-isolate">{sampleNormalizedDigits}</span>
              </dd>
            </div>
          </dl>
        </section>

        <section
          aria-labelledby="routing-heading"
          className="flex flex-col items-start justify-between gap-4 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6 sm:flex-row sm:items-center"
        >
          <div className="space-y-1">
            <h2
              id="routing-heading"
              className="text-lg font-semibold text-[var(--sf-text)]"
            >
              {copy.routingSectionTitle}
            </h2>
            <p className="max-w-[var(--sf-measure-reading)] text-sm text-[var(--sf-text-secondary)]">
              {copy.routingSectionLead}
            </p>
          </div>
          <Link
            href="/template"
            className="sf-touch-target inline-flex shrink-0 items-center justify-center gap-2 rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-4 text-sm font-semibold text-[var(--sf-text)] underline-offset-4 hover:bg-[var(--sf-surface-selected)] hover:underline"
          >
            <span>{copy.legacyTemplateLink}</span>
            <span className="sf-bidi-isolate sf-tabular text-xs text-[var(--sf-text-secondary)]">
              /template
            </span>
          </Link>
        </section>
      </main>
    </div>
  );
}
