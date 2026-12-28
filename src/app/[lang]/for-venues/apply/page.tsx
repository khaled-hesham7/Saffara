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
    >
      <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <div className="mx-auto max-w-[46rem] space-y-5 pb-6">
          <Link
            href={localizePath(lang, "/for-venues")}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-3.5 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
          >
            <span aria-hidden="true" className="rtl:rotate-180">
              ←
            </span>
            <span>{copy.backToForVenues}</span>
          </Link>

          <div className="space-y-2">
            <span className="inline-flex rounded-[var(--sf-radius-xs)] bg-[var(--sf-surface-selected)] px-2.5 py-1 text-xs font-bold text-[var(--sf-action)]">
              {copy.eyebrow}
            </span>
            <h1 className="text-2xl font-extrabold text-[var(--sf-text)] sm:text-3xl">
              {copy.title}
            </h1>
            <p className="max-w-[60ch] text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-base">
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
