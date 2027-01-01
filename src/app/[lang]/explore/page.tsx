import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getServerTodayIsoDate } from "@/features/discovery/adapters/validators";
import type { ExplorePitchesQueryInput } from "@/features/discovery/adapters/types";
import { ExploreClient } from "@/features/discovery/components/ExploreClient";
import { PublicSiteShell } from "@/features/discovery/components/PublicSiteShell";
import { getDiscoveryCopy } from "@/features/discovery/copy";
import { getExploreVenues } from "@/data/discovery/get-explore-venues";
import { getCurrentUser } from "@/data/identity/get-current-user";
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
  const copy = getDiscoveryCopy(lang);
  return {
    title: copy.s02MetaTitle,
    description: copy.s02MetaDesc,
    // Exclude dynamic filtered search URLs from indexing per architecture doc 08
    robots: { index: false, follow: true },
  };
}

function readSingle(
  raw: string | string[] | undefined
): string | undefined {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  return undefined;
}

export default async function ExplorePage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { lang: rawLang } = await params;
  const lang = normalizeLocale(rawLang);
  if (!lang) {
    notFound();
  }

  const sp = await searchParams;
  const isIndoorRaw = readSingle(sp.is_indoor);
  const initialFilters: ExplorePitchesQueryInput = {
    search: readSingle(sp.search),
    city: readSingle(sp.city),
    sportType: readSingle(sp.sport_type),
    courtSize: readSingle(sp.court_size),
    surfaceType: readSingle(sp.surface_type),
    isIndoor:
      isIndoorRaw === "1" || isIndoorRaw === "true"
        ? true
        : isIndoorRaw === "0" || isIndoorRaw === "false"
        ? false
        : undefined,
    maxPrice: readSingle(sp.max_price),
    date: readSingle(sp.date),
    time: readSingle(sp.time),
    timeFrom: readSingle(sp.time_from),
    timeTo: readSingle(sp.time_to),
    sort: readSingle(sp.sort),
    page: readSingle(sp.page) ? Number(readSingle(sp.page)) : 1,
    perPage: readSingle(sp.per_page) ? Number(readSingle(sp.per_page)) : 15,
  };

  const todayIsoDate = getServerTodayIsoDate();
  const [outcome, userState] = await Promise.all([
    getExploreVenues(initialFilters),
    getCurrentUser(),
  ]);
  const dict = getDictionary(lang);

  return (
    <PublicSiteShell
      locale={lang}
      activeRoute="explore"
      switchLabel={dict.common.switchLanguageLabel}
      showReviewBanner={outcome.source === "review_fixture"}
      isAuthenticated={userState.status === "authenticated"}
      isActivePlayer={
        userState.status === "authenticated" &&
        userState.identity.role === "player" &&
        userState.identity.status === "active"
      }
      userName={userState.status === "authenticated" ? userState.identity.name : null}
      {...getApprovedPublicChannels()}
    >
      <ExploreClient
        locale={lang}
        initialFilters={initialFilters}
        initialResult={outcome.ok ? outcome.data : null}
        initialError={
          !outcome.ok && outcome.source !== "unconfigured"
            ? outcome.error.message
            : null
        }
        initialSource={outcome.source}
        todayIsoDate={todayIsoDate}
      />
    </PublicSiteShell>
  );
}
