import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDiscoveryCopy } from "@/features/discovery/copy";
import { AuthSplitShell } from "@/features/identity/components/AuthSplitShell";
import { RegisterPlayerForm } from "@/features/identity/components/RegisterPlayerForm";
import { getAuthCopy } from "@/features/identity/copy";
import { isAuthFixtureBundleEnabled } from "@/features/identity/review/AuthFixtureProvider.enabled";
import { sanitizeReturnTo } from "@/features/identity/routing";
import { resolveAuthPageSessionState } from "@/features/identity/server-session-view";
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
  const copy = getAuthCopy(lang);
  return {
    title: copy.registerMetaTitle,
    description: copy.registerMetaDesc,
    robots: { index: false, follow: false },
  };
}

export default async function RegisterPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { lang: rawLang } = await params;
  const lang = normalizeLocale(rawLang);
  if (!lang) notFound();

  const sp = await searchParams;
  const rawReturnTo = Array.isArray(sp.return_to) ? sp.return_to[0] : sp.return_to;
  const safeReturnTo = sanitizeReturnTo(rawReturnTo, lang);

  const dict = getDictionary(lang);
  const discoveryCopy = getDiscoveryCopy(lang);
  const isReviewMode = isAuthFixtureBundleEnabled() && isReviewSurfaceEnabled();
  const { initialSignedIn, initialExpired, initialInvalidReason, initialNotice } =
    await resolveAuthPageSessionState(lang, safeReturnTo);

  return (
    <AuthSplitShell
      locale={lang}
      mode="register"
      switchLanguageLabel={dict.common.switchLanguageLabel}
      showReviewBanner={isReviewMode}
      reviewBannerTitle={discoveryCopy.reviewBannerTitle}
      reviewBannerBody={discoveryCopy.reviewBannerBody}
    >
      <RegisterPlayerForm
        locale={lang}
        returnTo={safeReturnTo}
        isReviewMode={isReviewMode}
        embedded
        initialExpired={initialExpired}
        initialInvalidReason={initialInvalidReason}
        initialNotice={initialNotice}
        initialSignedIn={initialSignedIn}
      />
    </AuthSplitShell>
  );
}