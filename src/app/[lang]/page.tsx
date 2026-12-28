import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/data/identity/get-current-user";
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
  const userState = await getCurrentUser();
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
      isAuthenticated={userState.status === "authenticated"}
    >
      {/* HERO — Split Floodlights A composition: solid #092C29 text beside bright cropped night pitch */}
      <section className="relative overflow-hidden bg-[var(--sf-campaign-bg)] text-[var(--sf-campaign-text)]">
        <div className="mx-auto grid max-w-[var(--sf-container-public)] grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:items-stretch">
          {/* Text block: START side (right in AR, left in EN) */}
          <div className="relative z-10 flex flex-col justify-center gap-3.5 px-4 pt-4 pb-4 sm:gap-5 sm:px-6 sm:py-10 lg:px-8 lg:py-14 lg:pe-10">
            <div className="inline-flex w-fit items-center gap-2 rounded-[var(--sf-radius-xs)] bg-[var(--sf-pitch-950)] px-2.5 py-1 text-xs font-semibold text-[var(--sf-campaign-accent)]">
              <span className="h-2 w-2 rounded-full bg-[var(--sf-campaign-accent)]" aria-hidden="true" />
              <span>{copy.s01HeroEyebrow}</span>
            </div>

            <h1
              className={
                isEnglish
                  ? "font-[family-name:var(--font-barlow-condensed)] text-[2.65rem] font-bold leading-[1.02] tracking-[-0.01em] text-white sm:text-[3.75rem] lg:text-[4.25rem]"
                  : "text-[2.125rem] font-extrabold leading-[1.28] text-white sm:text-[3.125rem] lg:text-[3.5rem]"
              }
            >
              {copy.s01HeroTitle}
            </h1>

            <p className="max-w-[44ch] text-sm leading-relaxed text-[#E1F2E9] sm:text-base lg:text-lg">
              {copy.s01HeroSubtitle}
            </p>

            {/* Equal-weight audience actions: IDENTICAL lime fill, dark text, weight, width, height & states */}
            <div className="grid grid-cols-2 gap-2.5 pt-1 sm:max-w-[26rem] sm:gap-3">
              <Link
                href={exploreHref}
                className="flex min-h-[48px] w-full items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-campaign-accent)] px-3 text-center text-sm font-bold text-[var(--sf-campaign-on-accent)] transition-opacity duration-[var(--sf-duration-hover)] hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:min-h-[52px] sm:px-5 sm:text-base"
              >
                {copy.s01CtaFindPitch}
              </Link>
              <Link
                href={venuesHref}
                className="flex min-h-[48px] w-full items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-campaign-accent)] px-3 text-center text-sm font-bold text-[var(--sf-campaign-on-accent)] transition-opacity duration-[var(--sf-duration-hover)] hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:min-h-[52px] sm:px-5 sm:text-base"
              >
                {copy.s01CtaListVenue}
              </Link>
            </div>
          </div>

          {/* Bright, deliberately cropped night-pitch photography with single Floodlights curve/arc accent */}
          <div className="relative min-h-[11.5rem] overflow-hidden sm:min-h-[18rem] lg:min-h-[27rem]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/suffara/hero-floodlights.jpg"
              alt={isEnglish ? "Players walking onto a floodlit pitch at night" : "لاعبون داخل ملعب كرة قدم مضاء بالكشافات ليلاً"}
              className="h-full w-full object-cover object-center"
            />
            {/* Single graceful curved edge echo matching Floodlights A board (zero heavy overlay!) */}
            <svg
              aria-hidden="true"
              viewBox="0 0 120 480"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-y-0 hidden h-full w-20 text-[var(--sf-campaign-bg)] lg:block lg:start-0 rtl:scale-x-[-1]"
            >
              <path d="M0 0 H76 C12 140 8 340 0 480 Z" fill="currentColor" />
              <path
                d="M96 0 C32 144 26 344 16 480"
                fill="none"
                stroke="#CBFA53"
                strokeWidth="2.5"
                strokeOpacity="0.55"
              />
            </svg>
          </div>
        </div>
      </section>

      {/* Compact labelled City & Sport search strip right at the transition into the light canvas */}
      <section className="border-b border-[var(--sf-divider)] bg-[var(--sf-surface)]">
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-4 sm:px-6 lg:px-8">
          <form
            action={exploreHref}
            method="get"
            aria-label={copy.s01QuickSearchLabel}
            className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          >
            <div className="space-y-1">
              <label htmlFor="home-city" className="block text-xs font-semibold text-[var(--sf-text-secondary)]">
                {copy.s01QuickCityLabel}
              </label>
              <select
                id="home-city"
                name="city"
                defaultValue=""
                className="min-h-[44px] w-full rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-3 text-sm font-medium text-[var(--sf-text)]"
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
                className="min-h-[44px] w-full rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-3 text-sm font-medium text-[var(--sf-text)]"
              >
                <option value="">{copy.s01QuickAllSports}</option>
                <option value="football">{lang === "ar" ? "كرة قدم" : "Football"}</option>
                <option value="padel">{lang === "ar" ? "بادل" : "Padel"}</option>
              </select>
            </div>

            <button
              type="submit"
              className="min-h-[44px] rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-6 text-sm font-bold text-[var(--sf-on-action)] transition-colors hover:bg-[var(--sf-action-hover)] sm:whitespace-nowrap"
            >
              {copy.s01QuickSubmit}
            </button>
          </form>
        </div>
      </section>

      {/* Sports Discovery Section (Football & Padel with real generated sports photography) */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
        <div className="mb-6 space-y-1.5">
          <h2 className="text-2xl font-bold text-[var(--sf-text)]">
            {copy.s01SportsHeading}
          </h2>
          <p className="max-w-[60ch] text-sm text-[var(--sf-text-secondary)]">
            {copy.s01SportsSubheading}
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <Link
            href={buildExploreHref(lang, { sportType: "football" })}
            className="group overflow-hidden rounded-[var(--sf-radius-media)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] transition-colors hover:border-[var(--sf-action)]"
          >
            <div className="aspect-[16/9] w-full overflow-hidden bg-[var(--sf-surface-selected)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/suffara/sport-football.jpg"
                alt={copy.s01FootballTitle}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
            </div>
            <div className="space-y-1.5 p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-lg font-bold text-[var(--sf-text)] group-hover:text-[var(--sf-action)]">
                  {copy.s01FootballTitle}
                </h3>
                <span aria-hidden="true" className="text-lg font-bold text-[var(--sf-action)] rtl:rotate-180">
                  →
                </span>
              </div>
              <p className="text-sm text-[var(--sf-text-secondary)]">
                {copy.s01FootballDesc}
              </p>
            </div>
          </Link>

          <Link
            href={buildExploreHref(lang, { sportType: "padel" })}
            className="group overflow-hidden rounded-[var(--sf-radius-media)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] transition-colors hover:border-[var(--sf-action)]"
          >
            <div className="aspect-[16/9] w-full overflow-hidden bg-[var(--sf-surface-selected)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/suffara/sport-padel.jpg"
                alt={copy.s01PadelTitle}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
            </div>
            <div className="space-y-1.5 p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-lg font-bold text-[var(--sf-text)] group-hover:text-[var(--sf-action)]">
                  {copy.s01PadelTitle}
                </h3>
                <span aria-hidden="true" className="text-lg font-bold text-[var(--sf-action)] rtl:rotate-180">
                  →
                </span>
              </div>
              <p className="text-sm text-[var(--sf-text-secondary)]">
                {copy.s01PadelDesc}
              </p>
            </div>
          </Link>
        </div>
      </section>

      {/* Quick City Entry Points (opens Explore pre-filtered — zero fake inventory claims) */}
      <section className="border-y border-[var(--sf-divider)] bg-[var(--sf-surface)]">
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-10 sm:px-6 lg:px-8">
          <div className="mb-5 space-y-1">
            <h2 className="text-xl font-bold text-[var(--sf-text)] sm:text-2xl">
              {copy.s01CitiesHeading}
            </h2>
            <p className="text-sm text-[var(--sf-text-secondary)]">
              {copy.s01CitiesSubheading}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {cities.map((c) => (
              <Link
                key={c.key}
                href={buildExploreHref(lang, { city: c.key })}
                className="flex flex-col justify-between gap-1.5 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-4 transition-colors hover:border-[var(--sf-action)] hover:bg-[var(--sf-surface-selected)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-bold text-[var(--sf-text)]">{c.label}</span>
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

      {/* Short Phone-Confirmation Explanation + Venue Invitation */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
        <div className="mb-6 space-y-1">
          <h2 className="text-xl font-bold text-[var(--sf-text)] sm:text-2xl">
            {copy.s01HowHeading}
          </h2>
          <p className="max-w-[60ch] text-sm text-[var(--sf-text-secondary)]">
            {copy.s01HowSubheading}
          </p>
        </div>

        <ol className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            { num: "01", title: copy.s01Step1Title, body: copy.s01Step1Body },
            { num: "02", title: copy.s01Step2Title, body: copy.s01Step2Body },
            { num: "03", title: copy.s01Step3Title, body: copy.s01Step3Body },
          ].map((step) => (
            <li
              key={step.num}
              className="space-y-2 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-5"
            >
              <span className="sf-tabular inline-flex h-8 w-8 items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-surface-selected)] text-xs font-bold text-[var(--sf-action)]">
                {step.num}
              </span>
              <h3 className="text-base font-bold text-[var(--sf-text)]">{step.title}</h3>
              <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
                {step.body}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {/* Concise Venue Owner Invitation (no repeated stock image!) */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 pb-12 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-5 rounded-[var(--sf-radius-media)] bg-[var(--sf-campaign-bg)] p-6 text-[var(--sf-campaign-text)] sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="space-y-2">
            <span className="inline-flex rounded-[var(--sf-radius-xs)] bg-[var(--sf-campaign-accent)] px-2.5 py-0.5 text-xs font-bold text-[var(--sf-campaign-on-accent)]">
              {copy.s05TrialBadge}
            </span>
            <h2 className="text-xl font-bold text-white sm:text-2xl">
              {copy.s01OwnerBandTitle}
            </h2>
            <p className="max-w-[54ch] text-sm leading-relaxed text-[#E1F2E9]">
              {copy.s01OwnerBandBody}
            </p>
          </div>

          <Link
            href={venuesHref}
            className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-[var(--sf-radius-control)] bg-[var(--sf-campaign-accent)] px-6 text-sm font-bold text-[var(--sf-campaign-on-accent)] transition-opacity hover:opacity-90"
          >
            <span>{copy.s01OwnerBandCta}</span>
            <span aria-hidden="true" className="rtl:rotate-180">
              →
            </span>
          </Link>
        </div>
      </section>
    </PublicSiteShell>
  );
}
