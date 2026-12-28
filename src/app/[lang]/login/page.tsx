import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/data/identity/get-current-user";
import { getRestrictedCheckoutState } from "@/data/identity/get-restricted-checkout";
import { PublicSiteShell } from "@/features/discovery/components/PublicSiteShell";
import { AuthSplitShell } from "@/features/identity/components/AuthSplitShell";
import { LoginForm } from "@/features/identity/components/LoginForm";
import { getAuthCopy } from "@/features/identity/copy";
import { isAuthFixtureBundleEnabled } from "@/features/identity/review/AuthFixtureProvider.enabled";
import {
  resolvePostAuthDestination,
  sanitizeReturnTo,
} from "@/features/identity/routing";
import {
  toClientIdentitySummary,
  type ClientIdentitySummary,
  type PostAuthDestination,
} from "@/features/identity/types";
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
    title: copy.loginMetaTitle,
    description: copy.loginMetaDesc,
    robots: { index: false, follow: false },
  };
}

export default async function LoginPage({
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
  const copy = getAuthCopy(lang);
  const isReviewMode = isAuthFixtureBundleEnabled() && isReviewSurfaceEnabled();
  const userState = await getCurrentUser();

  let initialSignedIn: {
    readonly identity: ClientIdentitySummary;
    readonly destination: PostAuthDestination;
  } | null = null;
  let initialExpired = userState.status === "expired";
  let initialInvalidReason = userState.status === "invalid" ? userState.reason : null;
  let initialNotice: { readonly tone: "warning" | "info"; readonly title: string; readonly body: string } | null = null;

  if (userState.status === "authenticated") {
    initialSignedIn = {
      identity: toClientIdentitySummary(userState.identity),
      destination: resolvePostAuthDestination(userState.identity, lang, safeReturnTo),
    };
  } else if (userState.status === "restricted_checkout") {
    // Dedicated uncached A06 path — never promotes checkout to full account or exposes billing amounts!
    const checkout = await getRestrictedCheckoutState();
    if (checkout.status === "restricted") {
      initialSignedIn = {
        identity: {
          id: 0,
          name: null,
          role: "tenant_owner",
          tenantName: checkout.tenantName,
          tenantStatus: checkout.billingStatus,
          isBillingRestricted: true,
        },
        destination: {
          kind: "restricted_subscription_checkout",
          billingStatus: checkout.billingStatus,
          identityVerified: false,
        },
      };
    } else if (checkout.status === "activation_required") {
      initialNotice = {
        tone: "info",
        title: copy.restrictedActivatedTitle,
        body: copy.restrictedActivatedBody,
      };
    } else if (checkout.status === "expired") {
      initialExpired = true;
    } else if (checkout.status === "unavailable") {
      initialInvalidReason = null;
      initialNotice = {
        tone: "warning",
        title: copy.restrictedUnavailableTitle,
        body: copy.restrictedUnavailableBody,
      };
    }
  }

  return (
    <PublicSiteShell
      locale={lang}
      activeRoute="login"
      switchLabel={dict.common.switchLanguageLabel}
      showReviewBanner={isReviewMode}
      // Strictly FALSE for restricted_checkout sessions!
      isAuthenticated={userState.status === "authenticated"}
    >
      <AuthSplitShell locale={lang} mode="login">
        <LoginForm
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
    </PublicSiteShell>
  );
}
