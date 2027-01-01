import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/suffara";
import { listPlayerBookings } from "@/data/checkout/list-player-bookings";
import { getPitchDetail } from "@/data/discovery/get-pitch-detail";
import { getCurrentUser } from "@/data/identity/get-current-user";
import {
  buildBookingsListHref,
  parseBookingsPageParam,
  type BookingPitchSchedule,
} from "@/features/checkout/booking-dates";
import { getBookingsListCopy } from "@/features/checkout/bookings-list-copy";
import { MyBookingsClient } from "@/features/checkout/components/MyBookingsClient";
import { PublicSiteShell } from "@/features/discovery/components/PublicSiteShell";
import { localizePath } from "@/features/discovery/utils";
import { buildAuthHref } from "@/features/identity/routing";
import { normalizeLocale, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { getApprovedPublicChannels } from "@/lib/public-support";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const { lang: rawLang } = await params;
  const lang = normalizeLocale(rawLang);
  if (!lang) return { robots: { index: false, follow: false } };
  const copy = getBookingsListCopy(lang);
  return {
    title: copy.metaTitle,
    description: copy.metaDescription,
    robots: { index: false, follow: false },
  };
}

export default async function MyBookingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { lang: rawLang } = await params;
  const lang: Locale | null = normalizeLocale(rawLang);
  if (!lang) {
    notFound();
  }

  const sp = await searchParams;
  const pageParam = parseBookingsPageParam(sp.page);
  const copy = getBookingsListCopy(lang);
  const dict = getDictionary(lang);
  const publicChannels = getApprovedPublicChannels();

  const userState = await getCurrentUser();
  const isAuthenticated = userState.status === "authenticated";
  const isActivePlayer =
    isAuthenticated &&
    userState.identity.role === "player" &&
    userState.identity.status === "active";
  const userName = isAuthenticated ? userState.identity.name : null;

  const shellProps = {
    locale: lang,
    activeRoute: "bookings" as const,
    switchLabel: dict.common.switchLanguageLabel,
    isAuthenticated,
    isActivePlayer,
    userName,
    ...publicChannels,
  };

  if (!pageParam.valid) {
    return (
      <PublicSiteShell {...shellProps}>
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[36rem] rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-8 text-center">
            <EmptyState
              title={copy.invalidPageTitle}
              description={copy.invalidPageBody}
            />
            <Link
              href={buildBookingsListHref(lang, 1)}
              className="mt-5 inline-flex min-h-[42px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-5 text-sm font-bold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
            >
              {copy.goToPageOneCta}
            </Link>
          </div>
        </div>
      </PublicSiteShell>
    );
  }

  const outcome = await listPlayerBookings({
    page: pageParam.page,
    perPage: 15,
  });

  if (!outcome.ok) {
    const code = outcome.error.code;
    const isUnauth = code === "unauthorized";
    const isForbidden = code === "forbidden";
    const isRateLimited = code === "rate_limited";
    const isOffline = code === "network_error";
    const returnHref = buildBookingsListHref(lang, pageParam.page);

    return (
      <PublicSiteShell {...shellProps}>
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[36rem] rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-8 text-center">
            <EmptyState
              title={
                isUnauth
                  ? copy.unauthorizedTitle
                  : isForbidden
                  ? copy.forbiddenTitle
                  : isRateLimited
                  ? copy.rateLimitedTitle
                  : isOffline
                  ? copy.offlineTitle
                  : copy.unavailableTitle
              }
              description={
                isUnauth
                  ? copy.unauthorizedBody
                  : isForbidden
                  ? copy.forbiddenBody
                  : isRateLimited
                  ? copy.rateLimitedBody
                  : isOffline
                  ? copy.offlineBody
                  : copy.unavailableBody
              }
            />
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              {isUnauth ? (
                <Link
                  href={buildAuthHref(lang, "login", returnHref)}
                  className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-5 text-sm font-bold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
                >
                  {copy.signInCta}
                </Link>
              ) : !isForbidden ? (
                <Link
                  href={returnHref}
                  className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-5 text-sm font-bold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
                >
                  {copy.retryCta}
                </Link>
              ) : null}
              <Link
                href={localizePath(lang, "/explore")}
                className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-5 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
              >
                {copy.exploreCta}
              </Link>
            </div>
          </div>
        </div>
      </PublicSiteShell>
    );
  }

  // Dedupe A43 pitch-hour lookups per distinct pitch ID (never one request per row; never blocks list).
  const distinctPitchIds = Array.from(
    new Set(outcome.data.items.map((item) => item.pitch.id))
  );
  const pitchSchedules: Record<string, BookingPitchSchedule> = {};
  if (distinctPitchIds.length > 0) {
    const settled = await Promise.allSettled(
      distinctPitchIds.map(async (id) => ({
        id,
        res: await getPitchDetail(String(id)),
      }))
    );
    for (const entry of settled) {
      if (entry.status === "fulfilled" && entry.value.res.ok) {
        pitchSchedules[String(entry.value.id)] = {
          openingTime: entry.value.res.data.openingTime,
          closingTime: entry.value.res.data.closingTime,
        };
      }
    }
  }

  return (
    <PublicSiteShell {...shellProps}>
      <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <MyBookingsClient
          key={`${lang}-${pageParam.page}`}
          locale={lang}
          requestedPage={pageParam.page}
          initialPage={outcome.data}
          pitchSchedules={pitchSchedules}
        />
      </div>
    </PublicSiteShell>
  );
}
