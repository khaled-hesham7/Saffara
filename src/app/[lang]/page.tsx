import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicSiteShell } from "@/features/discovery/components/PublicSiteShell";
import { getDiscoveryCopy } from "@/features/discovery/copy";
import { isDiscoveryFixtureBundleEnabled } from "@/features/discovery/review/DiscoveryFixtureProvider.enabled";
import { buildExploreHref, localizePath } from "@/features/discovery/utils";
import { normalizeLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { isReviewSurfaceEnabled } from "@/lib/review-gate";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const { lang: rawLang } = await params;
  const lang = normalizeLocale(rawLang);
  if (!lang) {
    return {};
  }
  const copy = getDiscoveryCopy(lang);
  return {
    title: copy.s01MetaTitle,
    description: copy.s01MetaDesc,
    robots: isReviewSurfaceEnabled()
      ? { index: false, follow: false }
      : { index: true, follow: true },
  };
}

export default async function HomePage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang: rawLang } = await params;
  const lang = normalizeLocale(rawLang);
  if (!lang) {
    notFound();
  }

  const dict = getDictionary(lang);
  const copy = getDiscoveryCopy(lang);
  const showReviewBanner =
    isDiscoveryFixtureBundleEnabled() && isReviewSurfaceEnabled();
  const isEnglish = lang === "en";

  const exploreHref = localizePath(lang, "/explore");
  const venuesHref = localizePath(lang, "/for-venues");

  const cities = [
    { key: "Cairo", label: lang === "ar" ? "القاهرة" : "Cairo", note: lang === "ar" ? "مدينة نصر · التجمع · المعادي" : "Nasr City · New Cairo · Maadi" },
    { key: "Giza", label: lang === "ar" ? "الجيزة" : "Giza", note: lang === "ar" ? "الشيخ زايد · أكتوبر · الدقي" : "Sheikh Zayed · October · Dokki" },
    { key: "Alexandria", label: lang === "ar" ? "الإسكندرية" : "Alexandria", note: lang === "ar" ? "سموحة · سيدي جابر · لوران" : "Smouha · Sidi Gaber · Laurent" },
  ];

  return (
    <PublicSiteShell
      locale={lang}
      activeRoute="home"
      switchLabel={dict.common.switchLanguageLabel}
      showReviewBanner={showReviewBanner}
    >
      {/* HERO — Iconic D31 Floodlights night pitch band */}
      <section className="relative overflow-hidden bg-[var(--sf-call)] text-[var(--sf-on-call)]">
        {/* Background photography with clean directional dark scrim for >=12:1 headline contrast */}
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/suffara/hero-floodlights.jpg"
            alt=""
            className="h-full w-full object-cover object-center opacity-50"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                lang === "ar"
                  ? "linear-gradient(270deg, rgba(9,44,41,0.96) 0%, rgba(9,44,41,0.84) 48%, rgba(9,44,41,0.45) 100%)"
                  : "linear-gradient(90deg, rgba(9,44,41,0.96) 0%, rgba(9,44,41,0.84) 48%, rgba(9,44,41,0.45) 100%)",
            }}
          />
        </div>

        <div className="relative mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 sm:py-16 lg:px-8 lg:py-24">
          <div className="max-w-[42rem] space-y-6">
            <div className="inline-flex items-center gap-2 rounded-[var(--sf-radius-xs)] border border-[#25483F] bg-[#062320]/80 px-3 py-1.5 text-xs font-semibold text-[var(--sf-accent)]">
              <span className="h-2 w-2 rounded-full bg-[var(--sf-accent)]" aria-hidden="true" />
              <span>{copy.s01HeroEyebrow}</span>
            </div>

            <h1
              className={
                isEnglish
                  ? "font-[family-name:var(--font-barlow-condensed)] text-[2.5rem] font-bold leading-[1.06] tracking-[-0.01em] text-white sm:text-[3.75rem]"
                  : "text-[2rem] font-extrabold leading-[1.48] text-white sm:text-[3.25rem] sm:leading-[1.32]"
              }
            >
              {copy.s01HeroTitle}
            </h1>

            <p className="max-w-[54ch] text-base leading-relaxed text-[#E1F2E9] sm:text-lg">
              {copy.s01HeroSubtitle}
            </p>

            {/* Equal-weight audience actions per D13 */}
            <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2 sm:max-w-[30rem]">
              <Link
                href={exploreHref}
                className="flex min-h-[52px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-accent)] px-6 text-base font-bold text-[var(--sf-on-accent)] transition-opacity hover:opacity-95"
              >
                {copy.s01CtaFindPitch}
              </Link>
              <Link
                href={venuesHref}
                className="flex min-h-[52px] items-center justify-center rounded-[var(--sf-radius-control)] border-2 border-white bg-[#062320]/70 px-6 text-base font-bold text-white transition-colors hover:bg-white hover:text-[#092C29]"
              >
                {copy.s01CtaListVenue}
              </Link>
            </div>
          </div>

          {/* Compact quick-search bar submitting straight to S02 Explore */}
          <form
            action={exploreHref}
            method="get"
            className="mt-10 grid grid-cols-1 gap-3 rounded-[var(--sf-radius-panel)] border border-[#25483F] bg-[var(--sf-surface)] p-4 text-[var(--sf-text)] sm:grid-cols-[1fr_1fr_auto] sm:items-end lg:mt-14 lg:max-w-[52rem]"
            style={{ boxShadow: "var(--sf-shadow-modal)" }}
          >
            <div className="space-y-1">
              <label htmlFor="home-city" className="block text-xs font-semibold text-[var(--sf-text-secondary)]">
                {copy.s01QuickCityLabel}
              </label>
              <select
                id="home-city"
                name="city"
                defaultValue=""
                className="min-h-[46px] w-full rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-3 text-sm font-medium text-[var(--sf-text)]"
              >
                <option value="">{copy.s01QuickAllCities}</option>
                <option value="Cairo">{lang === "ar" ? "القاهرة" : "Cairo"}</option>
                <option value="Giza">{lang === "ar" ? "الجيزة" : "Giza"}</option>
                <option value="Alexandria">{lang === "ar" ? "الإسكندرية" : "Alexandria"}</option>
              </select>
            </div>

            <div className="space-y-1">
              <label htmlFor="home-sport" className="block text-xs font-semibold text-[var(--sf-text-secondary)]">
                {copy.s01QuickSportLabel}
              </label>
              <select
                id="home-sport"
                name="sport_type"
                defaultValue=""
                className="min-h-[46px] w-full rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-3 text-sm font-medium text-[var(--sf-text)]"
              >
                <option value="">{copy.s01QuickAllSports}</option>
                <option value="football">{lang === "ar" ? "كرة قدم" : "Football"}</option>
                <option value="padel">{lang === "ar" ? "بادل" : "Padel"}</option>
              </select>
            </div>

            <button
              type="submit"
              className="min-h-[46px] rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-6 text-sm font-bold text-[var(--sf-on-action)] transition-colors hover:bg-[var(--sf-action-hover)] sm:whitespace-nowrap"
            >
              {copy.s01QuickSubmit}
            </button>
          </form>
        </div>
      </section>

      {/* Sports Discovery Section (Football & Padel with real generated sports photography) */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 py-14 sm:px-6 lg:px-8 lg:py-18">
        <div className="mb-8 space-y-2">
          <h2 className="text-2xl font-bold text-[var(--sf-text)] sm:text-3xl">
            {copy.s01SportsHeading}
          </h2>
          <p className="max-w-[60ch] text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-base">
            {copy.s01SportsSubheading}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <Link
            href={buildExploreHref(lang, { sportType: "football" })}
            className="group overflow-hidden rounded-[var(--sf-radius-hero)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] transition-colors hover:border-[var(--sf-action)]"
          >
            <div className="aspect-[16/10] w-full overflow-hidden bg-[var(--sf-surface-selected)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/suffara/sport-football.jpg"
                alt={copy.s01FootballTitle}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
            </div>
            <div className="space-y-2 p-6">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-xl font-bold text-[var(--sf-text)] group-hover:text-[var(--sf-action)]">
                  {copy.s01FootballTitle}
                </h3>
                <span aria-hidden="true" className="text-lg font-bold text-[var(--sf-action)] rtl:rotate-180">
                  →
                </span>
              </div>
              <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
                {copy.s01FootballDesc}
              </p>
            </div>
          </Link>

          <Link
            href={buildExploreHref(lang, { sportType: "padel" })}
            className="group overflow-hidden rounded-[var(--sf-radius-hero)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] transition-colors hover:border-[var(--sf-action)]"
          >
            <div className="aspect-[16/10] w-full overflow-hidden bg-[var(--sf-surface-selected)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/suffara/sport-padel.jpg"
                alt={copy.s01PadelTitle}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
            </div>
            <div className="space-y-2 p-6">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-xl font-bold text-[var(--sf-text)] group-hover:text-[var(--sf-action)]">
                  {copy.s01PadelTitle}
                </h3>
                <span aria-hidden="true" className="text-lg font-bold text-[var(--sf-action)] rtl:rotate-180">
                  →
                </span>
              </div>
              <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
                {copy.s01PadelDesc}
              </p>
            </div>
          </Link>
        </div>
      </section>

      {/* Quick City Entry Points (opens Explore pre-filtered — zero fake S03 pages!) */}
      <section className="border-y border-[var(--sf-divider)] bg-[var(--sf-surface)]">
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <div className="mb-6 space-y-1.5">
            <h2 className="text-2xl font-bold text-[var(--sf-text)]">
              {copy.s01CitiesHeading}
            </h2>
            <p className="text-sm text-[var(--sf-text-secondary)]">
              {copy.s01CitiesSubheading}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {cities.map((c) => (
              <Link
                key={c.key}
                href={buildExploreHref(lang, { city: c.key })}
                className="flex flex-col justify-between gap-2 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-5 transition-colors hover:border-[var(--sf-action)] hover:bg-[var(--sf-surface-selected)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-lg font-bold text-[var(--sf-text)]">{c.label}</span>
                  <span aria-hidden="true" className="font-bold text-[var(--sf-action)] rtl:rotate-180">
                    →
                  </span>
                </div>
                <span className="text-xs text-[var(--sf-text-secondary)]">{c.note}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works (Direct 3-step editorial layout — no decorative clutter) */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 py-14 sm:px-6 lg:px-8 lg:py-18">
        <div className="mb-8 space-y-2">
          <h2 className="text-2xl font-bold text-[var(--sf-text)] sm:text-3xl">
            {copy.s01HowHeading}
          </h2>
          <p className="max-w-[60ch] text-sm text-[var(--sf-text-secondary)] sm:text-base">
            {copy.s01HowSubheading}
          </p>
        </div>

        <ol className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {[
            { num: "01", title: copy.s01Step1Title, body: copy.s01Step1Body },
            { num: "02", title: copy.s01Step2Title, body: copy.s01Step2Body },
            { num: "03", title: copy.s01Step3Title, body: copy.s01Step3Body },
          ].map((step) => (
            <li
              key={step.num}
              className="space-y-3 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6"
            >
              <span className="sf-tabular inline-flex h-10 w-10 items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-surface-selected)] text-sm font-bold text-[var(--sf-action)]">
                {step.num}
              </span>
              <h3 className="text-lg font-bold text-[var(--sf-text)]">{step.title}</h3>
              <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
                {step.body}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {/* Equal-priority Owner Acquisition Band */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 pb-16 sm:px-6 lg:px-8 lg:pb-20">
        <div className="grid grid-cols-1 gap-6 overflow-hidden rounded-[var(--sf-radius-hero)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <div className="space-y-4 p-6 sm:p-10">
            <span className="inline-flex rounded-[var(--sf-radius-xs)] border border-[var(--sf-action)] bg-[var(--sf-surface-selected)] px-2.5 py-1 text-xs font-bold text-[var(--sf-action)]">
              {copy.s01OwnerBandEyebrow}
            </span>
            <h2 className="text-2xl font-bold text-[var(--sf-text)] sm:text-3xl">
              {copy.s01OwnerBandTitle}
            </h2>
            <p className="max-w-[54ch] text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-base">
              {copy.s01OwnerBandBody}
            </p>
            <div className="pt-2">
              <Link
                href={venuesHref}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[var(--sf-radius-control)] bg-[var(--sf-call)] px-6 text-sm font-bold text-[var(--sf-on-call)] transition-opacity hover:opacity-95"
              >
                <span>{copy.s01OwnerBandCta}</span>
                <span aria-hidden="true" className="text-[var(--sf-accent)] rtl:rotate-180">
                  →
                </span>
              </Link>
            </div>
          </div>

          <div className="aspect-[16/10] w-full bg-[var(--sf-surface-selected)] lg:aspect-auto lg:h-full">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/suffara/sport-padel.jpg"
              alt={copy.s01OwnerBandTitle}
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>
    </PublicSiteShell>
  );
}
