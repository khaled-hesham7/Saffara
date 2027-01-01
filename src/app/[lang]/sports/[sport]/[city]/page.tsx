import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState, InlineAlert, WhistleMark } from "@/components/suffara";
import { MixedTitle } from "@/features/discovery/components/MixedTitle";
import { PublicSiteShell } from "@/features/discovery/components/PublicSiteShell";
import { getS03Copy, resolveS03Combination } from "@/features/discovery/s03-catalog";
import { getCuratedScopeExploreVenues } from "@/data/discovery/get-explore-venues";
import { getCurrentUser } from "@/data/identity/get-current-user";
import {
  buildExploreHref,
  formatCityLabel,
  formatCourtSizeLabel,
  formatSportLabel,
  formatSurfaceLabel,
  localizePath,
} from "@/features/discovery/utils";
import { normalizeLocale } from "@/i18n/config";
import { getApprovedPublicChannels } from "@/lib/public-support";
import { getDictionary } from "@/i18n/get-dictionary";
import { formatCurrency, formatNumber } from "@/lib/format";

export const dynamic = "force-dynamic";

function parsePositivePage(raw: string | string[] | undefined): number {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!/^[1-9]\d*$/.test(s)) return 1;
  return Number(s);
}

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string; sport: string; city: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const { lang: rawLang, sport, city } = await params;
  const lang = normalizeLocale(rawLang);
  const combo = resolveS03Combination(sport, city);
  if (!lang || !combo) {
    return { robots: { index: false, follow: false } };
  }

  const sp = await searchParams;
  const page = parsePositivePage(sp.page);
  const copy = getS03Copy(combo, lang);
  const [outcome] = await Promise.all([
    getCuratedScopeExploreVenues(
      combo.sport.apiValue,
      combo.city.apiValue,
      page,
      15
    ),
  ]);

  // Index ONLY live verified inventory (never fixtures, empty results, or errors!)
  const isIndexable =
    outcome.ok &&
    outcome.source === "live" &&
    outcome.data.venues.length > 0 &&
    page === 1;

  const basePath = `/sports/${combo.sport.slug}/${combo.city.slug}`;
  return {
    title: copy.metaTitle,
    description: copy.metaDesc,
    alternates: {
      canonical: localizePath(lang, basePath),
      languages: {
        ar: localizePath("ar", basePath),
        en: localizePath("en", basePath),
      },
    },
    robots: isIndexable
      ? { index: true, follow: true }
      : { index: false, follow: false },
  };
}

function formatRate(
  value: number | null | undefined,
  locale: "ar" | "en",
  freeLabel: string,
  unavailable: string
): string {
  if (value === null || value === undefined) return unavailable;
  if (value === 0) return freeLabel;
  return formatCurrency(value, locale, "EGP");
}

export default async function SportCityDiscoveryPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string; sport: string; city: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { lang: rawLang, sport, city } = await params;
  const lang = normalizeLocale(rawLang);
  const combo = resolveS03Combination(sport, city);

  // Unknown or unsupported sport/city slugs -> genuine HTTP 404 (never fabricated landing pages)
  if (!lang || !combo) {
    notFound();
  }

  const sp = await searchParams;
  const page = parsePositivePage(sp.page);
  const dict = getDictionary(lang);
  const copy = getS03Copy(combo, lang);

  const [outcome, userState] = await Promise.all([
    getCuratedScopeExploreVenues(
      combo.sport.apiValue,
      combo.city.apiValue,
      page,
      15
    ),
    getCurrentUser(),
  ]);

  const refineHref = buildExploreHref(lang, {
    sportType: combo.sport.apiValue,
    city: combo.city.apiValue,
  });
  const currentPath = localizePath(
    lang,
    `/sports/${combo.sport.slug}/${combo.city.slug}${page > 1 ? `?page=${page}` : ""}`
  );
  const showReviewBanner = outcome.source === "review_fixture";

  return (
    <PublicSiteShell
      locale={lang}
      activeRoute="explore"
      switchLabel={dict.common.switchLanguageLabel}
      showReviewBanner={showReviewBanner}
      isAuthenticated={userState.status === "authenticated"}
      isActivePlayer={
        userState.status === "authenticated" &&
        userState.identity.role === "player" &&
        userState.identity.status === "active"
      }
      userName={userState.status === "authenticated" ? userState.identity.name : null}
      {...getApprovedPublicChannels()}
    >
      <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-6 sm:px-6 sm:py-8 lg:px-8 space-y-6">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="text-xs font-medium text-[var(--sf-text-secondary)]">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li>
              <Link href={localizePath(lang, "/")} className="hover:text-[var(--sf-action)] hover:underline">
                {copy.breadcrumbHome}
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link href={localizePath(lang, "/explore")} className="hover:text-[var(--sf-action)] hover:underline">
                {copy.breadcrumbExplore}
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li className="font-semibold text-[var(--sf-text)]">
              {combo.sport.labels[lang]} · {combo.city.labels[lang]}
            </li>
          </ol>
        </nav>

        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--sf-divider)] pb-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--sf-action)]">
              <span
                aria-hidden="true"
                className="inline-block h-[2px] w-6 bg-[var(--sf-action)]"
              />
              <span>
                {combo.sport.labels[lang]} · {combo.city.labels[lang]}
              </span>
            </div>
            <h1 className="text-2xl font-extrabold text-[var(--sf-text)] sm:text-3xl">
              {copy.heading}
            </h1>
            <p className="max-w-[58ch] text-sm leading-relaxed text-[var(--sf-text-secondary)]">
              {copy.subtitle}
            </p>
          </div>

          <Link
            href={refineHref}
            className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-4 text-sm font-semibold text-[var(--sf-text)] transition-colors hover:bg-[var(--sf-surface-selected)]"
          >
            {copy.refineInExplore}
          </Link>
        </header>

        {/* Distinct states: unconfigured vs upstream failure vs empty vs verified venues */}
        {!outcome.ok ? (
          <div className="rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6">
            <InlineAlert
              tone={outcome.source === "unconfigured" ? "info" : "danger"}
              title={
                outcome.source === "unconfigured"
                  ? copy.unconfiguredTitle
                  : copy.errorTitle
              }
              description={
                outcome.source === "unconfigured"
                  ? copy.unconfiguredBody
                  : copy.errorBody
              }
            />
            <div className="mt-4">
              <Link
                href={refineHref}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-5 text-sm font-semibold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
              >
                {copy.refineInExplore}
              </Link>
            </div>
          </div>
        ) : outcome.data.venues.length === 0 ? (
          <div className="rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-8">
            <EmptyState title={copy.emptyTitle} description={copy.emptyBody} />
            <div className="mt-5 text-center">
              <Link
                href={localizePath(lang, "/explore")}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-5 text-sm font-semibold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
              >
                {copy.browseAll}
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {outcome.data.venues.map((venue) => (
              <article
                key={venue.id}
                className="overflow-hidden rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--sf-divider)] px-4 py-3.5 sm:px-6 sm:py-4">
                  <div className="min-w-0 space-y-0.5">
                    <h2 className="text-base font-extrabold text-[var(--sf-text)] sm:text-lg">
                      <MixedTitle text={venue.name} />
                    </h2>
                    <p className="text-xs text-[var(--sf-text-secondary)]">
                      <span>{formatCityLabel(venue.city, lang)}</span>
                      {venue.address ? (
                        <>
                          {" · "}
                          <bdi dir="auto">{venue.address}</bdi>
                        </>
                      ) : null}
                    </p>
                  </div>
                  <div className="shrink-0 text-start sm:text-end">
                    <span className="block text-[11px] font-medium text-[var(--sf-text-secondary)]">
                      {copy.startingFrom}
                    </span>
                    <span className="sf-bidi-isolate sf-tabular text-base font-extrabold text-[var(--sf-action)]">
                      {formatRate(venue.startingPrice, lang, copy.freeLabel, copy.unavailableLabel)}
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-[var(--sf-divider)]">
                  {venue.pitches.map((pitch) => {
                    const detailHref = localizePath(
                      lang,
                      `/pitches/${pitch.id}?return_to=${encodeURIComponent(currentPath)}`
                    );
                    return (
                      <div
                        key={pitch.id}
                        className="grid grid-cols-1 gap-3.5 px-4 py-4 sm:grid-cols-[minmax(8.5rem,22%)_minmax(0,1fr)_auto] sm:items-center sm:gap-5 sm:px-6"
                      >
                        <Link
                          href={detailHref}
                          tabIndex={-1}
                          aria-hidden="true"
                          className="relative block aspect-[16/9] w-full overflow-hidden rounded-[var(--sf-radius-control)] bg-[var(--sf-surface-selected)] sm:aspect-[4/3]"
                        >
                          {pitch.primaryImageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={pitch.primaryImageUrl}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full flex-col items-center justify-center gap-1 px-2 text-center text-[var(--sf-action)]">
                              <WhistleMark className="h-7 w-7 opacity-75" />
                              <span className="text-[11px] font-semibold">
                                {formatSportLabel(pitch.sportType, lang)}
                              </span>
                            </div>
                          )}
                        </Link>

                        <div className="min-w-0 space-y-1.5">
                          <h3 className="text-[15px] font-bold text-[var(--sf-text)] sm:text-base">
                            <Link href={detailHref} className="hover:text-[var(--sf-action)] hover:underline">
                              <MixedTitle text={pitch.name} />
                            </Link>
                          </h3>
                          <p className="text-xs text-[var(--sf-text-secondary)]">
                            {[
                              formatCourtSizeLabel(pitch.courtSize, lang),
                              formatSurfaceLabel(pitch.surfaceType, lang),
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                          <dl className="inline-grid grid-cols-[auto_auto] gap-x-6 pt-0.5 text-xs">
                            <div>
                              <dt className="text-[11px] text-[var(--sf-text-secondary)]">{copy.dayRate}</dt>
                              <dd className="sf-bidi-isolate sf-tabular text-sm font-bold text-[var(--sf-text)]">
                                {formatRate(pitch.onlineDayPrice, lang, copy.freeLabel, copy.unavailableLabel)}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-[11px] text-[var(--sf-text-secondary)]">{copy.nightRate}</dt>
                              <dd className="sf-bidi-isolate sf-tabular text-sm font-bold text-[var(--sf-text)]">
                                {formatRate(pitch.onlineNightPrice, lang, copy.freeLabel, copy.unavailableLabel)}
                              </dd>
                            </div>
                          </dl>
                        </div>

                        <Link
                          href={detailHref}
                          className="sf-touch-target inline-flex w-full items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-5 text-sm font-bold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)] sm:w-auto sm:whitespace-nowrap"
                        >
                          {copy.viewPitch}
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </article>
            ))}

            {outcome.data.pagination.lastPage > 1 ? (
              <nav
                aria-label="Pagination"
                className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] px-4 py-3"
              >
                {page > 1 ? (
                  <Link
                    href={localizePath(lang, `/sports/${combo.sport.slug}/${combo.city.slug}?page=${page - 1}`)}
                    className="inline-flex min-h-[44px] items-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] px-4 text-sm font-semibold text-[var(--sf-text)]"
                  >
                    {copy.prevPage}
                  </Link>
                ) : (
                  <span />
                )}
                <span className="sf-tabular text-sm font-semibold text-[var(--sf-text)]">
                  {copy.pageIndicator
                    .replace("{current}", formatNumber(outcome.data.pagination.currentPage, lang))
                    .replace("{last}", formatNumber(outcome.data.pagination.lastPage, lang))}
                </span>
                {page < outcome.data.pagination.lastPage ? (
                  <Link
                    href={localizePath(lang, `/sports/${combo.sport.slug}/${combo.city.slug}?page=${page + 1}`)}
                    className="inline-flex min-h-[44px] items-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] px-4 text-sm font-semibold text-[var(--sf-text)]"
                  >
                    {copy.nextPage}
                  </Link>
                ) : (
                  <span />
                )}
              </nav>
            ) : null}
          </div>
        )}
      </div>
    </PublicSiteShell>
  );
}
