import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InlineAlert } from "@/components/suffara";
import { getCurrentUser } from "@/data/identity/get-current-user";
import { PublicSiteShell } from "@/features/discovery/components/PublicSiteShell";
import { getDiscoveryCopy } from "@/features/discovery/copy";
import { isDiscoveryFixtureBundleEnabled } from "@/features/discovery/review/DiscoveryFixtureProvider.enabled";
import { localizePath } from "@/features/discovery/utils";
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
  if (!lang) return {};
  const copy = getDiscoveryCopy(lang);
  return {
    title: copy.s05MetaTitle,
    description: copy.s05MetaDesc,
    robots: isReviewSurfaceEnabled()
      ? { index: false, follow: false }
      : { index: true, follow: true },
  };
}

export default async function ForVenuesPage({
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
  const isEnglish = lang === "en";
  const showReviewBanner =
    isDiscoveryFixtureBundleEnabled() && isReviewSurfaceEnabled();

  return (
    <PublicSiteShell
      locale={lang}
      activeRoute="for-venues"
      switchLabel={dict.common.switchLanguageLabel}
      showReviewBanner={showReviewBanner}
      isAuthenticated={userState.status === "authenticated"}
    >
      {/* Opening Band — Same Floodlights A split treatment as Home */}
      <section className="relative overflow-hidden bg-[var(--sf-campaign-bg)] text-[var(--sf-campaign-text)]">
        <div className="mx-auto grid max-w-[var(--sf-container-public)] grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-stretch">
          <div className="relative z-10 flex flex-col justify-center gap-4 px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-14 lg:pe-10">
            <span className="inline-flex w-fit items-center gap-2 rounded-[var(--sf-radius-xs)] bg-[var(--sf-campaign-accent)] px-3 py-1 text-xs font-bold text-[var(--sf-campaign-on-accent)]">
              {copy.s05TrialBadge}
            </span>

            <h1
              className={
                isEnglish
                  ? "font-[family-name:var(--font-barlow-condensed)] text-[2.375rem] font-bold leading-[1.06] text-white sm:text-[3.5rem]"
                  : "text-[1.875rem] font-extrabold leading-[1.3] text-white sm:text-[2.75rem]"
              }
            >
              {copy.s05HeroTitle}
            </h1>

            <p className="max-w-[50ch] text-sm leading-relaxed text-[#E1F2E9] sm:text-base">
              {copy.s05HeroSubtitle}
            </p>

            {/* Connected primary owner application action (S06) */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href={localizePath(lang, "/for-venues/apply")}
                className="inline-flex min-h-[48px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-campaign-accent)] px-5 text-sm font-bold text-[var(--sf-campaign-on-accent)] transition-opacity hover:opacity-90"
              >
                {lang === "ar" ? "قدّم طلب تسجيل ملعبك" : "Apply to list your venue"}
              </Link>
              <Link
                href={localizePath(lang, "/explore")}
                className="inline-flex min-h-[48px] items-center justify-center rounded-[var(--sf-radius-control)] border border-[#25483F] bg-[var(--sf-pitch-950)] px-5 text-sm font-semibold text-white transition-colors hover:bg-white hover:text-[#092C29]"
              >
                {copy.s05HeroSecondaryCta}
              </Link>
            </div>
          </div>

          <div className="relative min-h-[12.5rem] overflow-hidden sm:min-h-[17rem] lg:min-h-[24rem]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/suffara/hero-floodlights.jpg"
              alt={copy.s05HeroTitle}
              className="h-full w-full object-cover object-center"
            />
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

      {/* Clear honest trial & review status */}
      <div className="mx-auto max-w-[var(--sf-container-public)] px-4 pt-6 sm:px-6 lg:px-8">
        <InlineAlert
          tone="info"
          title={copy.s05TrialBadge}
          description={copy.s05TrialBody}
        />
      </div>

      {/* Trial & Negotiated Terms (ZERO invented prices!) */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="space-y-2.5 rounded-[var(--sf-radius-panel)] border-2 border-[var(--sf-action)] bg-[var(--sf-surface-selected)] p-6">
            <span className="text-xs font-bold text-[var(--sf-action)]">
              {copy.s05TrialBadge}
            </span>
            <h2 className="text-xl font-bold text-[var(--sf-text)]">
              {copy.s05TrialTitle}
            </h2>
            <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
              {copy.s05TrialBody}
            </p>
          </div>

          <div className="space-y-2.5 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6">
            <span className="text-xs font-bold text-[var(--sf-text-secondary)]">
              {copy.s05HeroEyebrow}
            </span>
            <h2 className="text-xl font-bold text-[var(--sf-text)]">
              {copy.s05TermsTitle}
            </h2>
            <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
              {copy.s05TermsBody}
            </p>
          </div>
        </div>
      </section>

      {/* Operational Benefits */}
      <section className="border-y border-[var(--sf-divider)] bg-[var(--sf-surface)]">
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-10 sm:px-6 lg:px-8">
          <h2 className="mb-6 text-2xl font-bold text-[var(--sf-text)]">
            {copy.s05BenefitsHeading}
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {[
              { title: copy.s05Benefit1Title, body: copy.s05Benefit1Body },
              { title: copy.s05Benefit2Title, body: copy.s05Benefit2Body },
              { title: copy.s05Benefit3Title, body: copy.s05Benefit3Body },
              { title: copy.s05Benefit4Title, body: copy.s05Benefit4Body },
            ].map((item) => (
              <div
                key={item.title}
                className="space-y-1.5 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-5"
              >
                <h3 className="text-base font-bold text-[var(--sf-text)]">{item.title}</h3>
                <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Onboarding Steps */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 py-10 sm:px-6 lg:px-8">
        <h2 className="mb-6 text-2xl font-bold text-[var(--sf-text)]">
          {copy.s05StepsHeading}
        </h2>
        <ol className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            { num: "01", title: copy.s05Step1Title, body: copy.s05Step1Body },
            { num: "02", title: copy.s05Step2Title, body: copy.s05Step2Body },
            { num: "03", title: copy.s05Step3Title, body: copy.s05Step3Body },
          ].map((s) => (
            <li
              key={s.num}
              className="space-y-2 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-5"
            >
              <span className="sf-tabular inline-flex h-8 w-8 items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-surface-selected)] text-xs font-bold text-[var(--sf-action)]">
                {s.num}
              </span>
              <h3 className="text-base font-bold text-[var(--sf-text)]">{s.title}</h3>
              <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
                {s.body}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {/* Concise FAQ */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 pb-12 sm:px-6 lg:px-8">
        <h2 className="mb-5 text-xl font-bold text-[var(--sf-text)] sm:text-2xl">
          {copy.s05FaqHeading}
        </h2>
        <div className="divide-y divide-[var(--sf-divider)] rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)]">
          {[
            { q: copy.s05Faq1Q, a: copy.s05Faq1A },
            { q: copy.s05Faq2Q, a: copy.s05Faq2A },
            { q: copy.s05Faq3Q, a: copy.s05Faq3A },
          ].map((item) => (
            <div key={item.q} className="space-y-1.5 p-5 sm:p-6">
              <h3 className="text-base font-bold text-[var(--sf-text)]">{item.q}</h3>
              <p className="max-w-[68ch] text-sm leading-relaxed text-[var(--sf-text-secondary)]">
                {item.a}
              </p>
            </div>
          ))}
        </div>
      </section>
    </PublicSiteShell>
  );
}
