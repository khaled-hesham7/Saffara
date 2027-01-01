import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckIcon, ClockIcon, PhoneIcon } from "@/components/suffara";
import { getCurrentUser } from "@/data/identity/get-current-user";
import { PublicSiteShell } from "@/features/discovery/components/PublicSiteShell";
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
  const dict = getDictionary(lang);
  return {
    title: dict.publicHelp.aboutMetaTitle,
    description: dict.publicHelp.aboutMetaDesc,
    robots: isReviewSurfaceEnabled()
      ? { index: false, follow: false }
      : { index: true, follow: true },
  };
}

export default async function AboutPage({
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
  const help = dict.publicHelp;
  const userState = await getCurrentUser();
  const exploreHref = localizePath(lang, "/explore");
  const forVenuesHref = localizePath(lang, "/for-venues");
  const faqHref = `${localizePath(lang, "/")}#faq`;

  const pillars = [
    {
      title: help.aboutWhoHeading,
      body: help.aboutWhoBody,
      Icon: CheckIcon,
    },
    {
      title: help.aboutCompareHeading,
      body: help.aboutCompareBody,
      Icon: ClockIcon,
    },
    {
      title: help.aboutConfirmHeading,
      body: help.aboutConfirmBody,
      Icon: PhoneIcon,
    },
  ];

  return (
    <PublicSiteShell
      locale={lang}
      activeRoute="about"
      switchLabel={dict.common.switchLanguageLabel}
      showReviewBanner={isReviewSurfaceEnabled()}
      isAuthenticated={userState.status === "authenticated"}
      isActivePlayer={
        userState.status === "authenticated" &&
        userState.identity.role === "player" &&
        userState.identity.status === "active"
      }
      userName={userState.status === "authenticated" ? userState.identity.name : null}
      {...getApprovedPublicChannels()}
    >
      {/* Calm editorial header */}
      <section className="border-b border-[var(--sf-divider)] bg-[var(--sf-surface)]">
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
          <div className="max-w-[44rem] space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--sf-action)]">
              <span
                aria-hidden="true"
                className="inline-block h-[2px] w-6 bg-[var(--sf-campaign-accent)]"
              />
              <span>{help.aboutEyebrow}</span>
            </div>
            <h1 className="text-3xl font-extrabold leading-[1.25] tracking-tight text-[var(--sf-text)] sm:text-[2.5rem]">
              {help.aboutTitle}
            </h1>
            <p className="max-w-[58ch] text-base leading-relaxed text-[var(--sf-text-secondary)] sm:text-lg">
              {help.aboutLead}
            </p>
          </div>
        </div>
      </section>

      {/* Three clear factual explanations — no invented history or partners */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3 lg:gap-8">
          {pillars.map(({ title, body, Icon }) => (
            <article
              key={title}
              className="flex flex-col gap-4 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6 sm:p-7"
            >
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--sf-radius-control)] bg-[#062320] text-[#CBFA53]">
                <Icon className="h-5 w-5" />
              </span>
              <div className="space-y-2">
                <h2 className="text-lg font-extrabold text-[var(--sf-text)]">
                  {title}
                </h2>
                <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-[15px]">
                  {body}
                </p>
              </div>
            </article>
          ))}
        </div>

        {/* Ending navigation: prominent Explore CTA + quieter owner & FAQ links */}
        <div className="mt-10 flex flex-col gap-5 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div className="flex flex-wrap items-center gap-4">
            <Link
              href={exploreHref}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-6 text-sm font-bold text-[var(--sf-on-action)] transition-colors hover:bg-[var(--sf-action-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sf-action)]"
            >
              <span>{help.aboutExploreCta}</span>
              <span aria-hidden="true" className="rtl:rotate-180">
                →
              </span>
            </Link>
            <Link
              href={faqHref}
              className="inline-flex min-h-[44px] items-center px-2 text-sm font-semibold text-[var(--sf-action)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sf-action)]"
            >
              {help.aboutFaqLink}
            </Link>
          </div>

          <p className="text-sm text-[var(--sf-text-secondary)]">
            {help.aboutOwnersNote}{" "}
            <Link
              href={forVenuesHref}
              className="font-semibold text-[var(--sf-text)] underline underline-offset-4 hover:text-[var(--sf-action)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sf-action)]"
            >
              {help.aboutOwnersLink}
            </Link>
          </p>
        </div>
      </section>
    </PublicSiteShell>
  );
}
