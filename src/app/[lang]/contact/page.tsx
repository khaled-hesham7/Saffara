import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CheckIcon,
  InfoIcon,
  PhoneIcon,
} from "@/components/suffara";
import { getCurrentUser } from "@/data/identity/get-current-user";
import { PublicSiteShell } from "@/features/discovery/components/PublicSiteShell";
import { localizePath } from "@/features/discovery/utils";
import { normalizeLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { getApprovedSocialLinks, getApprovedSupportChannels } from "@/lib/public-support";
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
    title: dict.publicHelp.contactMetaTitle,
    description: dict.publicHelp.contactMetaDesc,
    robots: isReviewSurfaceEnabled()
      ? { index: false, follow: false }
      : { index: true, follow: true },
  };
}

export default async function ContactPage({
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
  const support = getApprovedSupportChannels();
  const socialLinks = getApprovedSocialLinks();
  const hasApprovedSupport = Boolean(support.emailHref || support.whatsappHref);

  const exploreHref = localizePath(lang, "/explore");
  const applyHref = localizePath(lang, "/for-venues/apply");
  const forVenuesHref = localizePath(lang, "/for-venues");
  const aboutHref = localizePath(lang, "/about");
  const faqHref = `${localizePath(lang, "/")}#faq`;

  return (
    <PublicSiteShell
      locale={lang}
      activeRoute="contact"
      switchLabel={dict.common.switchLanguageLabel}
      showReviewBanner={isReviewSurfaceEnabled()}
      isAuthenticated={userState.status === "authenticated"}
      isActivePlayer={
        userState.status === "authenticated" &&
        userState.identity.role === "player" &&
        userState.identity.status === "active"
      }
      userName={userState.status === "authenticated" ? userState.identity.name : null}
      supportChannels={support}
      socialLinks={socialLinks}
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
              <span>{help.contactEyebrow}</span>
            </div>
            <h1 className="text-3xl font-extrabold leading-[1.25] tracking-tight text-[var(--sf-text)] sm:text-[2.5rem]">
              {help.contactTitle}
            </h1>
            <p className="max-w-[58ch] text-base leading-relaxed text-[var(--sf-text-secondary)] sm:text-lg">
              {help.contactLead}
            </p>
          </div>
        </div>
      </section>

      {/* Three clearly separated destinations — zero dead links, zero disconnected forms */}
      <section className="mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3 lg:gap-8">
          {/* 1. Times or prices -> Explore venues */}
          <article className="flex flex-col gap-5 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6 sm:p-7">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--sf-radius-control)] bg-[#062320] text-[#CBFA53]">
              <PhoneIcon className="h-5 w-5" />
            </span>
            <div className="flex-1 space-y-2">
              <h2 className="text-lg font-extrabold text-[var(--sf-text)]">
                {help.contactTimesHeading}
              </h2>
              <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-[15px]">
                {help.contactTimesBody}
              </p>
            </div>
            <div className="pt-1">
              <Link
                href={exploreHref}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-4 text-sm font-bold text-[var(--sf-on-action)] transition-colors hover:bg-[var(--sf-action-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sf-action)]"
              >
                <span>{help.contactTimesCta}</span>
                <span aria-hidden="true" className="rtl:rotate-180">
                  →
                </span>
              </Link>
            </div>
          </article>

          {/* 2. Site or account help -> owner-approved channels ONLY, or honest pending copy */}
          <article className="flex flex-col gap-5 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6 sm:p-7">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--sf-radius-control)] bg-[#EAF5F0] text-[#062320]">
              <InfoIcon className="h-5 w-5" />
            </span>
            <div className="flex-1 space-y-2">
              <h2 className="text-lg font-extrabold text-[var(--sf-text)]">
                {help.contactSupportHeading}
              </h2>
              <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-[15px]">
                {help.contactSupportBody}
              </p>
            </div>
            <div className="pt-1">
              {hasApprovedSupport ? (
                <div className="flex flex-col gap-2.5">
                  {support.emailHref && support.email ? (
                    <a
                      href={support.emailHref}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-4 text-sm font-bold text-[var(--sf-text)] transition-colors hover:bg-[var(--sf-surface-selected)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sf-action)]"
                    >
                      <span>{help.contactSupportEmailLabel}</span>
                    </a>
                  ) : null}
                  {support.whatsappHref ? (
                    <a
                      href={support.whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-4 text-sm font-bold text-[var(--sf-text)] transition-colors hover:bg-[var(--sf-surface-selected)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sf-action)]"
                    >
                      <span>{help.contactSupportWhatsAppLabel}</span>
                    </a>
                  ) : null}
                </div>
              ) : (
                <p
                  role="note"
                  className="rounded-[var(--sf-radius-control)] border border-dashed border-[var(--sf-warning)]/50 bg-[#FEF7E8] px-3.5 py-3 text-xs font-medium leading-relaxed text-[#6E3B00]"
                >
                  {help.contactSupportPendingNote}
                </p>
              )}
            </div>
          </article>

          {/* 3. List a venue -> existing localized venue application flow */}
          <article className="flex flex-col gap-5 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6 sm:p-7">
            <span className="inline-flex h-11 w-11 items-center justify-center rounded-[var(--sf-radius-control)] bg-[#062320] text-[#CBFA53]">
              <CheckIcon className="h-5 w-5" />
            </span>
            <div className="flex-1 space-y-2">
              <h2 className="text-lg font-extrabold text-[var(--sf-text)]">
                {help.contactVenueHeading}
              </h2>
              <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-[15px]">
                {help.contactVenueBody}
              </p>
            </div>
            <div className="flex flex-col gap-2 pt-1">
              <Link
                href={applyHref}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[var(--sf-radius-control)] bg-[#062320] px-4 text-sm font-bold text-[#CBFA53] transition-opacity hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sf-action)]"
              >
                <span>{help.contactVenueCta}</span>
                <span aria-hidden="true" className="rtl:rotate-180">
                  →
                </span>
              </Link>
              <Link
                href={forVenuesHref}
                className="inline-flex min-h-[36px] items-center justify-center text-xs font-semibold text-[var(--sf-action)] underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sf-action)]"
              >
                {help.contactVenueLearnMore}
              </Link>
            </div>
          </article>
        </div>

        {/* Quiet secondary navigation back to About and FAQ */}
        <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-[var(--sf-divider)] pt-6 text-sm">
          <Link
            href={aboutHref}
            className="inline-flex min-h-[40px] items-center font-semibold text-[var(--sf-text-secondary)] underline-offset-4 hover:text-[var(--sf-action)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sf-action)]"
          >
            {help.contactBackAboutLink}
          </Link>
          <Link
            href={faqHref}
            className="inline-flex min-h-[40px] items-center font-semibold text-[var(--sf-text-secondary)] underline-offset-4 hover:text-[var(--sf-action)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sf-action)]"
          >
            {help.aboutFaqLink}
          </Link>
        </div>
      </section>
    </PublicSiteShell>
  );
}
