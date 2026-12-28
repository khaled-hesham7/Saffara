import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/data/identity/get-current-user";
import { PublicSiteShell } from "@/features/discovery/components/PublicSiteShell";
import { AuthSplitShell } from "@/features/identity/components/AuthSplitShell";
import { RegisterPlayerForm } from "@/features/identity/components/RegisterPlayerForm";
import { getAuthCopy } from "@/features/identity/copy";
import { isAuthFixtureBundleEnabled } from "@/features/identity/review/AuthFixtureProvider.enabled";
import {
  resolvePostAuthDestination,
  sanitizeReturnTo,
} from "@/features/identity/routing";
import { toClientIdentitySummary } from "@/features/identity/types";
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
  const isReviewMode = isAuthFixtureBundleEnabled() && isReviewSurfaceEnabled();
  const userState = await getCurrentUser();

  const initialSignedIn =
    userState.status === "authenticated"
      ? {
          identity: toClientIdentitySummary(userState.identity),
          destination: resolvePostAuthDestination(userState.identity, lang, safeReturnTo),
        }
      : null;

  return (
    <PublicSiteShell
      locale={lang}
      activeRoute="register"
      switchLabel={dict.common.switchLanguageLabel}
      showReviewBanner={isReviewMode}
      isAuthenticated={userState.status === "authenticated"}
    >
      <AuthSplitShell locale={lang} mode="register">
        <RegisterPlayerForm
          locale={lang}
          returnTo={safeReturnTo}
          isReviewMode={isReviewMode}
          embedded
          initialSignedIn={initialSignedIn}
        />
      </AuthSplitShell>
    </PublicSiteShell>
  );
}