import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InlineAlert } from "@/components/suffara";
import { VenueApplicationForm } from "@/features/applications/components/VenueApplicationForm";
import { getApplicationCopy } from "@/features/applications/copy";
import { isApplicationReviewModeActive } from "@/features/applications/server/application-service";
import { getCurrentUser } from "@/data/identity/get-current-user";
import { PublicSiteShell } from "@/features/discovery/components/PublicSiteShell";
import { localizePath } from "@/features/discovery/utils";
import { normalizeLocale } from "@/i18n/config";
import { getApprovedPublicChannels } from "@/lib/public-support";
import { getDictionary } from "@/i18n/get-dictionary";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const { lang: rawLang } = await params;
  const lang = normalizeLocale(rawLang);
  if (!lang) return {};
  const copy = getApplicationCopy(lang);
  return {
    title: copy.metaTitle,
    description: copy.metaDesc,
    // S06 application form is strictly non-indexable
    robots: { index: false, follow: false },
  };
}

export default async function VenueApplicationPage({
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
  const copy = getApplicationCopy(lang);
  const userState = await getCurrentUser();
  const isReviewMode = isApplicationReviewModeActive();

  return (
    <PublicSiteShell
      locale={lang}
      activeRoute="for-venues"
      switchLabel={dict.common.switchLanguageLabel}
      showReviewBanner={isReviewMode}
      isAuthenticated={userState.status === "authenticated"}
      isActivePlayer={
        userState.status === "authenticated" &&
        userState.identity.role === "player" &&
        userState.identity.status === "active"
      }
      userName={userState.status === "authenticated" ? userState.identity.name : null}
      {...getApprovedPublicChannels()}
    >
      <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <div className="mx-auto max-w-[44rem] space-y-5 pb-6">
          <Link
            href={localizePath(lang, "/for-venues")}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--sf-radius-control)] px-2 text-sm font-semibold text-[var(--sf-action)] hover:bg-[var(--sf-surface-selected)]"
          >
            <span aria-hidden="true" className="rtl:rotate-180">
              ←
            </span>
            <span>{copy.backToForVenues}</span>
          </Link>

          <div className="space-y-2 border-b border-[var(--sf-divider)] pb-5">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--sf-action)]">
              <span
                aria-hidden="true"
                className="inline-block h-[2px] w-6 bg-[var(--sf-action)]"
              />
              <span>{copy.eyebrow}</span>
            </div>
            <h1 className="text-2xl font-extrabold text-[var(--sf-text)] sm:text-3xl">
              {copy.title}
            </h1>
            <p className="max-w-[58ch] text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-base">
              {copy.subtitle}
            </p>
          </div>

          <InlineAlert
            tone="info"
            title={copy.trialTitle}
            description={copy.trialBody}
          />

          {isReviewMode ? (
            <InlineAlert
              tone="warning"
              title={copy.reviewNoticeTitle}
              description={copy.reviewNoticeBody}
            />
          ) : null}
        </div>

        <VenueApplicationForm locale={lang} isReviewMode={isReviewMode} />
      </div>
    </PublicSiteShell>
  );
}
