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
    { key: "Cairo", label: lang === "ar" ? "القاهرة" : "Cairo" },
    { key: "Giza", label: lang === "ar" ? "الجيزة" : "Giza" },
    { key: "Alexandria", label: lang === "ar" ? "الإسكندرية" : "Alexandria" },
  ];

  const headlineLines = copy.s01HeroTitle.split("\n");

  return (
    <PublicSiteShell
      locale={lang}
      activeRoute="home"
      switchLabel={dict.common.switchLanguageLabel}
      showReviewBanner={showReviewBanner}
      isAuthenticated={userState.status === "authenticated"}
    >
      {/* S01 HERO — Desktop: full-bleed Cairo dusk photo with open shadow behind type.
          Phone (< lg): unblocked upper photo framing players + ball, fading cleanly into solid #062320
          behind the headline, subtitle, and compact search card (zero text over faces, ball never cut!). */}
      <section className="sf-on-dark-band relative flex w-full flex-col justify-end overflow-hidden bg-[#062320] text-white lg:min-h-[38rem]">
        {/* Mobile upper photographic frame — clear light separation on players, ball fully visible */}
        <div className="pointer-events-none relative h-[16.5rem] w-full overflow-hidden sm:h-[20rem] lg:hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/suffara/hero-floodlights.jpg"
            alt={
              isEnglish
                ? "Players walking onto a floodlit football pitch in Cairo at dusk"
                : "لاعبون يدخلون ملعب كرة قدم مضاء بالكشافات في القاهرة عند الغروب"
            }
            className={
              isEnglish
                ? "h-full w-full scale-x-[-1] object-cover object-[66%_56%]"
                : "h-full w-full object-cover object-[34%_56%]"
            }
          />
          {/* Subtle top scrim for transparent header legibility */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#062320]/80 to-transparent"
          />
          {/* Clean bottom fade into solid emerald text zone */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[#062320] via-[#062320]/45 to-transparent"
          />
        </div>

        {/* Desktop full-bleed edge-to-edge photograph even at 1920px */}
        <div className="pointer-events-none absolute inset-0 hidden overflow-hidden lg:block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/suffara/hero-floodlights.jpg"
            alt={
              isEnglish
                ? "Players walking onto a floodlit football pitch in Cairo at dusk"
                : "لاعبون يدخلون ملعب كرة قدم مضاء بالكشافات في القاهرة عند الغروب"
            }
            className={
              isEnglish
                ? "h-full w-full scale-x-[-1] object-cover object-[25%_48%]"
                : "h-full w-full object-cover object-[24%_48%]"
            }
          />
          <div
            aria-hidden="true"
            className={
              isEnglish
                ? "absolute inset-0 bg-gradient-to-r from-[#062320]/96 via-[#062320]/72 via-48% to-[#062320]/15"
                : "absolute inset-0 bg-gradient-to-l from-[#062320]/96 via-[#062320]/72 via-48% to-[#062320]/15"
            }
          />
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#062320]/80 to-transparent"
          />
        </div>

        {/* Hero foreground content inside compact 1280px grid */}
        <div className="relative z-10 mx-auto -mt-4 flex w-full max-w-[var(--sf-container-public)] flex-col gap-5 px-4 pb-8 sm:gap-6 sm:px-6 sm:pb-12 lg:mt-0 lg:gap-7 lg:px-8 lg:pt-32 lg:pb-14">
          <div className="max-w-[38rem] space-y-4 sm:space-y-5">
            {/* Restrained single pitch-line signature */}
            <div className="flex items-center gap-2.5 text-xs font-semibold text-[#CBE2D8] sm:text-sm">
              <span
                aria-hidden="true"
                className="inline-block h-[2px] w-7 bg-[var(--sf-campaign-accent)]"
              />
              <span>{copy.s01HeroEyebrow}</span>
            </div>

            <h1
              className={
                isEnglish
                  ? "font-[family-name:var(--font-barlow-condensed)] text-[3rem] font-bold leading-[0.98] tracking-[-0.01em] text-white sm:text-[4rem] lg:text-[4.5rem]"
                  : "text-[2.375rem] font-extrabold leading-[1.28] text-white sm:text-[3.5rem] lg:text-[4rem]"
              }
            >
              {headlineLines.map((line, i) => (
                <span key={i} className="block">
                  {line}
                </span>
              ))}
            </h1>

            <p className="max-w-[40ch] text-base leading-relaxed text-[#E3EFE9] sm:text-lg">
              {copy.s01HeroSubtitle}
            </p>
          </div>

          {/* Single flat elevated search surface — City + Sport (optional) + ONE lime action! */}
          <form
            action={exploreHref}
            method="get"
            aria-label={copy.s01QuickSearchLabel}
            className="grid w-full max-w-[46rem] grid-cols-1 gap-3 rounded-[var(--sf-radius-panel)] bg-white p-3 text-[var(--sf-text)] sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end sm:p-3.5"
            style={{ boxShadow: "var(--sf-shadow-menu)" }}
          >
            <div className="space-y-1">
              <label
                htmlFor="home-city"
                className="block px-1 text-[11px] font-bold text-[var(--sf-text-secondary)]"
              >
                {copy.s01QuickCityLabel}
              </label>
              <select
                id="home-city"
                name="city"
                defaultValue=""
                className="min-h-[44px] w-full rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-3 text-sm font-semibold text-[var(--sf-text)] hover:border-[var(--sf-action)] ltr:pe-9 rtl:bg-[position:left_0.65rem_center] rtl:pe-3 rtl:ps-9"
              >
                <option value="">{copy.s01QuickAllCities}</option>
                <option value="Cairo">{lang === "ar" ? "القاهرة" : "Cairo"}</option>
                <option value="Giza">{lang === "ar" ? "الجيزة" : "Giza"}</option>
                <option value="Alexandria">{lang === "ar" ? "الإسكندرية" : "Alexandria"}</option>
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="home-sport"
                className="block px-1 text-[11px] font-bold text-[var(--sf-text-secondary)]"
              >
                {copy.s01QuickSportLabel}
              </label>
              <select
                id="home-sport"
                name="sport_type"
                defaultValue=""
                className="min-h-[44px] w-full rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-3 text-sm font-semibold text-[var(--sf-text)] hover:border-[var(--sf-action)] ltr:pe-9 rtl:bg-[position:left_0.65rem_center] rtl:pe-3 rtl:ps-9"
              >
                <option value="">{copy.s01QuickAllSports}</option>
                <option value="football">{lang === "ar" ? "كرة قدم" : "Football"}</option>
                <option value="padel">{lang === "ar" ? "بادل" : "Padel"}</option>
              </select>
            </div>

            <button
              type="submit"
              className="min-h-[48px] rounded-[var(--sf-radius-control)] bg-[var(--sf-campaign-accent)] px-7 text-sm font-extrabold text-[var(--sf-campaign-on-accent)] transition-opacity hover:opacity-90 sm:whitespace-nowrap sm:text-[15px]"
            >
              {copy.s01QuickSubmit}
            </button>
          </form>
        </div>
      </section>

      {/* ONE quiet discovery section: Football & Padel + simple city links (NO second wall of photos!) */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <h2 className="text-2xl font-bold text-[var(--sf-text)] sm:text-[1.75rem]">
              {copy.s01SportsHeading}
            </h2>
            <p className="max-w-[56ch] text-sm text-[var(--sf-text-secondary)] sm:text-base">
              {copy.s01SportsSubheading}
            </p>
          </div>

          <Link
            href={exploreHref}
            className="inline-flex min-h-[44px] w-fit items-center gap-1.5 text-sm font-bold text-[var(--sf-action)] underline-offset-4 hover:underline"
          >
            <span>{isEnglish ? "Browse all pitches" : "تصفّح كل الملاعب"}</span>
            <span aria-hidden="true" className="rtl:rotate-180">
              →
            </span>
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <Link
            href={buildExploreHref(lang, { sportType: "football" })}
            className="group block space-y-3"
          >
            <div className="aspect-[16/9] w-full overflow-hidden rounded-[var(--sf-radius-media)] bg-[var(--sf-surface-selected)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/suffara/sport-football.jpg"
                alt={copy.s01FootballTitle}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
            </div>
            <div className="flex items-baseline justify-between gap-4 px-0.5">
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-[var(--sf-text)] group-hover:text-[var(--sf-action)]">
                  {copy.s01FootballTitle}
                </h3>
                <p className="text-sm text-[var(--sf-text-secondary)]">
                  {copy.s01FootballDesc}
                </p>
              </div>
              <span aria-hidden="true" className="text-lg font-bold text-[var(--sf-action)] rtl:rotate-180">
                →
              </span>
            </div>
          </Link>

          <Link
            href={buildExploreHref(lang, { sportType: "padel" })}
            className="group block space-y-3"
          >
            <div className="aspect-[16/9] w-full overflow-hidden rounded-[var(--sf-radius-media)] bg-[var(--sf-surface-selected)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/suffara/sport-padel.jpg"
                alt={copy.s01PadelTitle}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
            </div>
            <div className="flex items-baseline justify-between gap-4 px-0.5">
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-[var(--sf-text)] group-hover:text-[var(--sf-action)]">
                  {copy.s01PadelTitle}
                </h3>
                <p className="text-sm text-[var(--sf-text-secondary)]">
                  {copy.s01PadelDesc}
                </p>
              </div>
              <span aria-hidden="true" className="text-lg font-bold text-[var(--sf-action)] rtl:rotate-180">
                →
              </span>
            </div>
          </Link>
        </div>

        {/* Simple, restrained city links below sports (NO bulky photo wall!) */}
        <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-[var(--sf-divider)] pt-6">
          <span className="text-sm font-bold text-[var(--sf-text-secondary)]">
            {copy.s01CitiesHeading}:
          </span>
          {cities.map((c) => (
            <Link
              key={c.key}
              href={buildExploreHref(lang, { city: c.key })}
              className="inline-flex min-h-[44px] items-center gap-1.5 text-base font-bold text-[var(--sf-text)] underline-offset-4 hover:text-[var(--sf-action)] hover:underline"
            >
              <span>{c.label}</span>
              <span aria-hidden="true" className="text-sm text-[var(--sf-action)] rtl:rotate-180">
                →
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Hairline-divided 3-step explanation (editorial typography, zero boxy card clutter) */}
      <section className="border-t border-[var(--sf-divider)] bg-[var(--sf-surface)]">
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <div className="mb-8 space-y-1">
            <h2 className="text-2xl font-bold text-[var(--sf-text)]">
              {copy.s01HowHeading}
            </h2>
            <p className="max-w-[58ch] text-sm text-[var(--sf-text-secondary)]">
              {copy.s01HowSubheading}
            </p>
          </div>

          <ol className="grid grid-cols-1 gap-8 md:grid-cols-3 md:gap-10">
            {[
              { num: "01", title: copy.s01Step1Title, body: copy.s01Step1Body },
              { num: "02", title: copy.s01Step2Title, body: copy.s01Step2Body },
              { num: "03", title: copy.s01Step3Title, body: copy.s01Step3Body },
            ].map((step) => (
              <li
                key={step.num}
                className="space-y-2 border-t-2 border-[var(--sf-action)]/25 pt-4"
              >
                <span className="sf-tabular text-xs font-bold text-[var(--sf-action)]">
                  {step.num}
                </span>
                <h3 className="text-base font-bold text-[var(--sf-text)]">{step.title}</h3>
                <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
                  {step.body}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Calm owner invitation band (quiet typographic row, no second lime slab!) */}
      <section className="border-t border-[var(--sf-divider)] bg-[var(--sf-canvas)]">
        <div className="mx-auto flex max-w-[var(--sf-container-public)] flex-col gap-5 px-4 py-12 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-14 lg:px-8">
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-[var(--sf-action)]">
              {copy.s05TrialBadge}
            </p>
            <h2 className="text-xl font-bold text-[var(--sf-text)] sm:text-2xl">
              {copy.s01OwnerBandTitle}
            </h2>
            <p className="max-w-[54ch] text-sm leading-relaxed text-[var(--sf-text-secondary)]">
              {copy.s01OwnerBandBody}
            </p>
          </div>

          <Link
            href={venuesHref}
            className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-6 text-sm font-bold text-[var(--sf-on-action)] transition-colors hover:bg-[var(--sf-action-hover)]"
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