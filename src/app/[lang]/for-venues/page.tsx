import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CalendarIcon,
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  LockIcon,
  RepeatIcon,
  WhistleMark,
} from "@/components/suffara";
import { getCurrentUser } from "@/data/identity/get-current-user";
import { PublicSiteShell } from "@/features/discovery/components/PublicSiteShell";
import { getDiscoveryCopy } from "@/features/discovery/copy";
import { isDiscoveryFixtureBundleEnabled } from "@/features/discovery/review/DiscoveryFixtureProvider.enabled";
import { localizePath } from "@/features/discovery/utils";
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

interface PreviewRow {
  readonly time: string;
  readonly state: string;
  readonly note: string;
  readonly tone: "available" | "booked" | "weekly" | "overnight";
  readonly dividerBefore?: string;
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

  const applyHref = localizePath(lang, "/for-venues/apply");
  const exploreHref = localizePath(lang, "/explore");

  // Illustrative daily schedule widget showing Suffara's real core workflow:
  // phone bookings, explicit payment state, weekly groups, and D29 overnight day boundary.
  // ZERO fake prices, customer names, phone numbers, or invented metrics.
  const previewRows: readonly PreviewRow[] = isEnglish
    ? [
        {
          time: "20:00 – 21:00",
          state: "Weekly",
          note: "Recurring group slot",
          tone: "weekly",
        },
        {
          time: "21:00 – 22:00",
          state: "Booked · Deposit",
          note: "Payment tracked separately",
          tone: "booked",
        },
        {
          time: "22:00 – 23:00",
          state: "Available",
          note: "Open for phone confirmation",
          tone: "available",
        },
        {
          time: "23:00 – 00:00",
          state: "Available",
          note: "Late evening slot",
          tone: "available",
        },
        {
          time: "00:00 – 01:00",
          state: "Available",
          note: "Same shift · next actual date",
          tone: "overnight",
          dividerBefore: "After midnight · Next calendar day",
        },
      ]
    : [
        {
          time: "20:00 – 21:00",
          state: "حجز أسبوعي",
          note: "مجموعة متكررة ثابتة",
          tone: "weekly",
        },
        {
          time: "21:00 – 22:00",
          state: "محجوز · عربون",
          note: "حالة الدفع مفصولة عن الحجز",
          tone: "booked",
        },
        {
          time: "22:00 – 23:00",
          state: "متاح",
          note: "جاهز للتأكيد هاتفياً",
          tone: "available",
        },
        {
          time: "23:00 – 00:00",
          state: "متاح",
          note: "فترة مسائية متأخرة",
          tone: "available",
        },
        {
          time: "00:00 – 01:00",
          state: "متاح",
          note: "نفس الوردية · التاريخ الفعلي لليوم التالي",
          tone: "overnight",
          dividerBefore: "بعد منتصف الليل · اليوم التالي فعلياً",
        },
      ];

  const benefits = [
    {
      title: copy.s05Benefit1Title,
      body: copy.s05Benefit1Body,
      Icon: ClockIcon,
    },
    {
      title: copy.s05Benefit2Title,
      body: copy.s05Benefit2Body,
      Icon: CheckIcon,
    },
    {
      title: copy.s05Benefit3Title,
      body: copy.s05Benefit3Body,
      Icon: RepeatIcon,
    },
    {
      title: copy.s05Benefit4Title,
      body: copy.s05Benefit4Body,
      Icon: LockIcon,
    },
  ];

  const trustHighlights = isEnglish
    ? [
        "No card required upfront",
        "Review time excluded from trial",
        "Owner-only billing & staff control",
      ]
    : [
        "بدون بطاقة بنكية في البداية",
        "مدة المراجعة لا تُحسب من التجربة",
        "الاشتراك وإدارة الفريق للمالك فقط",
      ];

  const faqs = [
    { q: copy.s05Faq1Q, a: copy.s05Faq1A },
    { q: copy.s05Faq2Q, a: copy.s05Faq2A },
    { q: copy.s05Faq3Q, a: copy.s05Faq3A },
  ];

  return (
    <PublicSiteShell
      locale={lang}
      activeRoute="for-venues"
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
      transparentHeroHeader
    >
      {/* S05 HERO — Full-screen dark Floodlights hero seamlessly integrated with transparent header */}
      <section
        className={
          showReviewBanner
            ? "sf-on-dark-band relative flex w-full flex-col justify-center overflow-hidden bg-[#062320] text-white lg:min-h-[calc(100svh-2.125rem)]"
            : "sf-on-dark-band relative flex w-full flex-col justify-center overflow-hidden bg-[#062320] text-white lg:min-h-[100svh]"
        }
      >
        {/* Subtle atmospheric pitch backdrop — calm low contrast so type & schedule preview pop cleanly */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/suffara/hero-floodlights.jpg"
            alt=""
            aria-hidden="true"
            className="h-full w-full object-cover object-center opacity-[0.16] scale-105"
          />
          <div
            aria-hidden="true"
            className={
              isEnglish
                ? "absolute inset-0 bg-gradient-to-r from-[#062320] via-[#062320]/90 to-[#062320]/70"
                : "absolute inset-0 bg-gradient-to-l from-[#062320] via-[#062320]/90 to-[#062320]/70"
            }
          />
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#062320]/85 to-transparent"
          />
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#062320] to-transparent"
          />
          {/* Restrained Floodlights glow accent behind preview widget */}
          <div
            aria-hidden="true"
            className="absolute -bottom-32 end-[-6rem] h-[28rem] w-[28rem] rounded-full bg-[#CBFA53]/[0.07] blur-3xl"
          />
        </div>

        <div className="relative z-10 mx-auto grid w-full max-w-[var(--sf-container-public)] grid-cols-1 gap-10 px-4 pt-28 pb-12 sm:px-6 sm:pt-32 sm:pb-16 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] lg:items-center lg:gap-14 lg:px-8 lg:pt-28 lg:pb-16">
          {/* Start column: Owner value proposition */}
          <div className="max-w-[38rem] space-y-5 sm:space-y-6">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#CBFA53]/30 bg-[#CBFA53]/10 px-3.5 py-1.5 text-xs font-bold text-[#CBFA53]">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-[#CBFA53]"
              />
              <span>{copy.s05TrialBadge}</span>
            </span>

            <h1
              className={
                isEnglish
                  ? "font-[family-name:var(--font-barlow-condensed)] text-[3rem] font-bold leading-[0.98] tracking-[-0.01em] text-white sm:text-[4rem] lg:text-[4.5rem]"
                  : "text-[2.125rem] font-extrabold leading-[1.36] text-white sm:text-[3.125rem] lg:text-[3.5rem]"
              }
            >
              {copy.s05HeroTitle}
            </h1>

            <p className="max-w-[48ch] text-[15px] leading-relaxed text-[#DCEBE4] sm:text-lg">
              {copy.s05HeroSubtitle}
            </p>

            <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
              <Link
                href={applyHref}
                className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-[var(--sf-radius-control)] bg-[var(--sf-campaign-accent)] px-7 text-[15px] font-extrabold text-[#062320] transition-all hover:brightness-95"
              >
                <span>
                  {isEnglish ? "Apply to list your venue" : "قدّم طلب تسجيل ملعبك"}
                </span>
                <span aria-hidden="true" className="rtl:rotate-180">
                  →
                </span>
              </Link>

              <Link
                href={exploreHref}
                className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-[var(--sf-radius-control)] border border-white/25 bg-white/[0.06] px-6 text-sm font-bold text-white backdrop-blur-[2px] transition-colors hover:bg-white/[0.14]"
              >
                <span>{copy.s05HeroSecondaryCta}</span>
              </Link>
            </div>

            <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/10 pt-5 text-xs font-semibold text-[#CBE2D8] sm:text-[13px]">
              {trustHighlights.map((item) => (
                <li key={item} className="inline-flex items-center gap-1.5">
                  <CheckIcon className="h-3.5 w-3.5 shrink-0 text-[#CBFA53]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* End column: Elevated illustrative Day Schedule preview widget */}
          <figure
            className="overflow-hidden rounded-[1.25rem] border border-white/15 bg-white text-[var(--sf-text)]"
            style={{ boxShadow: "0 30px 70px rgba(3, 18, 16, 0.48)" }}
          >
            {/* Dark mini-toolbar matching Suffara's operator workspace feel */}
            <div className="flex items-center justify-between gap-3 bg-[#0B2D29] px-5 py-3.5 text-white">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[28%] bg-[#CBFA53] text-[#062320]">
                  <WhistleMark className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <figcaption className="truncate text-xs font-extrabold sm:text-[13px]">
                    {isEnglish ? "Daily shift schedule" : "جدول الوردية اليومية"}
                  </figcaption>
                  <p className="inline-flex items-center gap-1 text-[11px] text-[#BED2C9]">
                    <CalendarIcon className="h-3 w-3 shrink-0" />
                    <span>{isEnglish ? "Evening → After midnight" : "مسائي ← بعد منتصف الليل"}</span>
                  </p>
                </div>
              </div>

              <span className="shrink-0 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-[#CBFA53]">
                {isEnglish ? "Illustrative" : "مثال توضيحي"}
              </span>
            </div>

            {/* Subtle legend strip */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-5 py-2.5 text-[11px] font-semibold text-[var(--sf-text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[var(--sf-action)]" />
                <span>{isEnglish ? "Available" : "متاح"}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#B45309]" />
                <span>{isEnglish ? "Weekly" : "أسبوعي"}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#475569]" />
                <span>{isEnglish ? "Booked" : "محجوز"}</span>
              </span>
            </div>

            {/* Chronological rows including D29 overnight separator */}
            <ul className="divide-y divide-[var(--sf-divider)] px-5 py-1">
              {previewRows.map((row) => (
                <li key={row.time}>
                  {row.dividerBefore ? (
                    <div className="-mx-5 flex items-center gap-2 border-y border-[#062320]/10 bg-[#F3F8F5] px-5 py-2 text-[11px] font-bold text-[var(--sf-action)]">
                      <ClockIcon className="h-3.5 w-3.5 shrink-0" />
                      <span>{row.dividerBefore}</span>
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between gap-3 py-3.5">
                    <div className="min-w-0 space-y-0.5 text-start">
                      <span className="block text-sm font-extrabold text-[var(--sf-text)]">
                        <bdi dir="ltr" className="sf-tabular">
                          {row.time}
                        </bdi>
                      </span>
                      <p className="truncate text-[11px] text-[var(--sf-text-secondary)] sm:text-xs">
                        {row.note}
                      </p>
                    </div>

                    <span
                      className={
                        row.tone === "available"
                          ? "shrink-0 rounded-full bg-[var(--sf-surface-selected)] px-3 py-1 text-[11px] font-bold text-[var(--sf-action)] sm:text-xs"
                          : row.tone === "weekly"
                          ? "shrink-0 rounded-full bg-[#FEF7E8] px-3 py-1 text-[11px] font-bold text-[#8A4B00] sm:text-xs"
                          : row.tone === "overnight"
                          ? "shrink-0 rounded-full border border-[var(--sf-action)]/25 bg-[#EAF5F0] px-3 py-1 text-[11px] font-bold text-[#062320] sm:text-xs"
                          : "shrink-0 rounded-full bg-[#EEF2F1] px-3 py-1 text-[11px] font-bold text-[#334155] sm:text-xs"
                      }
                    >
                      {row.state}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </figure>
        </div>
      </section>

      {/* Trial & Negotiated Terms — two balanced executive cards (ZERO invented pricing tiers!) */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:gap-8">
          <div className="flex flex-col justify-between gap-4 rounded-[1.25rem] border border-[var(--sf-action)]/25 bg-[#F2F8F5] p-6 sm:p-8">
            <div className="space-y-3">
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#062320] px-3 py-1 text-xs font-bold text-[#CBFA53]">
                {copy.s05TrialBadge}
              </span>
              <h2 className="text-xl font-extrabold text-[var(--sf-text)] sm:text-2xl">
                {copy.s05TrialTitle}
              </h2>
              <p className="max-w-[50ch] text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-base">
                {copy.s05TrialBody}
              </p>
            </div>
            <p className="border-t border-[var(--sf-action)]/15 pt-4 text-xs font-bold text-[var(--sf-action)]">
              {isEnglish
                ? "Zero automatic charges during or after review"
                : "بدون خصم تلقائي أثناء المراجعة أو قبل الاتفاق المباشر"}
            </p>
          </div>

          <div className="flex flex-col justify-between gap-4 rounded-[1.25rem] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6 sm:p-8">
            <div className="space-y-3">
              <span className="inline-flex w-fit items-center rounded-full border border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-3 py-1 text-xs font-bold text-[var(--sf-text-secondary)]">
                {copy.s05HeroEyebrow}
              </span>
              <h2 className="text-xl font-extrabold text-[var(--sf-text)] sm:text-2xl">
                {copy.s05TermsTitle}
              </h2>
              <p className="max-w-[50ch] text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-base">
                {copy.s05TermsBody}
              </p>
            </div>
            <p className="border-t border-[var(--sf-divider)] pt-4 text-xs font-bold text-[var(--sf-text-secondary)]">
              {isEnglish
                ? "Agreed directly per venue based on courts & workflow"
                : "اتفاق مباشر لكل منشأة حسب عدد الملاعب وطبيعة التشغيل"}
            </p>
          </div>
        </div>
      </section>

      {/* Operational Benefits — 2x2 crisp icon cards */}
      <section className="border-t border-[var(--sf-divider)] bg-[var(--sf-surface)]">
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <div className="mb-10 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--sf-action)]">
              <span
                aria-hidden="true"
                className="inline-block h-[2px] w-6 bg-[var(--sf-campaign-accent)]"
              />
              <span>{copy.s05HeroEyebrow}</span>
            </div>
            <h2 className="text-2xl font-extrabold tracking-tight text-[var(--sf-text)] sm:text-[2rem]">
              {copy.s05BenefitsHeading}
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:gap-6">
            {benefits.map(({ title, body, Icon }) => (
              <div
                key={title}
                className="flex items-start gap-4 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-6 transition-colors hover:border-[var(--sf-action)]/30"
              >
                <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] bg-[#062320] text-[#CBFA53]">
                  <Icon className="h-5 w-5" />
                </span>
                <div className="space-y-1.5">
                  <h3 className="text-base font-extrabold text-[var(--sf-text)] sm:text-lg">
                    {title}
                  </h3>
                  <p className="max-w-[50ch] text-sm leading-relaxed text-[var(--sf-text-secondary)]">
                    {body}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Onboarding Steps — consistent with S01 numbered cards */}
      <section className="border-t border-[var(--sf-divider)] bg-[var(--sf-canvas)]">
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <div className="mb-10 space-y-2">
            <h2 className="text-2xl font-extrabold tracking-tight text-[var(--sf-text)] sm:text-[2rem]">
              {copy.s05StepsHeading}
            </h2>
            <p className="max-w-[56ch] text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-base">
              {isEnglish
                ? "Three clear steps from submitting your venue details to going live."
                : "ثلاث خطوات واضحة من إرسال بيانات ملعبك لحد الظهور للاعبين."}
            </p>
          </div>

          <ol className="grid grid-cols-1 gap-6 md:grid-cols-3 lg:gap-8">
            {[
              { num: "01", title: copy.s05Step1Title, body: copy.s05Step1Body },
              { num: "02", title: copy.s05Step2Title, body: copy.s05Step2Body },
              { num: "03", title: copy.s05Step3Title, body: copy.s05Step3Body },
            ].map((s) => (
              <li
                key={s.num}
                className="flex flex-col gap-3 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6"
              >
                <span className="sf-tabular inline-flex h-9 w-9 items-center justify-center rounded-[var(--sf-radius-control)] bg-[#062320] text-xs font-extrabold text-[#CBFA53]">
                  {s.num}
                </span>
                <h3 className="text-lg font-extrabold text-[var(--sf-text)]">
                  {s.title}
                </h3>
                <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
                  {s.body}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Accessible FAQ Accordion (native details/summary — zero client JS, full keyboard support) */}
      <section className="border-t border-[var(--sf-divider)] bg-[var(--sf-surface)]">
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,0.4fr)_minmax(0,0.6fr)] lg:gap-12">
            <div className="space-y-2">
              <h2 className="text-2xl font-extrabold tracking-tight text-[var(--sf-text)] sm:text-[2rem]">
                {copy.s05FaqHeading}
              </h2>
              <p className="max-w-[38ch] text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-base">
                {isEnglish
                  ? "Straight answers about trial timing, launch bookings, and venue terms."
                  : "إجابات واضحة عن الفترة التجريبية والحجز وشروط الاشتراك."}
              </p>
            </div>

            <div className="space-y-3">
              {faqs.map((item, idx) => (
                <details
                  key={item.q}
                  open={idx === 0}
                  className="group rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] transition-colors open:border-[var(--sf-action)]/30 open:bg-[var(--sf-surface)]"
                >
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-start text-[15px] font-extrabold text-[var(--sf-text)] marker:hidden [&::-webkit-details-marker]:hidden sm:px-6 sm:py-5 sm:text-base">
                    <span>{item.q}</span>
                    <ChevronDownIcon className="h-4 w-4 shrink-0 text-[var(--sf-text-secondary)] transition-transform duration-200 group-open:rotate-180 group-open:text-[var(--sf-action)]" />
                  </summary>
                  <div className="border-t border-[var(--sf-divider)]/70 px-5 pt-3.5 pb-5 text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:px-6">
                    {item.a}
                  </div>
                </details>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Dark emerald closing CTA band matching the homepage brand card */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
        <div className="relative overflow-hidden rounded-[1.5rem] bg-[#062320] px-6 py-10 text-white sm:px-10 sm:py-12 lg:px-14 lg:py-14">
          <div className="relative z-10 flex flex-col gap-7 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-5">
              <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-[28%] bg-[#CBFA53] text-[#062320]">
                <WhistleMark className="h-7 w-7" />
              </span>
              <div className="space-y-2">
                <p className="text-xs font-bold text-[#CBFA53]">
                  {copy.s05TrialBadge}
                </p>
                <h2 className="text-2xl font-extrabold tracking-tight text-white sm:text-[1.75rem]">
                  {isEnglish
                    ? "Ready to run every shift from one schedule?"
                    : "جاهز تنظّم كل ورديات ملعبك في جدول واحد؟"}
                </h2>
                <p className="max-w-[54ch] text-sm leading-relaxed text-[#CBE2D8] sm:text-base">
                  {isEnglish
                    ? "Send your venue details in minutes. Our team reviews every submission and activates your free 30-day trial."
                    : "ابعت بيانات ملعبك في دقايق. فريق صفّارة بيراجع الطلب ويفعّل تجربتك المجانية لمدة 30 يوماً."}
                </p>
              </div>
            </div>

            <Link
              href={applyHref}
              className="inline-flex min-h-[52px] shrink-0 items-center justify-center gap-2 rounded-[var(--sf-radius-control)] bg-[#CBFA53] px-7 text-[15px] font-extrabold text-[#062320] transition-all hover:brightness-95"
            >
              <span>
                {isEnglish ? "Apply to list your venue" : "قدّم طلب تسجيل ملعبك"}
              </span>
              <span aria-hidden="true" className="rtl:rotate-180">
                →
              </span>
            </Link>
          </div>
        </div>
      </section>
    </PublicSiteShell>
  );
}
