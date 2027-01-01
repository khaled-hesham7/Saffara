import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/suffara";
import {
  getServerTodayIsoDate,
  validateAvailableSlotsQuery,
} from "@/features/discovery/adapters/validators";
import { PitchDetailClient } from "@/features/discovery/components/PitchDetailClient";
import { PublicSiteShell } from "@/features/discovery/components/PublicSiteShell";
import { getDiscoveryCopy } from "@/features/discovery/copy";
import { getPitchDetail } from "@/data/discovery/get-pitch-detail";
import { getCurrentUser } from "@/data/identity/get-current-user";
import { getPlayingDateAvailability } from "@/data/discovery/get-playing-date-availability";
import {
  localizePath,
  validateSafeExploreReturn,
} from "@/features/discovery/utils";
import { normalizeLocale } from "@/i18n/config";
import { getApprovedPublicChannels } from "@/lib/public-support";
import { getDictionary } from "@/i18n/get-dictionary";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string; pitch: string }>;
}): Promise<Metadata> {
  const { lang: rawLang, pitch } = await params;
  const lang = normalizeLocale(rawLang);
  if (!lang) return {};
  const copy = getDiscoveryCopy(lang);
  const detail = await getPitchDetail(pitch);
  if (!detail.ok) {
    return {
      title: copy.s04MissingPitchTitle,
      robots: { index: false, follow: false },
    };
  }
  return {
    title: `${detail.data.name} | ${copy.s04MetaSuffix}`,
    description: detail.data.description ?? copy.s01MetaDesc,
    robots:
      detail.source === "live"
        ? { index: true, follow: true }
        : { index: false, follow: false },
  };
}

export default async function PitchDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string; pitch: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { lang: rawLang, pitch } = await params;
  const lang = normalizeLocale(rawLang);
  if (!lang) {
    notFound();
  }

  const sp = await searchParams;
  const copy = getDiscoveryCopy(lang);
  const dict = getDictionary(lang);
  const todayIsoDate = getServerTodayIsoDate();

  const hasDateParam = typeof sp.date === "string" && sp.date.trim() !== "";
  const requestedDate = hasDateParam ? (sp.date as string).trim() : "";
  const dateValidation = hasDateParam
    ? validateAvailableSlotsQuery({ date: requestedDate }, todayIsoDate)
    : null;
  const hasInvalidDateParam = Boolean(hasDateParam && dateValidation && !dateValidation.ok);
  const selectedDate = hasDateParam && !hasInvalidDateParam ? requestedDate : todayIsoDate;

  const rawReturn = typeof sp.return_to === "string" ? sp.return_to : null;
  const returnToHref = validateSafeExploreReturn(rawReturn, lang);

  const [detailOutcome, userState] = await Promise.all([
    getPitchDetail(pitch),
    getCurrentUser(),
  ]);
  const isAuthenticated = userState.status === "authenticated";
  const isActivePlayer =
    isAuthenticated &&
    userState.identity.role === "player" &&
    userState.identity.status === "active";
  const userName = isAuthenticated ? userState.identity.name : null;
  const authRole: "guest" | "player" | "other" =
    userState.status === "authenticated"
      ? userState.identity.role === "player" && userState.identity.status === "active"
        ? "player"
        : "other"
      : userState.status === "restricted_checkout"
      ? "other"
      : "guest";
  const publicChannels = getApprovedPublicChannels();

  if (!detailOutcome.ok) {
    return (
      <PublicSiteShell
        locale={lang}
        activeRoute="pitch"
        switchLabel={dict.common.switchLanguageLabel}
        showReviewBanner={detailOutcome.source === "review_fixture"}
        isAuthenticated={isAuthenticated}
        isActivePlayer={isActivePlayer}
        userName={userName}
        {...publicChannels}
      >
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-14 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[36rem] rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-8 text-center">
            <EmptyState
              title={
                detailOutcome.source === "unconfigured"
                  ? copy.s02UnconfiguredTitle
                  : copy.s04MissingPitchTitle
              }
              description={
                detailOutcome.source === "unconfigured"
                  ? copy.s02UnconfiguredBody
                  : copy.s04MissingPitchBody
              }
            />
            <div className="mt-5">
              <Link
                href={returnToHref || localizePath(lang, "/explore")}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-5 text-sm font-semibold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
              >
                {copy.s04BackToExplore}
              </Link>
            </div>
          </div>
        </div>
      </PublicSiteShell>
    );
  }

  // A supplied invalid or out-of-range date performs ZERO A44 reads and keeps
  // the public page usable with localized guidance and general venue contact.
  if (hasInvalidDateParam) {
    return (
      <PublicSiteShell
        locale={lang}
        activeRoute="pitch"
        switchLabel={dict.common.switchLanguageLabel}
        showReviewBanner={detailOutcome.source === "review_fixture"}
        isAuthenticated={isAuthenticated}
        isActivePlayer={isActivePlayer}
        userName={userName}
        {...publicChannels}
      >
        <PitchDetailClient
          locale={lang}
          pitch={detailOutcome.data}
          initialDate={todayIsoDate}
          todayIsoDate={todayIsoDate}
          initialAvailability={null}
          initialSlotsResult={null}
          initialSlotsError={`${copy.s04InvalidDateTitle}: ${copy.s04InvalidDateBody}`}
          returnToHref={returnToHref}
          authRole={authRole}
          source={detailOutcome.source}
        />
      </PublicSiteShell>
    );
  }

  // Combine ONLY permitted operating days for the selected actual playing date (D29)
  const { payload, error } = await getPlayingDateAvailability(
    detailOutcome.data,
    selectedDate,
    {
      apiTodayUtcIso: todayIsoDate,
      sourceHint: detailOutcome.source,
    }
  );

  return (
    <PublicSiteShell
      locale={lang}
      activeRoute="pitch"
      switchLabel={dict.common.switchLanguageLabel}
      showReviewBanner={detailOutcome.source === "review_fixture"}
      isAuthenticated={isAuthenticated}
      isActivePlayer={isActivePlayer}
      userName={userName}
      {...publicChannels}
    >
      <PitchDetailClient
        locale={lang}
        pitch={detailOutcome.data}
        initialDate={selectedDate}
        todayIsoDate={todayIsoDate}
        initialAvailability={payload}
        initialSlotsResult={null}
        initialSlotsError={
          payload.coverageStatus === "unavailable" && error
            ? error.message
            : null
        }
        returnToHref={returnToHref}
        authRole={authRole}
        source={detailOutcome.source}
      />
    </PublicSiteShell>
  );
}
