import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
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

  // Compact illustrative daily-schedule preview (explicitly labeled illustrative; zero fake prices/metrics)
  const previewRows = isEnglish
    ? [
        { time: "18:00 – 19:00", state: "Available", tone: "available" as const },
        { time: "19:00 – 20:00", state: "Booked", tone: "booked" as const },
        { time: "20:00 – 21:00", state: "Weekly", tone: "weekly" as const },
        { time: "21:00 – 22:00", state: "Available", tone: "available" as const },
      ]
    : [
        { time: "18:00 – 19:00", state: "متاح", tone: "available" as const },
        { time: "19:00 – 20:00", state: "محجوز", tone: "booked" as const },
        { time: "20:00 – 21:00", state: "حجز أسبوعي", tone: "weekly" as const },
        { time: "21:00 – 22:00", state: "متاح", tone: "available" as const },
      ];

  return (
    <PublicSiteShell
      locale={lang}
      activeRoute="for-venues"
      switchLabel={dict.common.switchLanguageLabel}
      showReviewBanner={showReviewBanner}
      isAuthenticated={userState.status === "authenticated"}
    >
      {/* Distinct owner opening band — calm dark Floodlights typography + illustrative day-schedule preview */}
      <section className="sf-on-dark-band bg-[var(--sf-campaign-bg)] text-white">
        <div className="mx-auto grid max-w-[var(--sf-container-public)] grid-cols-1 gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-center lg:gap-12 lg:px-8 lg:py-20">
          <div className="max-w-[38rem] space-y-5">
            <div className="flex items-center gap-2.5 text-xs font-bold text-[#CBE2D8]">
              <span
                aria-hidden="true"
                className="inline-block h-[2px] w-7 bg-[var(--sf-campaign-accent)]"
              />
              <span>{copy.s05TrialBadge}</span>
            </div>

            <h1
              className={
                isEnglish
                  ? "font-[family-name:var(--font-barlow-condensed)] text-[2.75rem] font-bold leading-[1.02] text-white sm:text-[3.75rem]"
                  : "text-[2.125rem] font-extrabold leading-[1.3] text-white sm:text-[3rem]"
              }
            >
              {copy.s05HeroTitle}
            </h1>

            <p className="max-w-[48ch] text-base leading-relaxed text-[#E1F2E9]">
              {copy.s05HeroSubtitle}
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <Link
                href={localizePath(lang, "/for-venues/apply")}
                className="inline-flex min-h-[48px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-campaign-accent)] px-6 text-sm font-extrabold text-[var(--sf-campaign-on-accent)] transition-opacity hover:opacity-90"
              >
                {isEnglish ? "Apply to list your venue" : "قدّم طلب تسجيل ملعبك"}
              </Link>
              <Link
                href={localizePath(lang, "/explore")}
                className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-[#CBE2D8] underline-offset-4 hover:text-white hover:underline"
              >
                <span>{copy.s05HeroSecondaryCta}</span>
                <span aria-hidden="true" className="rtl:rotate-180">
                  →
                </span>
              </Link>
            </div>
          </div>

          {/* Compact illustrative preview — clearly labeled illustrative, zero fake metrics/prices */}
          <figure className="rounded-[var(--sf-radius-panel)] bg-white p-5 text-[var(--sf-text)]" style={{ boxShadow: "var(--sf-shadow-menu)" }}>
            <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--sf-divider)] pb-3">
              <figcaption className="text-xs font-bold text-[var(--sf-text)]">
                {isEnglish ? "Example day schedule" : "مثال لجدول اليوم"}
              </figcaption>
              <span className="rounded-[var(--sf-radius-xs)] bg-[var(--sf-canvas)] px-2 py-0.5 text-[11px] font-semibold text-[var(--sf-text-secondary)]">
                {isEnglish ? "Illustrative" : "توضيحي"}
              </span>
            </div>

            <ul className="divide-y divide-[var(--sf-divider)]">
              {previewRows.map((row) => (
                <li key={row.time} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <bdi dir="ltr" className="sf-tabular font-bold text-[var(--sf-text)]">
                    {row.time}
                  </bdi>
                  <span
                    className={
                      row.tone === "available"
                        ? "rounded-[var(--sf-radius-xs)] bg-[var(--sf-surface-selected)] px-2.5 py-1 text-xs font-bold text-[var(--sf-action)]"
                        : row.tone === "weekly"
                        ? "rounded-[var(--sf-radius-xs)] bg-[#FEF7E8] px-2.5 py-1 text-xs font-bold text-[#6E3B00]"
                        : "rounded-[var(--sf-radius-xs)] bg-[var(--sf-canvas)] px-2.5 py-1 text-xs font-semibold text-[var(--sf-text-secondary)]"
                    }
                  >
                    {row.state}
                  </span>
                </li>
              ))}
            </ul>
          </figure>
        </div>
      </section>

      {/* Trial & Negotiated Terms — hairline-separated editorial columns (ZERO invented prices!) */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2 md:gap-12">
          <div className="space-y-2.5 border-t-2 border-[var(--sf-action)] pt-5">
            <span className="text-xs font-bold text-[var(--sf-action)]">
              {copy.s05TrialBadge}
            </span>
            <h2 className="text-xl font-extrabold text-[var(--sf-text)] sm:text-2xl">
              {copy.s05TrialTitle}
            </h2>
            <p className="max-w-[50ch] text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-base">
              {copy.s05TrialBody}
            </p>
          </div>

          <div className="space-y-2.5 border-t border-[var(--sf-divider)] pt-5">
            <span className="text-xs font-bold text-[var(--sf-text-secondary)]">
              {copy.s05HeroEyebrow}
            </span>
            <h2 className="text-xl font-extrabold text-[var(--sf-text)] sm:text-2xl">
              {copy.s05TermsTitle}
            </h2>
            <p className="max-w-[50ch] text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-base">
              {copy.s05TermsBody}
            </p>
          </div>
        </div>
      </section>

      {/* Operational Benefits — clean hairline typography */}
      <section className="border-t border-[var(--sf-divider)] bg-[var(--sf-surface)]">
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <h2 className="mb-8 text-2xl font-extrabold text-[var(--sf-text)]">
            {copy.s05BenefitsHeading}
          </h2>
          <div className="grid grid-cols-1 gap-x-12 gap-y-8 sm:grid-cols-2">
            {[
              { title: copy.s05Benefit1Title, body: copy.s05Benefit1Body },
              { title: copy.s05Benefit2Title, body: copy.s05Benefit2Body },
              { title: copy.s05Benefit3Title, body: copy.s05Benefit3Body },
              { title: copy.s05Benefit4Title, body: copy.s05Benefit4Body },
            ].map((item) => (
              <div
                key={item.title}
                className="space-y-1.5 border-t border-[var(--sf-divider)] pt-4"
              >
                <h3 className="text-base font-bold text-[var(--sf-text)]">{item.title}</h3>
                <p className="max-w-[52ch] text-sm leading-relaxed text-[var(--sf-text-secondary)]">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Onboarding Steps */}
      <section className="border-t border-[var(--sf-divider)] bg-[var(--sf-canvas)]">
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <h2 className="mb-8 text-2xl font-extrabold text-[var(--sf-text)]">
            {copy.s05StepsHeading}
          </h2>
          <ol className="grid grid-cols-1 gap-8 md:grid-cols-3 md:gap-10">
            {[
              { num: "01", title: copy.s05Step1Title, body: copy.s05Step1Body },
              { num: "02", title: copy.s05Step2Title, body: copy.s05Step2Body },
              { num: "03", title: copy.s05Step3Title, body: copy.s05Step3Body },
            ].map((s) => (
              <li
                key={s.num}
                className="space-y-2 border-t-2 border-[var(--sf-action)]/25 pt-4"
              >
                <span className="sf-tabular text-xs font-bold text-[var(--sf-action)]">
                  {s.num}
                </span>
                <h3 className="text-base font-bold text-[var(--sf-text)]">{s.title}</h3>
                <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
                  {s.body}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Concise FAQ — calm single-column hairline list */}
      <section className="border-t border-[var(--sf-divider)] bg-[var(--sf-surface)]">
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <div className="max-w-[46rem]">
            <h2 className="mb-6 text-2xl font-extrabold text-[var(--sf-text)]">
              {copy.s05FaqHeading}
            </h2>
            <div className="divide-y divide-[var(--sf-divider)] border-y border-[var(--sf-divider)]">
              {[
                { q: copy.s05Faq1Q, a: copy.s05Faq1A },
                { q: copy.s05Faq2Q, a: copy.s05Faq2A },
                { q: copy.s05Faq3Q, a: copy.s05Faq3A },
              ].map((item) => (
                <div key={item.q} className="space-y-1.5 py-5">
                  <h3 className="text-base font-bold text-[var(--sf-text)]">{item.q}</h3>
                  <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
                    {item.a}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </PublicSiteShell>
  );
}
