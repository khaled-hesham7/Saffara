import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronDownIcon, WhistleMark } from "@/components/suffara";
import { getCurrentUser } from "@/data/identity/get-current-user";
import { HeroSearchBar } from "@/features/discovery/components/HeroSearchBar";
import { PublicSiteShell } from "@/features/discovery/components/PublicSiteShell";
import { getDiscoveryCopy } from "@/features/discovery/copy";
import { isDiscoveryFixtureBundleEnabled } from "@/features/discovery/review/DiscoveryFixtureProvider.enabled";
import { buildExploreHref, localizePath } from "@/features/discovery/utils";
import { normalizeLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { getApprovedPublicChannels } from "@/lib/public-support";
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
  const registerHref = localizePath(lang, "/register");
  const loginHref = localizePath(lang, "/login");
  const isAuthenticated = userState.status === "authenticated";

  const cities = [
    { key: "Cairo", label: lang === "ar" ? "القاهرة" : "Cairo" },
    { key: "Giza", label: lang === "ar" ? "الجيزة" : "Giza" },
    { key: "Alexandria", label: lang === "ar" ? "الإسكندرية" : "Alexandria" },
  ];

  const cityOptions = [
    { value: "", label: copy.s01QuickAllCities },
    ...cities.map((c) => ({ value: c.key, label: c.label })),
  ];

  const sportOptions = [
    { value: "", label: copy.s01QuickAllSports },
    { value: "football", label: lang === "ar" ? "كرة قدم" : "Football" },
    { value: "padel", label: lang === "ar" ? "بادل" : "Padel" },
  ];

  const headlineLines = copy.s01HeroTitle.split("\n");

  return (
    <PublicSiteShell
      locale={lang}
      activeRoute="home"
      switchLabel={dict.common.switchLanguageLabel}
      showReviewBanner={showReviewBanner}
      isAuthenticated={userState.status === "authenticated"}
      isActivePlayer={
        userState.status === "authenticated" &&
        userState.identity.role === "player" &&
        userState.identity.status === "active"
      }
      userName={userState.status === "authenticated" ? userState.identity.name : null}
      {...getApprovedPublicChannels()}
    >
      {/* S01 HERO — Desktop fills the entire first screen (100svh) with full-bleed Cairo dusk photo,
          calm emerald scrim behind the start-aligned display headline, and wide bottom-anchored
          white search pill with custom accessible dropdowns opening upward.
          Phone (< lg): unblocked upper photo framing players + ball fading cleanly into #062320. */}
      <section
        className={
          showReviewBanner
            ? "sf-on-dark-band relative flex w-full flex-col justify-between overflow-hidden bg-[#062320] text-white lg:min-h-[calc(100svh-2.125rem)]"
            : "sf-on-dark-band relative flex w-full flex-col justify-between overflow-hidden bg-[#062320] text-white lg:min-h-[100svh]"
        }
      >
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
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#062320]/80 to-transparent"
          />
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
                ? "h-full w-full scale-x-[-1] object-cover object-[42%_42%]"
                : "h-full w-full object-cover object-[42%_42%]"
            }
          />
          <div
            aria-hidden="true"
            className={
              isEnglish
                ? "absolute inset-0 bg-gradient-to-r from-[#062320]/92 via-[#062320]/58 via-52% to-[#062320]/22"
                : "absolute inset-0 bg-gradient-to-l from-[#062320]/92 via-[#062320]/58 via-52% to-[#062320]/22"
            }
          />
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#062320]/80 via-[#062320]/30 to-transparent"
          />
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-[#062320]/75 via-[#062320]/25 to-transparent"
          />
        </div>

        {/* Hero foreground content — headline vertically centered, wide search bar anchored bottom */}
        <div className="relative z-10 mx-auto -mt-4 flex w-full flex-1 max-w-[var(--sf-container-public)] flex-col justify-between gap-7 px-4 pb-8 sm:gap-8 sm:px-6 sm:pb-12 lg:mt-0 lg:px-8 lg:pt-28 lg:pb-12">
          <div className="flex flex-1 flex-col justify-center">
            <div className="max-w-[36rem] space-y-4 sm:space-y-5">
              <h1
                className={
                  isEnglish
                    ? "font-[family-name:var(--font-barlow-condensed)] text-[3.25rem] font-bold leading-[0.96] tracking-[-0.01em] text-white sm:text-[4.5rem] lg:text-[5.25rem]"
                    : "text-[2.5rem] font-extrabold leading-[1.22] text-white sm:text-[3.75rem] lg:text-[4.5rem]"
                }
              >
                {headlineLines.map((line, i) => (
                  <span key={i} className="block">
                    {line}
                  </span>
                ))}
              </h1>

              <p className="max-w-[44ch] text-[15px] leading-relaxed text-[#E3EFE9] sm:text-lg">
                {copy.s01HeroSubtitle}
              </p>
            </div>
          </div>

          <HeroSearchBar
            action={exploreHref}
            ariaLabel={copy.s01QuickSearchLabel}
            cityLabel={copy.s01QuickCityLabel}
            sportLabel={copy.s01QuickSportLabel}
            submitLabel={copy.s01QuickSubmit}
            cityOptions={cityOptions}
            sportOptions={sportOptions}
          />
        </div>
      </section>

      {/* Sports discovery section — editorial framed cards with balanced whitespace */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
        <div className="mb-10 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--sf-action)]">
              <span
                aria-hidden="true"
                className="inline-block h-[2px] w-6 bg-[var(--sf-campaign-accent)]"
              />
              <span>{copy.s01HeroEyebrow}</span>
            </div>
            <h2 className="text-2xl font-extrabold tracking-tight text-[var(--sf-text)] sm:text-[2rem]">
              {copy.s01SportsHeading}
            </h2>
            <p className="max-w-[56ch] text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-base">
              {copy.s01SportsSubheading}
            </p>
          </div>

          <Link
            href={exploreHref}
            className="inline-flex min-h-[44px] w-fit items-center gap-2 rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] px-4 text-sm font-bold text-[var(--sf-text)] transition-colors hover:border-[var(--sf-action)] hover:text-[var(--sf-action)]"
          >
            <span>{isEnglish ? "Browse all pitches" : "تصفّح كل الملاعب"}</span>
            <span aria-hidden="true" className="rtl:rotate-180">
              →
            </span>
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:gap-8">
          <Link
            href={buildExploreHref(lang, { sportType: "football" })}
            className="group overflow-hidden rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] transition-all duration-200 hover:border-[var(--sf-action)]/40 hover:shadow-[var(--sf-shadow-menu)]"
          >
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--sf-surface-selected)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/suffara/sport-football.jpg"
                alt={copy.s01FootballTitle}
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
              <span className="absolute start-4 top-4 rounded-full bg-[#062320]/85 px-3 py-1 text-xs font-bold text-[var(--sf-campaign-accent)] backdrop-blur-sm">
                {isEnglish ? "5v5 · 7v7" : "خماسي · سباعي"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4 p-5 sm:p-6">
              <div className="space-y-1">
                <h3 className="text-xl font-extrabold text-[var(--sf-text)] transition-colors group-hover:text-[var(--sf-action)]">
                  {copy.s01FootballTitle}
                </h3>
                <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
                  {copy.s01FootballDesc}
                </p>
              </div>
              <span
                aria-hidden="true"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--sf-surface-selected)] text-base font-bold text-[var(--sf-action)] transition-colors group-hover:bg-[var(--sf-action)] group-hover:text-white rtl:rotate-180"
              >
                →
              </span>
            </div>
          </Link>

          <Link
            href={buildExploreHref(lang, { sportType: "padel" })}
            className="group overflow-hidden rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] transition-all duration-200 hover:border-[var(--sf-action)]/40 hover:shadow-[var(--sf-shadow-menu)]"
          >
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--sf-surface-selected)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/suffara/sport-padel.jpg"
                alt={copy.s01PadelTitle}
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
              <span className="absolute start-4 top-4 rounded-full bg-[#062320]/85 px-3 py-1 text-xs font-bold text-[var(--sf-campaign-accent)] backdrop-blur-sm">
                {isEnglish ? "Indoor · Outdoor" : "مغطى · مكشوف"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4 p-5 sm:p-6">
              <div className="space-y-1">
                <h3 className="text-xl font-extrabold text-[var(--sf-text)] transition-colors group-hover:text-[var(--sf-action)]">
                  {copy.s01PadelTitle}
                </h3>
                <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
                  {copy.s01PadelDesc}
                </p>
              </div>
              <span
                aria-hidden="true"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--sf-surface-selected)] text-base font-bold text-[var(--sf-action)] transition-colors group-hover:bg-[var(--sf-action)] group-hover:text-white rtl:rotate-180"
              >
                →
              </span>
            </div>
          </Link>
        </div>

        {/* Sleek city discovery pill links */}
        <div className="mt-10 flex flex-wrap items-center gap-3 border-t border-[var(--sf-divider)] pt-7">
          <span className="me-2 text-sm font-bold text-[var(--sf-text-secondary)]">
            {copy.s01CitiesHeading}
          </span>
          {cities.map((c) => (
            <Link
              key={c.key}
              href={buildExploreHref(lang, { city: c.key })}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--sf-divider)] bg-[var(--sf-surface)] px-5 text-sm font-bold text-[var(--sf-text)] transition-colors hover:border-[var(--sf-action)] hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-action)]"
            >
              <span>{c.label}</span>
              <span aria-hidden="true" className="text-xs text-[var(--sf-action)] rtl:rotate-180">
                →
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Clean 3-step editorial band */}
      <section
        id="how-it-works"
        className="scroll-mt-20 border-t border-[var(--sf-divider)] bg-[var(--sf-surface)]"
      >
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <div className="mb-10 space-y-2">
            <h2 className="text-2xl font-extrabold tracking-tight text-[var(--sf-text)] sm:text-[2rem]">
              {copy.s01HowHeading}
            </h2>
            <p className="max-w-[58ch] text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-base">
              {copy.s01HowSubheading}
            </p>
          </div>

          <ol className="grid grid-cols-1 gap-6 md:grid-cols-3 lg:gap-8">
            {[
              { num: "01", title: copy.s01Step1Title, body: copy.s01Step1Body },
              { num: "02", title: copy.s01Step2Title, body: copy.s01Step2Body },
              { num: "03", title: copy.s01Step3Title, body: copy.s01Step3Body },
            ].map((step) => (
              <li
                key={step.num}
                className="flex flex-col gap-3 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-6"
              >
                <span className="sf-tabular inline-flex h-9 w-9 items-center justify-center rounded-[var(--sf-radius-control)] bg-[#062320] text-xs font-extrabold text-[var(--sf-campaign-accent)]">
                  {step.num}
                </span>
                <h3 className="text-lg font-extrabold text-[var(--sf-text)]">
                  {step.title}
                </h3>
                <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
                  {step.body}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Brief introduction to Suffara linking to /about */}
      <section className="border-t border-[var(--sf-divider)] bg-[var(--sf-canvas)]">
        <div className="mx-auto flex max-w-[var(--sf-container-public)] flex-col gap-3 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:px-6 sm:py-12 lg:px-8">
          <div className="max-w-[60ch] space-y-1.5">
            <h2 className="text-lg font-extrabold text-[var(--sf-text)] sm:text-xl">
              {dict.publicHelp.introHeading}
            </h2>
            <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-[15px]">
              {dict.publicHelp.introBody}
            </p>
          </div>
          <Link
            href={localizePath(lang, "/about")}
            className="inline-flex min-h-[44px] w-fit shrink-0 items-center gap-1.5 rounded-[var(--sf-radius-control)] px-2 text-sm font-bold text-[var(--sf-action)] underline-offset-4 transition-colors hover:text-[var(--sf-action-hover)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sf-action)]"
          >
            <span>{dict.publicHelp.introAboutLink}</span>
            <span aria-hidden="true" className="rtl:rotate-180">
              →
            </span>
          </Link>
        </div>
      </section>

      {/* Compact player FAQ (#faq) — answers rendered in SSR HTML */}
      <section
        id="faq"
        className="scroll-mt-24 border-t border-[var(--sf-divider)] bg-[var(--sf-surface)]"
      >
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,0.38fr)_minmax(0,0.62fr)] lg:gap-12">
            <div className="space-y-2">
              <h2 className="text-2xl font-extrabold tracking-tight text-[var(--sf-text)] sm:text-[1.875rem]">
                {dict.publicHelp.faqHeading}
              </h2>
              <p className="max-w-[38ch] text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-[15px]">
                {dict.publicHelp.faqSubtitle}
              </p>
              <Link
                href={localizePath(lang, "/contact")}
                className="inline-flex min-h-[40px] items-center gap-1.5 pt-1 text-sm font-bold text-[var(--sf-action)] underline-offset-4 hover:text-[var(--sf-action-hover)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sf-action)]"
              >
                <span>{dict.publicHelp.faqContactLink}</span>
                <span aria-hidden="true" className="rtl:rotate-180">
                  →
                </span>
              </Link>
            </div>

            <div className="space-y-3">
              {[
                { q: dict.publicHelp.faq1Q, a: dict.publicHelp.faq1A },
                { q: dict.publicHelp.faq2Q, a: dict.publicHelp.faq2A },
                { q: dict.publicHelp.faq3Q, a: dict.publicHelp.faq3A },
                { q: dict.publicHelp.faq4Q, a: dict.publicHelp.faq4A },
              ].map((item, idx) => (
                <details
                  key={item.q}
                  open={idx === 0}
                  className="group rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] transition-colors open:border-[var(--sf-action)]/30 open:bg-[var(--sf-surface)]"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-[var(--sf-radius-panel)] px-5 py-4 text-start text-[15px] font-bold text-[var(--sf-text)] marker:hidden focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--sf-action)] [&::-webkit-details-marker]:hidden sm:px-6 sm:text-base">
                    <span>{item.q}</span>
                    <ChevronDownIcon className="h-4 w-4 shrink-0 text-[var(--sf-text-secondary)] transition-transform duration-200 group-open:rotate-180 group-open:text-[var(--sf-action)]" />
                  </summary>
                  <div className="border-t border-[var(--sf-divider)]/70 px-5 pt-3 pb-4 text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:px-6">
                    <p>{item.a}</p>
                  </div>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Dark emerald player-focused closing CTA band */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
        <div className="relative overflow-hidden rounded-[1.5rem] bg-[#062320] px-6 py-10 text-white sm:px-10 sm:py-12 lg:px-14 lg:py-14">
          <div className="relative z-10 flex flex-col gap-7 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-5">
              <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-[28%] bg-[var(--sf-campaign-accent)] text-[#062320]">
                <WhistleMark className="h-7 w-7" />
              </span>
              <div className="space-y-2">
                <p className="text-xs font-bold text-[var(--sf-campaign-accent)]">
                  {isEnglish ? "Free player account" : "حساب لاعب مجاني"}
                </p>
                <h2 className="text-2xl font-extrabold tracking-tight text-white sm:text-[1.75rem]">
                  {isEnglish
                    ? "Ready to gather the team and play?"
                    : "جاهز تلمّ الشلة وتلعب؟"}
                </h2>
                <p className="max-w-[54ch] text-sm leading-relaxed text-[#CBE2D8] sm:text-base">
                  {isEnglish
                    ? "Create your account in seconds or sign in to pick your pitch, check tonight's open times, and call the venue directly."
                    : "أنشئ حسابك في ثواني أو سجّل دخولك عشان تختار ملعبك وتشوف المواعيد المتاحة وتتصل بالملعب مباشرة."}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              {isAuthenticated ? (
                <>
                  <Link
                    href={exploreHref}
                    className="inline-flex min-h-[52px] shrink-0 items-center justify-center gap-2 rounded-[var(--sf-radius-control)] bg-[var(--sf-campaign-accent)] px-7 text-[15px] font-extrabold text-[#062320] transition-all hover:brightness-95"
                  >
                    <span>{isEnglish ? "Browse pitches" : "تصفّح الملاعب"}</span>
                    <span aria-hidden="true" className="rtl:rotate-180">
                      →
                    </span>
                  </Link>
                  <Link
                    href={loginHref}
                    className="inline-flex min-h-[52px] shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] border border-white/25 bg-white/[0.06] px-6 text-sm font-bold text-white transition-colors hover:bg-white/[0.14]"
                  >
                    {isEnglish ? "Account" : "الحساب"}
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    href={registerHref}
                    className="inline-flex min-h-[52px] shrink-0 items-center justify-center gap-2 rounded-[var(--sf-radius-control)] bg-[var(--sf-campaign-accent)] px-7 text-[15px] font-extrabold text-[#062320] transition-all hover:brightness-95"
                  >
                    <span>{isEnglish ? "Create account" : "إنشاء حساب"}</span>
                    <span aria-hidden="true" className="rtl:rotate-180">
                      →
                    </span>
                  </Link>
                  <Link
                    href={loginHref}
                    className="inline-flex min-h-[52px] shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] border border-white/25 bg-white/[0.06] px-6 text-sm font-bold text-white transition-colors hover:bg-white/[0.14]"
                  >
                    {isEnglish ? "Sign in" : "دخول"}
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </section>
    </PublicSiteShell>
  );
}