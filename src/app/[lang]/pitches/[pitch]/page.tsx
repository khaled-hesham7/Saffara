import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/suffara";
import { getServerTodayIsoDate } from "@/features/discovery/adapters/validators";
import { PitchDetailClient } from "@/features/discovery/components/PitchDetailClient";
import { PublicSiteShell } from "@/features/discovery/components/PublicSiteShell";
import { getDiscoveryCopy } from "@/features/discovery/copy";
import {
  readPitchAvailableSlots,
  readPitchDetail,
} from "@/features/discovery/server/discovery-service";
import { addDaysIso, localizePath } from "@/features/discovery/utils";
import { normalizeLocale } from "@/i18n/config";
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
  const detail = await readPitchDetail(pitch);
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
  const maxDate = addDaysIso(todayIsoDate, 60);

  const requestedDate = typeof sp.date === "string" ? sp.date.trim() : "";
  const selectedDate =
    requestedDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) &&
    requestedDate >= todayIsoDate &&
    requestedDate <= maxDate
      ? requestedDate
      : todayIsoDate;

  const detailOutcome = await readPitchDetail(pitch);

  if (!detailOutcome.ok) {
    return (
      <PublicSiteShell
        locale={lang}
        activeRoute="pitch"
        switchLabel={dict.common.switchLanguageLabel}
        showReviewBanner={detailOutcome.source === "review_fixture"}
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
                href={localizePath(lang, "/explore")}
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

  // Single initial read ONLY for the chosen operating date — zero speculative prefetch!
  const slotsOutcome = await readPitchAvailableSlots(detailOutcome.data.id, {
    date: selectedDate,
    openingTime: detailOutcome.data.openingTime,
    closingTime: detailOutcome.data.closingTime,
  });

  return (
    <PublicSiteShell
      locale={lang}
      activeRoute="pitch"
      switchLabel={dict.common.switchLanguageLabel}
      showReviewBanner={detailOutcome.source === "review_fixture"}
    >
      <PitchDetailClient
        locale={lang}
        pitch={detailOutcome.data}
        initialDate={selectedDate}
        todayIsoDate={todayIsoDate}
        initialSlotsResult={slotsOutcome.ok ? slotsOutcome.data : null}
        initialSlotsError={!slotsOutcome.ok ? slotsOutcome.error.message : null}
        source={detailOutcome.source}
      />
    </PublicSiteShell>
  );
}
