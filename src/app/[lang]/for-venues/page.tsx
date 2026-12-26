import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InlineAlert } from "@/components/suffara";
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
  const isEnglish = lang === "en";
  const showReviewBanner =
    isDiscoveryFixtureBundleEnabled() && isReviewSurfaceEnabled();

  return (
    <PublicSiteShell
      locale={lang}
      activeRoute="for-venues"
      switchLabel={dict.common.switchLanguageLabel}
      showReviewBanner={showReviewBanner}
    >
      {/* Opening Band */}
      <section className="border-b border-[var(--sf-divider)] bg-[var(--sf-call)] text-[var(--sf-on-call)]">
        <div className="mx-auto grid max-w-[var(--sf-container-public)] grid-cols-1 gap-8 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1.15fr_1fr] lg:items-center lg:px-8 lg:py-20">
          <div className="space-y-5">
            <span className="inline-flex items-center gap-2 rounded-[var(--sf-radius-xs)] bg-[var(--sf-accent)] px-3 py-1 text-xs font-bold text-[var(--sf-on-accent)]">
              {copy.s05TrialBadge}
            </span>

            <h1
              className={
                isEnglish
                  ? "font-[family-name:var(--font-barlow-condensed)] text-[2.375rem] font-bold leading-[1.08] text-white sm:text-[3.5rem]"
                  : "text-[2rem] font-extrabold leading-[1.34] text-white sm:text-[2.75rem]"
              }
            >
              {copy.s05HeroTitle}
            </h1>

            <p className="max-w-[56ch] text-base leading-relaxed text-[#E1F2E9]">
              {copy.s05HeroSubtitle}
            </p>

            {/* Clear honest status without linking to unfinished M07 application route */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href={localizePath(lang, "/explore")}
                className="inline-flex min-h-[48px] items-center justify-center rounded-[var(--sf-radius-control)] border-2 border-white px-5 text-sm font-bold text-white transition-colors hover:bg-white hover:text-[#092C29]"
              >
                {copy.s05HeroSecondaryCta}
              </Link>
              <span className="text-xs font-medium text-[#BED2C9]">
                {copy.s05HeroPrimaryNote}
              </span>
            </div>
          </div>

          <div className="overflow-hidden rounded-[var(--sf-radius-hero)] border border-[#25483F] bg-[#062320]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/suffara/hero-floodlights.jpg"
              alt={copy.s05HeroTitle}
              className="aspect-[16/10] w-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Honest Application Status Notice (no unfinished /for-venues/apply link) */}
      <div className="mx-auto max-w-[var(--sf-container-public)] px-4 pt-8 sm:px-6 lg:px-8">
        <InlineAlert
          tone="info"
          title={copy.s05AvailabilityNoticeTitle}
          description={copy.s05AvailabilityNoticeBody}
        />
      </div>

      {/* Trial & Negotiated Terms (D18–D21, ZERO invented prices!) */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="space-y-3 rounded-[var(--sf-radius-panel)] border-2 border-[var(--sf-action)] bg-[var(--sf-surface-selected)] p-6 sm:p-8">
            <span className="text-xs font-bold text-[var(--sf-action)]">
              {copy.s05TrialBadge}
            </span>
            <h2 className="text-xl font-bold text-[var(--sf-text)] sm:text-2xl">
              {copy.s05TrialTitle}
            </h2>
            <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-base">
              {copy.s05TrialBody}
            </p>
          </div>

          <div className="space-y-3 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6 sm:p-8">
            <span className="text-xs font-bold text-[var(--sf-text-secondary)]">
              {copy.s05HeroEyebrow}
            </span>
            <h2 className="text-xl font-bold text-[var(--sf-text)] sm:text-2xl">
              {copy.s05TermsTitle}
            </h2>
            <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-base">
              {copy.s05TermsBody}
            </p>
          </div>
        </div>
      </section>

      {/* Operational Benefits */}
      <section className="border-y border-[var(--sf-divider)] bg-[var(--sf-surface)]">
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
          <h2 className="mb-8 text-2xl font-bold text-[var(--sf-text)] sm:text-3xl">
            {copy.s05BenefitsHeading}
          </h2>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {[
              { title: copy.s05Benefit1Title, body: copy.s05Benefit1Body },
              { title: copy.s05Benefit2Title, body: copy.s05Benefit2Body },
              { title: copy.s05Benefit3Title, body: copy.s05Benefit3Body },
              { title: copy.s05Benefit4Title, body: copy.s05Benefit4Body },
            ].map((item) => (
              <div
                key={item.title}
                className="space-y-2 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-6"
              >
                <h3 className="text-lg font-bold text-[var(--sf-text)]">{item.title}</h3>
                <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Onboarding Steps */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
        <h2 className="mb-8 text-2xl font-bold text-[var(--sf-text)] sm:text-3xl">
          {copy.s05StepsHeading}
        </h2>
        <ol className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {[
            { num: "01", title: copy.s05Step1Title, body: copy.s05Step1Body },
            { num: "02", title: copy.s05Step2Title, body: copy.s05Step2Body },
            { num: "03", title: copy.s05Step3Title, body: copy.s05Step3Body },
          ].map((s) => (
            <li
              key={s.num}
              className="space-y-2.5 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6"
            >
              <span className="sf-tabular inline-flex h-10 w-10 items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-surface-selected)] text-sm font-bold text-[var(--sf-action)]">
                {s.num}
              </span>
              <h3 className="text-lg font-bold text-[var(--sf-text)]">{s.title}</h3>
              <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
                {s.body}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {/* Concise FAQ */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 pb-16 sm:px-6 lg:px-8 lg:pb-20">
        <h2 className="mb-6 text-2xl font-bold text-[var(--sf-text)]">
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
