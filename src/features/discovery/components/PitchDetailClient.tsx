"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { twMerge } from "tailwind-merge";
import {
  Button,
  CopyControl,
  EmptyState,
  ErrorState,
  InlineAlert,
  LoadingRegion,
  WhistleMark,
} from "@/components/suffara";
import { formatCurrency, formatDate, formatTime } from "@/lib/format";
import { createStaleResponseGuard } from "@/lib/results";
import type { Locale } from "@/i18n/config";
import type {
  PlayerAvailableSlotsResult,
  PlayerPitchDetail,
} from "../adapters/types";
import { fetchPlayingDateAvailabilityClient } from "../client/discovery-api";
import { getDiscoveryCopy } from "../copy";
import { MixedTitle } from "./MixedTitle";
import {
  assemblePlayingDateAvailability,
  isSlotSelectable,
  type PartialCoverageReason,
  type PlayingDateAvailabilityPayload,
  type ResolvedPlayingSlot,
  type SlotEligibility,
} from "../playing-date";
import {
  addDaysIso,
  formatAmenityLabel,
  formatCityLabel,
  formatCourtSizeLabel,
  formatSportLabel,
  formatSurfaceLabel,
  isDialablePhone,
  isValidIsoCalendarDate,
  localizePath,
  toTelHref,
  validateSafeExploreReturn,
} from "../utils";

export interface PitchDetailClientProps {
  locale: Locale;
  pitch: PlayerPitchDetail;
  initialDate: string;
  todayIsoDate: string;
  /** Preferred server-assembled actual playing-date payload (D29). */
  initialAvailability?: PlayingDateAvailabilityPayload | null;
  /** Optional single operating-day fallback for isolated unit tests. */
  initialSlotsResult?: PlayerAvailableSlotsResult | null;
  initialSlotsError: string | null;
  /** Validated return link preserving S02 filters & pagination (never coords or external URLs). */
  returnToHref?: string | null;
  /** Optional injectable clock (ISO string or Date factory) for deterministic elapsed checks. */
  nowIso?: string;
  source: "live" | "review_fixture" | "unconfigured";
}

type VerificationState = "idle" | "verifying" | "verified" | "failed";

function formatOnlineRate(
  value: number | null | undefined,
  locale: Locale,
  freeLabel: string,
  unavailable: string,
  currency: string = "EGP"
): string {
  if (value === null || value === undefined) {
    return unavailable;
  }
  if (value === 0) {
    return freeLabel;
  }
  return formatCurrency(value, locale, currency || "EGP");
}

function getDisabledReasonLabel(
  eligibility: SlotEligibility,
  copy: ReturnType<typeof getDiscoveryCopy>
): string | null {
  switch (eligibility) {
    case "elapsed":
      return copy.s04SlotDisabledElapsed;
    case "unresolved_date":
      return copy.s04SlotDisabledUnresolved;
    case "unverified_timezone":
      return copy.s04SlotDisabledUnverifiedTz;
    case "out_of_range":
      return copy.s04SlotDisabledOutOfRange;
    default:
      return null;
  }
}

function getPartialReasonText(
  reasons: readonly PartialCoverageReason[],
  copy: ReturnType<typeof getDiscoveryCopy>
): string {
  const messages: string[] = [];
  if (reasons.includes("selected_day_out_of_range")) {
    messages.push(copy.s04InvalidDateBody);
  }
  if (reasons.includes("prior_day_out_of_range")) {
    messages.push(copy.s04PartialPriorOutOfRange);
  }
  if (reasons.includes("prior_day_failed")) {
    messages.push(copy.s04PartialPriorFailed);
  }
  if (reasons.includes("current_day_failed")) {
    messages.push(copy.s04PartialCurrentFailed);
  }
  if (reasons.includes("ambiguous_operating_hours")) {
    messages.push(copy.s04PartialAmbiguousHours);
  }
  if (reasons.includes("unverified_timezone")) {
    messages.push(copy.s04PartialUnverifiedTz);
  }
  if (reasons.includes("unresolved_slot_dates")) {
    messages.push(copy.s04PartialUnresolvedDates);
  }
  return messages.join(" ");
}

export function PitchDetailClient({
  locale,
  pitch,
  initialDate,
  todayIsoDate,
  initialAvailability = null,
  initialSlotsResult = null,
  initialSlotsError,
  returnToHref,
  nowIso,
  source,
}: PitchDetailClientProps) {
  const copy = getDiscoveryCopy(locale);
  // Laravel 2eaaed5 BOOKABLE_DAYS = 60 inclusive => today through today + 59 days
  const maxDate = addDaysIso(todayIsoDate, 59);
  const safeBackHref = useMemo(
    () =>
      returnToHref
        ? validateSafeExploreReturn(returnToHref, locale)
        : localizePath(locale, "/explore"),
    [returnToHref, locale]
  );

  // Assemble strictly filtered playing-date view when caller passes single operating-day fixture
  const computedInitialAvailability = useMemo<PlayingDateAvailabilityPayload | null>(() => {
    if (initialAvailability) {
      return initialAvailability;
    }
    if (!initialSlotsResult) {
      return null;
    }
    const baseClock = nowIso ? () => new Date(nowIso) : () => new Date(`${todayIsoDate}T00:00:00Z`);
    const effectiveTz = pitch.venueTimeZone ?? "Africa/Cairo";
    const hasUnresolvedInInput = initialSlotsResult.slots.some(
      (s) => s.actualDate === null || s.unresolvedDateReason !== null
    );
    if (hasUnresolvedInInput) {
      // Preserve unresolved entries as explicitly disabled rows so probes/users see why they cannot be selected
      const mapped: ResolvedPlayingSlot[] = initialSlotsResult.slots.map((s) => ({
        ...s,
        endActualDate: null,
        endsOnNextCalendarDay: false,
        eligibility: "unresolved_date",
      }));
      return {
        playingDate: initialDate,
        pitch: initialSlotsResult.pitch,
        coverageStatus: "partial",
        partialReasons: ["unresolved_slot_dates"],
        requestedOperatingDates: [initialSlotsResult.date],
        failedOperatingDates: [],
        skippedOperatingDates: [],
        slots: mapped,
      };
    }

    return assemblePlayingDateAvailability(
      [{ operatingDate: initialSlotsResult.date, result: initialSlotsResult, failed: false }],
      {
        selectedPlayingDate: initialDate,
        pitch: initialSlotsResult.pitch,
        openingTime: pitch.openingTime,
        closingTime: pitch.closingTime,
        venueTimeZone: effectiveTz,
        apiTodayUtcIso: todayIsoDate,
        now: baseClock,
      }
    );
  }, [initialAvailability, initialSlotsResult, initialDate, pitch, todayIsoDate, nowIso]);

  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [availability, setAvailability] = useState<PlayingDateAvailabilityPayload | null>(
    computedInitialAvailability
  );
  const [slotsError, setSlotsError] = useState<string | null>(initialSlotsError);
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);

  const [selectedSlotId, setSelectedSlotId] = useState<number | null>(null);
  const [selectedSnapshot, setSelectedSnapshot] = useState<{
    id: number;
    operatingDate: string;
    actualDate: string;
    startTime: string;
    endTime: string;
    onlinePrice: number | null | undefined;
  } | null>(null);
  const [verificationState, setVerificationState] =
    useState<VerificationState>("idle");
  const [changeNotice, setChangeNotice] = useState<string | null>(null);
  const [dialNotice, setDialNotice] = useState<string | null>(null);
  const [simulateRefreshChange, setSimulateRefreshChange] = useState(false);
  const [simulatePriorDayFail, setSimulatePriorDayFail] = useState(false);
  const [simulateCurrentDayFail, setSimulateCurrentDayFail] = useState(false);

  const guardRef = useRef(createStaleResponseGuard());
  const abortRef = useRef<AbortController | null>(null);
  const hasReturnedOnceRef = useRef(false);

  const visibleSlots = availability ? availability.slots : [];
  const selectedSlot: ResolvedPlayingSlot | null =
    selectedSlotId !== null
      ? visibleSlots.find((s) => s.id === selectedSlotId) ?? null
      : null;

  // Time-specific CTA is ONLY enabled when selection is valid AND NOT pending/failed verification!
  const isSelectionVerifiedAndCallReady =
    selectedSlot !== null &&
    isSlotSelectable(selectedSlot) &&
    verificationState !== "verifying" &&
    verificationState !== "failed";

  const dialable = isDialablePhone(pitch.venue.phone);
  const images = pitch.images;
  const activeImage = images[activeImageIdx] ?? null;

  const partialReasonsText =
    availability && availability.coverageStatus === "partial"
      ? getPartialReasonText(availability.partialReasons, copy)
      : "";

  const fetchSlotsForDate = useCallback(
    async (
      targetDate: string,
      useSimulatedChange = false,
      useSimulatedPriorFail = false,
      useSimulatedCurrentFail = false
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const token = guardRef.current.nextToken();

      setIsLoadingSlots(true);
      setSlotsError(null);
      const c = getDiscoveryCopy(locale);
      if (selectedSnapshot) {
        setVerificationState("verifying");
      }

      try {
        const { ok, payload } = await fetchPlayingDateAvailabilityClient({
          pitchId: pitch.id,
          playingDate: targetDate,
          signal: controller.signal,
          simulateRefreshChange: useSimulatedChange,
          simulatePriorDayFail: useSimulatedPriorFail,
          simulateCurrentDayFail: useSimulatedCurrentFail,
          isReviewFixture: source === "review_fixture",
        });

        if (!guardRef.current.isCurrent(token)) {
          return;
        }

        if (!ok || !payload.ok || !payload.data) {
          setSlotsError(payload?.error?.message ?? c.s04TimesErrorBody);
          if (selectedSnapshot) {
            setVerificationState("failed");
          }
          return;
        }

        const nextData = payload.data;
        setAvailability(nextData);

        if (selectedSnapshot && targetDate === selectedDate) {
          const sourceDayUnavailable =
            nextData.failedOperatingDates.includes(selectedSnapshot.operatingDate) ||
            nextData.skippedOperatingDates.includes(selectedSnapshot.operatingDate);
          const match = nextData.slots.find((s) => s.id === selectedSnapshot.id);

          if (!match) {
            if (sourceDayUnavailable) {
              // Source operating day failed/skipped: retain snapshot as unverified, NEVER report gone!
              setChangeNotice(null);
              setVerificationState("failed");
            } else {
              // Source operating day succeeded and genuinely excluded the slot -> confirmed gone
              setChangeNotice(c.s04SelectionChangedGone);
              setSelectedSlotId(null);
              setSelectedSnapshot(null);
              setVerificationState("idle");
            }
          } else if (!isSlotSelectable(match)) {
            if (sourceDayUnavailable) {
              setVerificationState("failed");
            } else {
              setChangeNotice(c.s04SelectionChangedGone);
              setSelectedSlotId(null);
              setSelectedSnapshot(null);
              setVerificationState("idle");
            }
          } else if (
            match.operatingDate !== selectedSnapshot.operatingDate ||
            match.actualDate !== selectedSnapshot.actualDate ||
            match.startTime !== selectedSnapshot.startTime ||
            match.endTime !== selectedSnapshot.endTime
          ) {
            // Identity/date/time changed under the same slot ID -> clear selection & ask for a fresh pick!
            setChangeNotice(c.s04SelectionDetailsChanged);
            setSelectedSlotId(null);
            setSelectedSnapshot(null);
            setVerificationState("idle");
          } else if (match.onlinePrice !== selectedSnapshot.onlinePrice) {
            // True price change on identical slot identity/time/date
            setChangeNotice(
              c.s04SelectionChangedPrice
                .replace(
                  "{oldPrice}",
                  formatOnlineRate(
                    selectedSnapshot.onlinePrice,
                    locale,
                    c.freePriceLabel,
                    c.unavailableValue
                  )
                )
                .replace(
                  "{newPrice}",
                  formatOnlineRate(
                    match.onlinePrice,
                    locale,
                    c.freePriceLabel,
                    c.unavailableValue
                  )
                )
            );
            setSelectedSlotId(match.id);
            setSelectedSnapshot({
              id: match.id,
              operatingDate: match.operatingDate,
              actualDate: match.actualDate as string,
              startTime: match.startTime,
              endTime: match.endTime,
              onlinePrice: match.onlinePrice,
            });
            setVerificationState("verified");
          } else {
            // Fully revalidated (including recovery after prior source-day failure!)
            setSelectedSlotId(match.id);
            setChangeNotice(null);
            setVerificationState("verified");
          }
        } else {
          setVerificationState("idle");
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        if (!guardRef.current.isCurrent(token)) {
          return;
        }
        setSlotsError(c.s04TimesErrorBody);
        if (selectedSnapshot) {
          setVerificationState("failed");
        }
      } finally {
        if (guardRef.current.isCurrent(token)) {
          setIsLoadingSlots(false);
        }
      }
    },
    [locale, pitch.id, selectedDate, selectedSnapshot, source]
  );

  // Refresh availability when returning to the tab after a phone call
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible" && hasReturnedOnceRef.current) {
        void fetchSlotsForDate(
          selectedDate,
          simulateRefreshChange,
          simulatePriorDayFail,
          simulateCurrentDayFail
        );
      } else if (document.visibilityState === "hidden") {
        hasReturnedOnceRef.current = true;
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [
    fetchSlotsForDate,
    selectedDate,
    simulateRefreshChange,
    simulatePriorDayFail,
    simulateCurrentDayFail,
  ]);

  const handleDateChange = (nextDate: string) => {
    if (
      !nextDate ||
      !isValidIsoCalendarDate(nextDate) ||
      nextDate < todayIsoDate ||
      nextDate > maxDate
    ) {
      return;
    }
    setSelectedDate(nextDate);
    setSelectedSlotId(null);
    setSelectedSnapshot(null);
    setVerificationState("idle");
    setChangeNotice(null);
    setDialNotice(null);
    void fetchSlotsForDate(
      nextDate,
      simulateRefreshChange,
      simulatePriorDayFail,
      simulateCurrentDayFail
    );
  };

  const handleSelectSlot = (slot: ResolvedPlayingSlot) => {
    // Handler-level guard: block unreliable / unresolved / elapsed selections!
    if (!isSlotSelectable(slot) || slot.actualDate === null) {
      return;
    }
    if (selectedSlotId === slot.id && verificationState === "verified") {
      setSelectedSlotId(null);
      setSelectedSnapshot(null);
      setVerificationState("idle");
      setChangeNotice(null);
      return;
    }
    setSelectedSlotId(slot.id);
    setSelectedSnapshot({
      id: slot.id,
      operatingDate: slot.operatingDate ?? selectedDate,
      actualDate: slot.actualDate,
      startTime: slot.startTime,
      endTime: slot.endTime,
      onlinePrice: slot.onlinePrice,
    });
    setVerificationState("verified");
    setChangeNotice(null);
    setDialNotice(null);
  };

  const handleSafeDialClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!pitch.venue.phone || !dialable) {
      e.preventDefault();
      return;
    }
    hasReturnedOnceRef.current = true;
    // In visual review mode, intercept real dialing so reviewers never place accidental calls!
    if (source === "review_fixture") {
      e.preventDefault();
      const tel = toTelHref(pitch.venue.phone);
      setDialNotice(copy.s04TestDialNotice.replace("{tel}", tel));
    }
  };

  const showMobileSelectionBar =
    dialable &&
    Boolean(pitch.venue.phone) &&
    isSelectionVerifiedAndCallReady &&
    Boolean(selectedSlot);

  return (
    <div
      className={twMerge(
        "mx-auto max-w-[var(--sf-container-public)] px-4 pt-5 sm:px-6 sm:pt-7 lg:px-8 lg:py-8",
        showMobileSelectionBar ? "pb-28" : "pb-10"
      )}
    >
      {/* Back navigation restoring validated Explore filters & pagination */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
        <Link
          href={safeBackHref}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--sf-radius-control)] px-2 text-sm font-semibold text-[var(--sf-action)] hover:bg-[var(--sf-surface-selected)]"
        >
          <span aria-hidden="true" className="rtl:rotate-180">
            ←
          </span>
          <span>{copy.s04BackToExplore}</span>
        </Link>

        <span className="text-xs font-bold text-[var(--sf-action)]">
          {formatSportLabel(pitch.sportType, locale)}
          {pitch.courtSize ? ` · ${formatCourtSizeLabel(pitch.courtSize, locale)}` : ""}
        </span>
      </div>

      {/*
       * Logical reading & tab order:
       * 1. Title + 1-tap Jump Links (View times / Contact) + Short Gallery
       * 2. Date Picker, Times & Contact Panel (DOM #2 = right after gallery on phone!)
       * 3. Full Specifications, Amenities & Address (DOM #3 = below times on phone, below gallery on desktop)
       * ONE single accessible instance of the date picker and slots!
       */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_24.5rem] lg:items-start lg:gap-6">
        {/* 1. Title, 1-tap mobile jumps & compact gallery */}
        <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-1">
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold leading-snug text-[var(--sf-text)] sm:text-3xl">
              <MixedTitle text={pitch.name} />
            </h1>
            <p className="text-xs text-[var(--sf-text-secondary)] sm:text-sm">
              <bdi dir="auto">{pitch.venue.name ?? copy.unavailableValue}</bdi> ·{" "}
              <span>{formatCityLabel(pitch.venue.city, locale)}</span>
              {pitch.venue.address ? (
                <>
                  {" — "}
                  <bdi dir="auto">{pitch.venue.address}</bdi>
                </>
              ) : null}
            </p>

            {/* One-tap jump links for phones so times and general contact are ALWAYS 1 tap from initial load */}
            <div className="flex flex-wrap gap-2 pt-1 lg:hidden">
              <a
                href="#s04-times-heading"
                className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-4 text-sm font-bold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
              >
                {copy.s04JumpToTimes}
              </a>
              {dialable && pitch.venue.phone ? (
                <a
                  href="#s04-contact-section"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-4 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
                >
                  {copy.s04JumpToContact}
                </a>
              ) : null}
            </div>
          </div>

          {/* Gallery — restrained borderless frame */}
          <section
            aria-label={copy.s04GalleryLabel}
            className="overflow-hidden rounded-[var(--sf-radius-media)] bg-[var(--sf-surface)]"
          >
            <div className="relative aspect-[16/9] w-full bg-[var(--sf-surface-selected)] sm:aspect-[16/10]">
              {activeImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeImage.url}
                  alt={`${pitch.name} — ${activeImageIdx + 1}/${images.length}`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 p-5 text-center text-[var(--sf-action)]">
                  <WhistleMark className="h-10 w-10 opacity-80" />
                  <p className="text-sm font-semibold">{copy.s04NoMediaLabel}</p>
                  <p dir="auto" className="text-xs text-[var(--sf-text-secondary)]">
                    <bdi>{pitch.name}</bdi>
                  </p>
                </div>
              )}

              {images.length > 1 ? (
                <div className="absolute inset-x-2.5 bottom-2.5 flex items-center justify-between gap-2 sm:inset-x-3 sm:bottom-3">
                  <button
                    type="button"
                    aria-label={copy.s04PrevImage}
                    onClick={() =>
                      setActiveImageIdx((i) => (i - 1 + images.length) % images.length)
                    }
                    className="sf-touch-target inline-flex shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-call)]/90 px-2.5 text-[11px] font-semibold text-[var(--sf-on-call)] hover:bg-[var(--sf-call)] sm:px-3 sm:text-xs"
                  >
                    {copy.s04PrevImage}
                  </button>
                  <span className="sf-tabular shrink-0 whitespace-nowrap rounded-[var(--sf-radius-control)] bg-[var(--sf-call)]/90 px-2.5 py-1 text-xs font-semibold text-[var(--sf-on-call)]">
                    <bdi dir="ltr">
                      {activeImageIdx + 1} / {images.length}
                    </bdi>
                  </span>
                  <button
                    type="button"
                    aria-label={copy.s04NextImage}
                    onClick={() => setActiveImageIdx((i) => (i + 1) % images.length)}
                    className="sf-touch-target inline-flex shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-call)]/90 px-2.5 text-[11px] font-semibold text-[var(--sf-on-call)] hover:bg-[var(--sf-call)] sm:px-3 sm:text-xs"
                  >
                    {copy.s04NextImage}
                  </button>
                </div>
              ) : null}
            </div>

            {images.length > 1 ? (
              <div className="flex gap-2 overflow-x-auto border-t border-[var(--sf-divider)] p-2.5">
                {images.map((img, idx) => (
                  <button
                    key={img.id}
                    type="button"
                    aria-label={`${copy.s04GalleryLabel} ${idx + 1}`}
                    aria-pressed={idx === activeImageIdx}
                    onClick={() => setActiveImageIdx(idx)}
                    className={twMerge(
                      "h-14 w-20 shrink-0 overflow-hidden rounded-[var(--sf-radius-control)] border-2 transition-colors sm:h-16 sm:w-24",
                      idx === activeImageIdx
                        ? "border-[var(--sf-action)]"
                        : "border-transparent opacity-75 hover:opacity-100"
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.url} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            ) : null}
          </section>
        </div>

        {/* 2. Call & Availability Panel (DOM #2 on phone = right after gallery; never height-clipped on desktop!) */}
        <aside
          aria-labelledby="s04-times-heading"
          className="space-y-4 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-4 sm:p-5 lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-20"
          style={{ boxShadow: "var(--sf-shadow-nav)" }}
        >
          <div className="space-y-1 border-b border-[var(--sf-divider)] pb-3">
            <h2
              id="s04-times-heading"
              tabIndex={-1}
              className="scroll-mt-36 text-lg font-bold text-[var(--sf-text)] outline-none lg:scroll-mt-24"
            >
              {copy.s04AvailabilityHeading}
            </h2>
            <p className="text-xs leading-relaxed text-[var(--sf-text-secondary)]">
              {copy.s04ReturnHint}
            </p>
          </div>

          {/* Date controls (0..+60 inclusive, zero prefetch) */}
          <div className="space-y-2">
            <label
              htmlFor="s04-shift-date"
              className="block text-xs font-semibold text-[var(--sf-text)]"
            >
              {copy.s04DateSelectLabel}
            </label>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label={copy.s04PrevDay}
                disabled={selectedDate <= todayIsoDate || isLoadingSlots}
                onClick={() => handleDateChange(addDaysIso(selectedDate, -1))}
                className="sf-touch-target inline-flex shrink-0 scroll-mt-24 scroll-mb-28 items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-3 text-sm font-bold text-[var(--sf-text)] disabled:border-dashed disabled:opacity-50 lg:scroll-mb-6"
              >
                <span aria-hidden="true" className="rtl:rotate-180">
                  ‹
                </span>
              </button>
              <input
                id="s04-shift-date"
                type="date"
                min={todayIsoDate}
                max={maxDate}
                value={selectedDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="min-h-[44px] min-w-0 flex-1 scroll-mt-24 scroll-mb-28 rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-2.5 text-sm font-medium text-[var(--sf-text)] lg:scroll-mb-6"
              />
              <button
                type="button"
                aria-label={copy.s04NextDay}
                disabled={selectedDate >= maxDate || isLoadingSlots}
                onClick={() => handleDateChange(addDaysIso(selectedDate, 1))}
                className="sf-touch-target inline-flex shrink-0 scroll-mt-24 scroll-mb-28 items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-3 text-sm font-bold text-[var(--sf-text)] disabled:border-dashed disabled:opacity-50 lg:scroll-mb-6"
              >
                <span aria-hidden="true" className="rtl:rotate-180">
                  ›
                </span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                className="scroll-mt-24 scroll-mb-28 lg:scroll-mb-6"
                isPending={isLoadingSlots}
                onClick={() =>
                  void fetchSlotsForDate(
                    selectedDate,
                    simulateRefreshChange,
                    simulatePriorDayFail,
                    simulateCurrentDayFail
                  )
                }
              >
                {copy.s04RefreshTimes}
              </Button>
            </div>

            {source === "review_fixture" ? (
              <div className="flex flex-col gap-1.5 rounded-[var(--sf-radius-control)] border border-dashed border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-2.5">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[var(--sf-text-secondary)]">
                  <input
                    type="checkbox"
                    checked={simulateRefreshChange}
                    onChange={(e) => setSimulateRefreshChange(e.target.checked)}
                    className="h-4 w-4 accent-[var(--sf-action)]"
                  />
                  <span>{copy.s04SimulateChangeLabel}</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[var(--sf-text-secondary)]">
                  <input
                    type="checkbox"
                    checked={simulatePriorDayFail}
                    onChange={(e) => setSimulatePriorDayFail(e.target.checked)}
                    className="h-4 w-4 accent-[var(--sf-action)]"
                  />
                  <span>{copy.s04SimulatePriorFailLabel}</span>
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[var(--sf-text-secondary)]">
                  <input
                    type="checkbox"
                    checked={simulateCurrentDayFail}
                    onChange={(e) => setSimulateCurrentDayFail(e.target.checked)}
                    className="h-4 w-4 accent-[var(--sf-action)]"
                  />
                  <span>{copy.s04SimulateCurrentFailLabel}</span>
                </label>
              </div>
            ) : null}
          </div>

          {partialReasonsText ? (
            <InlineAlert
              tone="warning"
              title={copy.s04PartialCoverageTitle}
              description={partialReasonsText}
            />
          ) : null}

          {verificationState === "verifying" && selectedSnapshot ? (
            <InlineAlert
              tone="info"
              title={copy.s04UnverifiedTitle}
              description={copy.s04UnverifiedPendingBody}
            />
          ) : null}

          {verificationState === "failed" && selectedSnapshot ? (
            <InlineAlert
              tone="danger"
              title={copy.s04UnverifiedTitle}
              description={copy.s04UnverifiedFailedBody}
            />
          ) : null}

          {changeNotice ? (
            <InlineAlert
              tone="warning"
              title={copy.s04SelectionChangedTitle}
              description={changeNotice}
            />
          ) : null}

          {/* Slots selector — strictly confirmed starts on selected local calendar date */}
          <div className="space-y-2">
            {isLoadingSlots ? (
              <LoadingRegion label={copy.s04LoadingTimes} />
            ) : slotsError ? (
              <ErrorState
                title={copy.s04TimesErrorTitle}
                description={slotsError}
                retryLabel={copy.s02Retry}
                onRetry={() =>
                  void fetchSlotsForDate(
                    selectedDate,
                    simulateRefreshChange,
                    simulatePriorDayFail,
                    simulateCurrentDayFail
                  )
                }
              />
            ) : visibleSlots.length === 0 ? (
              <EmptyState
                title={copy.s04TimesEmptyTitle}
                description={copy.s04TimesEmptyBody}
                actionLabel={copy.s04NextDay}
                onAction={() => handleDateChange(addDaysIso(selectedDate, 1))}
              />
            ) : (
              <fieldset className="space-y-2">
                <legend className="sr-only">{copy.s04AvailabilityHeading}</legend>
                {visibleSlots.map((slot) => {
                  const selectable = isSlotSelectable(slot);
                  const isSelected = slot.id === selectedSlotId && selectable;
                  const disabledReason = getDisabledReasonLabel(
                    slot.eligibility,
                    copy
                  );
                  const actualText = slot.actualDate
                    ? formatDate(slot.actualDate, locale, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        numberingSystem: "latn",
                      })
                    : null;
                  const endText =
                    slot.endsOnNextCalendarDay && slot.endActualDate
                      ? formatDate(slot.endActualDate, locale, {
                          weekday: "short",
                          day: "numeric",
                          month: "short",
                          numberingSystem: "latn",
                        })
                      : null;

                  return (
                    <button
                      key={slot.id}
                      type="button"
                      disabled={!selectable}
                      aria-pressed={isSelected}
                      onClick={() => handleSelectSlot(slot)}
                      className={twMerge(
                        "flex w-full scroll-mt-24 scroll-mb-28 items-center justify-between gap-3 rounded-[var(--sf-radius-control)] border px-3.5 py-3 text-start transition-colors duration-[var(--sf-duration-select)] lg:scroll-mb-6",
                        !selectable
                          ? "cursor-not-allowed border-dashed border-[var(--sf-divider)] bg-[var(--sf-canvas)] text-[var(--sf-text-secondary)] opacity-80"
                          : isSelected
                          ? "border-2 border-[var(--sf-action)] bg-[var(--sf-action)] text-[var(--sf-on-action)]"
                          : "border-[var(--sf-border-control)] bg-[var(--sf-canvas)] text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
                      )}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <bdi dir="ltr" className="sf-tabular text-sm font-bold">
                            {formatTime(slot.startTime, locale, "player")} –{" "}
                            {formatTime(slot.endTime, locale, "player")}
                          </bdi>
                          {isSelected ? (
                            <span className="rounded-[var(--sf-radius-xs)] bg-[var(--sf-accent)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--sf-on-accent)]">
                              ✓ {copy.s04SelectedBadge}
                            </span>
                          ) : null}
                        </div>
                        <div
                          className={twMerge(
                            "flex flex-wrap items-center gap-1.5 text-[11px]",
                            isSelected ? "text-[#E1F2E9]" : "text-[var(--sf-text-secondary)]"
                          )}
                        >
                          {actualText ? <span>{actualText}</span> : null}
                          {endText ? (
                            <span className="font-semibold">
                              ({copy.s04EndsNextDayPrefix} {endText})
                            </span>
                          ) : null}
                          {slot.isOvernightRollover ? (
                            <span className="font-semibold underline underline-offset-2">
                              {copy.s04OvernightBadge}
                            </span>
                          ) : null}
                          {disabledReason ? (
                            <span className="font-semibold text-[var(--sf-warning)]">
                              {disabledReason}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <span className="sf-bidi-isolate sf-tabular shrink-0 text-sm font-bold">
                        {formatOnlineRate(
                          slot.onlinePrice,
                          locale,
                          copy.freePriceLabel,
                          copy.unavailableValue,
                          slot.currency ?? pitch.currency ?? "EGP"
                        )}
                      </span>
                    </button>
                  );
                })}
              </fieldset>
            )}
          </div>

          {/* Selected Slot Summary + Call CTA */}
          <div
            id="s04-contact-section"
            className="scroll-mt-36 space-y-3 border-t border-[var(--sf-divider)] pt-4 lg:scroll-mt-24"
          >
            {isSelectionVerifiedAndCallReady && selectedSlot ? (
              <div className="rounded-[var(--sf-radius-control)] border border-[var(--sf-action)] bg-[var(--sf-surface-selected)] p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[var(--sf-text)]">
                    <bdi dir="ltr" className="sf-tabular">
                      {formatTime(selectedSlot.startTime, locale, "player")} –{" "}
                      {formatTime(selectedSlot.endTime, locale, "player")}
                    </bdi>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSelectSlot(selectedSlot)}
                    className="font-semibold text-[var(--sf-action)] underline"
                  >
                    {copy.s04ClearSelection}
                  </button>
                </div>
                {pitch.slotDurationMinutes ? (
                  <p className="text-[var(--sf-text)]">
                    <strong>{copy.s04DurationLabel}:</strong>{" "}
                    <span className="sf-tabular">
                      {pitch.slotDurationMinutes} {copy.s04MinutesUnit}
                    </span>
                  </p>
                ) : null}
                {selectedSlot.actualDate ? (
                  <p className="text-[var(--sf-text)]">
                    <strong>{copy.s04ActualDateLabel}:</strong>{" "}
                    {formatDate(selectedSlot.actualDate, locale, {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                      numberingSystem: "latn",
                    })}
                  </p>
                ) : null}
                {selectedSlot.endsOnNextCalendarDay && selectedSlot.endActualDate ? (
                  <p className="text-[var(--sf-text)]">
                    <strong>{copy.s04EndsNextDayPrefix}:</strong>{" "}
                    {formatDate(selectedSlot.endActualDate, locale, {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                      numberingSystem: "latn",
                    })}
                  </p>
                ) : null}
                {selectedSlot.isOvernightRollover && selectedSlot.operatingDate ? (
                  <p className="text-[var(--sf-text-secondary)]">
                    {copy.s04OperatingDateLabel}:{" "}
                    {formatDate(selectedSlot.operatingDate, locale, {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                      numberingSystem: "latn",
                    })}
                  </p>
                ) : null}
                <p className="font-bold text-[var(--sf-action)]">
                  {copy.s04OnlinePriceLabel}:{" "}
                  <span className="sf-bidi-isolate sf-tabular">
                    {formatOnlineRate(
                      selectedSlot.onlinePrice,
                      locale,
                      copy.freePriceLabel,
                      copy.unavailableValue,
                      selectedSlot.currency ?? pitch.currency ?? "EGP"
                    )}
                  </span>
                </p>
              </div>
            ) : selectedSnapshot &&
              (verificationState === "failed" || verificationState === "verifying") ? (
              <div className="rounded-[var(--sf-radius-control)] border border-dashed border-[var(--sf-warning)] bg-[var(--sf-canvas)] p-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[var(--sf-warning)]">
                    {copy.s04UnverifiedSnapshotLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSlotId(null);
                      setSelectedSnapshot(null);
                      setVerificationState("idle");
                    }}
                    className="font-semibold text-[var(--sf-action)] underline"
                  >
                    {copy.s04ClearSelection}
                  </button>
                </div>
                <p className="text-[var(--sf-text)]">
                  <bdi dir="ltr" className="sf-tabular font-bold">
                    {formatTime(selectedSnapshot.startTime, locale, "player")} –{" "}
                    {formatTime(selectedSnapshot.endTime, locale, "player")}
                  </bdi>{" "}
                  ·{" "}
                  {formatDate(selectedSnapshot.actualDate, locale, {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    numberingSystem: "latn",
                  })}
                </p>
                <p className="text-[var(--sf-text-secondary)]">
                  {copy.s04OperatingDateLabel}: {selectedSnapshot.operatingDate}
                </p>
              </div>
            ) : (
              <p className="text-xs text-[var(--sf-text-secondary)]">
                {copy.s04SelectSlotPrompt}
              </p>
            )}

            {dialable && pitch.venue.phone ? (
              <div className="space-y-2.5">
                <a
                  href={toTelHref(pitch.venue.phone)}
                  onClick={handleSafeDialClick}
                  className="flex min-h-[48px] w-full scroll-mt-24 scroll-mb-28 items-center justify-center gap-2 rounded-[var(--sf-radius-control)] bg-[var(--sf-call)] px-4 text-sm font-bold text-[var(--sf-on-call)] transition-opacity hover:opacity-95 lg:scroll-mb-6"
                >
                  <span>
                    {isSelectionVerifiedAndCallReady
                      ? copy.s04CallCta
                      : copy.s04CallGeneralCta}
                  </span>
                  <span aria-hidden="true" className="text-[var(--sf-accent)] rtl:rotate-180">
                    →
                  </span>
                </a>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-3 py-2">
                  <bdi
                    dir="ltr"
                    className="sf-tabular select-all text-sm font-bold text-[var(--sf-text)]"
                  >
                    {pitch.venue.phone}
                  </bdi>
                  <CopyControl
                    value={pitch.venue.phone}
                    label={copy.s04CopyPhone}
                    copiedLabel={copy.s04CopiedPhone}
                    failedLabel={copy.s04CopyFailed}
                  />
                </div>

                {dialNotice ? (
                  <InlineAlert tone="info" title={dialNotice} />
                ) : null}

                <p className="text-[11px] leading-relaxed text-[var(--sf-text-secondary)]">
                  {copy.s04CallDisclaimer}
                </p>
              </div>
            ) : (
              <InlineAlert
                tone="warning"
                title={copy.s04MissingPhoneTitle}
                description={copy.s04MissingPhoneBody}
              />
            )}
          </div>
        </aside>

        {/* 3. Full Specifications, Amenities & Address — calm hairline rhythm (zero nested box grids!) */}
        <div className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-2">
          <section className="space-y-5 border-t border-[var(--sf-divider)] pt-6">
            <div className="space-y-2">
              <h2 className="text-lg font-extrabold text-[var(--sf-text)]">
                {copy.s04DetailsHeading}
              </h2>
              {pitch.description ? (
                <p
                  dir="auto"
                  className="max-w-[68ch] text-sm leading-relaxed text-[var(--sf-text-secondary)]"
                >
                  {pitch.description}
                </p>
              ) : null}
            </div>

            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
              <SpecCell
                label={copy.s04OperatingHours}
                value={
                  pitch.openingTime && pitch.closingTime ? (
                    <bdi dir="ltr" className="sf-tabular">
                      {formatTime(pitch.openingTime, locale, "player")} –{" "}
                      {formatTime(pitch.closingTime, locale, "player")}
                    </bdi>
                  ) : (
                    copy.unavailableValue
                  )
                }
              />
              <SpecCell
                label={copy.s04SlotDuration}
                value={
                  pitch.slotDurationMinutes
                    ? `${pitch.slotDurationMinutes} ${copy.s04MinutesUnit}`
                    : copy.unavailableValue
                }
              />
              <SpecCell
                label={copy.s02SurfaceLabel}
                value={formatSurfaceLabel(pitch.surfaceType, locale)}
              />
              <SpecCell
                label={copy.s04DayRateLabel}
                value={
                  <span className="sf-bidi-isolate sf-tabular">
                    {formatOnlineRate(
                      pitch.onlineDayPrice,
                      locale,
                      copy.freePriceLabel,
                      copy.unavailableValue,
                      pitch.currency ?? "EGP"
                    )}
                  </span>
                }
              />
              <SpecCell
                label={copy.s04NightRateLabel}
                value={
                  <span className="sf-bidi-isolate sf-tabular">
                    {formatOnlineRate(
                      pitch.onlineNightPrice,
                      locale,
                      copy.freePriceLabel,
                      copy.unavailableValue,
                      pitch.currency ?? "EGP"
                    )}
                  </span>
                }
              />
              <SpecCell
                label={copy.s02IndoorLabel}
                value={pitch.isIndoor ? copy.s04IndoorLabel : copy.s04OutdoorLabel}
              />
            </dl>

            {pitch.amenities.length > 0 ? (
              <div className="space-y-2.5 border-t border-[var(--sf-divider)] pt-5">
                <h3 className="text-sm font-bold text-[var(--sf-text)]">
                  {copy.s04AmenitiesHeading}
                </h3>
                <ul className="flex flex-wrap gap-2">
                  {pitch.amenities.map((a) => (
                    <li
                      key={a}
                      className="rounded-[var(--sf-radius-control)] bg-[var(--sf-surface-selected)] px-3 py-1.5 text-xs font-semibold text-[var(--sf-text)]"
                    >
                      {formatAmenityLabel(a, locale)}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          <section className="space-y-2 border-t border-[var(--sf-divider)] pt-6">
            <h2 className="text-lg font-extrabold text-[var(--sf-text)]">
              {copy.s04VenueHeading}
            </h2>
            <p className="text-sm font-bold text-[var(--sf-text)]">
              <bdi dir="auto">{pitch.venue.name ?? copy.unavailableValue}</bdi>
            </p>
            <p className="text-sm text-[var(--sf-text-secondary)]">
              <span>{formatCityLabel(pitch.venue.city, locale)}</span>
              {pitch.venue.address ? (
                <>
                  {" · "}
                  <bdi dir="auto">{pitch.venue.address}</bdi>
                </>
              ) : null}
            </p>
            {pitch.venue.description ? (
              <p
                dir="auto"
                className="max-w-[68ch] pt-1 text-sm leading-relaxed text-[var(--sf-text-secondary)]"
              >
                {pitch.venue.description}
              </p>
            ) : null}
          </section>
        </div>
      </div>

      {/* Compact safe-area mobile sticky summary & jump bar — shown ONLY after a valid slot is selected
          so focused date/filter controls are never covered before selection.
          Keeps a SINGLE authoritative tel: CTA next to the venue-confirms disclaimer in #s04-contact-section! */}
      {showMobileSelectionBar && selectedSlot ? (
        <div
          data-mobile-selection-bar="true"
          className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--sf-divider)] bg-[var(--sf-surface)]/95 px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur-sm lg:hidden"
          style={{ boxShadow: "0 -4px 16px rgba(9,44,41,0.08)" }}
        >
          <div className="mx-auto flex max-w-[var(--sf-container-public)] items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[var(--sf-text)]">
                <bdi dir="ltr" className="sf-tabular">
                  {formatTime(selectedSlot.startTime, locale, "player")} –{" "}
                  {formatTime(selectedSlot.endTime, locale, "player")}
                </bdi>
              </p>
              <p className="sf-bidi-isolate sf-tabular text-[11px] font-bold text-[var(--sf-action)]">
                {formatOnlineRate(
                  selectedSlot.onlinePrice,
                  locale,
                  copy.freePriceLabel,
                  copy.unavailableValue
                )}
              </p>
            </div>
            <a
              href="#s04-contact-section"
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-[var(--sf-radius-control)] bg-[var(--sf-call)] px-4 text-xs font-bold text-[var(--sf-on-call)] whitespace-nowrap hover:opacity-95"
            >
              <span>{locale === "ar" ? "كمّل للاتصال" : "Continue to call"}</span>
              <span aria-hidden="true" className="text-[var(--sf-accent)] rtl:rotate-180">
                →
              </span>
            </a>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SpecCell({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="border-t border-[var(--sf-divider)] pt-2.5">
      <dt className="text-[11px] font-medium text-[var(--sf-text-secondary)]">
        {label}
      </dt>
      <dd className="mt-1 text-sm font-bold text-[var(--sf-text)]">{value}</dd>
    </div>
  );
}
