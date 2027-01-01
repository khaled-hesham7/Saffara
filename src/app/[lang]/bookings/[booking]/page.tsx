import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/suffara";
import { getPlayerBooking } from "@/data/checkout/get-player-booking";
import { getPitchDetail } from "@/data/discovery/get-pitch-detail";
import { getCurrentUser } from "@/data/identity/get-current-user";
import {
  buildBookingsListHref,
  parseBookingsPageParam,
} from "@/features/checkout/booking-dates";
import { getCheckoutCopy } from "@/features/checkout/checkout-copy";
import { BookingStatusClient } from "@/features/checkout/components/BookingStatusClient";
import { getVerifiedTransferRecipientsForBooking } from "@/features/checkout/transfer-recipients";
import { PublicSiteShell } from "@/features/discovery/components/PublicSiteShell";
import { localizePath } from "@/features/discovery/utils";
import { buildAuthHref } from "@/features/identity/routing";
import { normalizeLocale, type Locale } from "@/i18n/config";
import { getDictionary } from "@/i18n/get-dictionary";
import { getApprovedPublicChannels } from "@/lib/public-support";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

const POSITIVE_INT_RE = /^[1-9]\d*$/;

export default async function BookingStatusPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string; booking: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { lang: rawLang, booking: rawBooking } = await params;
  const lang: Locale | null = normalizeLocale(rawLang);
  if (!lang) {
    notFound();
  }

  const sp = await searchParams;
  const priceMismatchNotice = sp.notice === "price_mismatch";
  const fromPageParam = parseBookingsPageParam(sp.from_page);
  const backToListHref = buildBookingsListHref(
    lang,
    fromPageParam.valid ? fromPageParam.page : 1
  );
  const copy = getCheckoutCopy(lang);
  const dict = getDictionary(lang);
  const publicChannels = getApprovedPublicChannels();

  const userState = await getCurrentUser();
  const isAuthenticated = userState.status === "authenticated";
  const isActivePlayer =
    isAuthenticated &&
    userState.identity.role === "player" &&
    userState.identity.status === "active";
  const userName = isAuthenticated ? userState.identity.name : null;

  const trimmed = rawBooking.trim();
  const bookingId = POSITIVE_INT_RE.test(trimmed) ? Number(trimmed) : NaN;
  if (!Number.isSafeInteger(bookingId) || bookingId <= 0) {
    return (
      <PublicSiteShell
        locale={lang}
        activeRoute="bookings"
        switchLabel={dict.common.switchLanguageLabel}
        isAuthenticated={isAuthenticated}
        isActivePlayer={isActivePlayer}
        userName={userName}
        {...publicChannels}
      >
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[36rem] rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-8 text-center">
            <EmptyState
              title={copy.statusNotFoundTitle}
              description={copy.statusNotFoundBody}
            />
            <Link
              href={localizePath(lang, "/explore")}
              className="mt-5 inline-flex min-h-[42px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-5 text-sm font-bold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
            >
              {copy.browsePitchesCta}
            </Link>
          </div>
        </div>
      </PublicSiteShell>
    );
  }

  const outcome = await getPlayerBooking(bookingId);

  if (!outcome.ok) {
    const isUnauth = outcome.error.code === "unauthorized";
    const isForbidden = outcome.error.code === "forbidden";
    const isNotFound = outcome.error.code === "not_found";
    // P4a-C: Preserve only validated from_page (>1) and recognized informational price_mismatch notice
    const returnParams = new URLSearchParams();
    if (fromPageParam.valid && fromPageParam.page > 1) {
      returnParams.set("from_page", String(fromPageParam.page));
    }
    if (priceMismatchNotice) {
      returnParams.set("notice", "price_mismatch");
    }
    const baseDetailPath = localizePath(lang, `/bookings/${bookingId}`);
    const returnQuery = returnParams.toString();
    const returnPath = returnQuery ? `${baseDetailPath}?${returnQuery}` : baseDetailPath;

    return (
      <PublicSiteShell
        locale={lang}
        activeRoute="bookings"
        switchLabel={dict.common.switchLanguageLabel}
        isAuthenticated={isAuthenticated}
        isActivePlayer={isActivePlayer}
        userName={userName}
        {...publicChannels}
      >
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-12 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[36rem] rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-8 text-center">
            <EmptyState
              title={
                isUnauth
                  ? copy.statusUnauthorizedTitle
                  : isForbidden
                  ? copy.statusForbiddenTitle
                  : isNotFound
                  ? copy.statusNotFoundTitle
                  : copy.statusErrorTitle
              }
              description={
                isUnauth
                  ? copy.statusUnauthorizedBody
                  : isForbidden
                  ? copy.statusForbiddenBody
                  : isNotFound
                  ? copy.statusNotFoundBody
                  : copy.statusErrorBody
              }
            />
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              {isUnauth ? (
                <Link
                  href={buildAuthHref(lang, "login", returnPath)}
                  className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-5 text-sm font-bold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
                >
                  {copy.signInCta}
                </Link>
              ) : null}
              <Link
                href={localizePath(lang, "/explore")}
                className="inline-flex min-h-[42px] items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-5 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
              >
                {copy.browsePitchesCta}
              </Link>
            </div>
          </div>
        </div>
      </PublicSiteShell>
    );
  }

  // Fetch verified pitch hours (A43) so standalone post-midnight holds resolve under D29
  const pitchRes = await getPitchDetail(String(outcome.data.pitch.id));
  const pitchSchedule = pitchRes.ok
    ? {
        openingTime: pitchRes.data.openingTime,
        closingTime: pitchRes.data.closingTime,
      }
    : null;

  // Authoritative verified transfer recipients (intentionally empty at Laravel 1f2f1b3)
  const verifiedRecipients = getVerifiedTransferRecipientsForBooking(outcome.data);

  return (
    <PublicSiteShell
      locale={lang}
      activeRoute="bookings"
      switchLabel={dict.common.switchLanguageLabel}
      isAuthenticated={isAuthenticated}
      isActivePlayer={isActivePlayer}
      userName={userName}
      {...publicChannels}
    >
      <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
        <BookingStatusClient
          key={outcome.data.id}
          locale={lang}
          initialBooking={outcome.data}
          priceMismatchNotice={priceMismatchNotice}
          pitchSchedule={pitchSchedule}
          backToListHref={backToListHref}
          verifiedRecipients={verifiedRecipients}
          initialNowMs={outcome.serverNowMs}
        />
      </div>
    </PublicSiteShell>
  );
}
