"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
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
  PlayerAvailableSlot,
  PlayerAvailableSlotsResult,
  PlayerPitchDetail,
} from "../adapters/types";
import { getDiscoveryCopy } from "../copy";
import {
  addDaysIso,
  formatAmenityLabel,
  formatCityLabel,
  formatCourtSizeLabel,
  formatSportLabel,
  formatSurfaceLabel,
  isDialablePhone,
  localizePath,
  sortAvailableSlotsChronologically,
  toTelHref,
} from "../utils";

export interface PitchDetailClientProps {
  locale: Locale;
  pitch: PlayerPitchDetail;
  initialDate: string;
  todayIsoDate: string;
  initialSlotsResult: PlayerAvailableSlotsResult | null;
  initialSlotsError: string | null;
  source: "live" | "review_fixture" | "unconfigured";
}

function formatOnlineRate(
  value: number | null | undefined,
  locale: Locale,
  freeLabel: string,
  unavailable: string
): string {
  if (value === null || value === undefined) {
    return unavailable;
  }
  if (value === 0) {
    return freeLabel;
  }
  return formatCurrency(value, locale, "EGP");
}

export function PitchDetailClient({
  locale,
  pitch,
  initialDate,
  todayIsoDate,
  initialSlotsResult,
  initialSlotsError,
  source,
}: PitchDetailClientProps) {
  const copy = getDiscoveryCopy(locale);
  const maxDate = addDaysIso(todayIsoDate, 60);

  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [selectedDate, setSelectedDate] = useState(initialDate);
  const [slotsData, setSlotsData] = useState<PlayerAvailableSlotsResult | null>(
    initialSlotsResult
  );
  const [slotsError, setSlotsError] = useState<string | null>(initialSlotsError);
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);

  const [selectedSlotId, setSelectedSlotId] = useState<number | null>(null);
  const [selectedSnapshot, setSelectedSnapshot] = useState<{
    id: number;
    onlinePrice: number | null | undefined;
    startTime: string;
  } | null>(null);
  const [changeNotice, setChangeNotice] = useState<string | null>(null);
  const [dialNotice, setDialNotice] = useState<string | null>(null);
  const [simulateRefreshChange, setSimulateRefreshChange] = useState(false);

  const guardRef = useRef(createStaleResponseGuard());
  const abortRef = useRef<AbortController | null>(null);
  const hasReturnedOnceRef = useRef(false);

  const sortedSlots = slotsData
    ? sortAvailableSlotsChronologically(slotsData.slots)
    : [];
  const selectedSlot: PlayerAvailableSlot | null =
    sortedSlots.find((s) => s.id === selectedSlotId) ?? null;

  const dialable = isDialablePhone(pitch.venue.phone);
  const images = pitch.images;
  const activeImage = images[activeImageIdx] ?? null;

  const fetchSlotsForDate = useCallback(
    async (targetDate: string, useSimulatedChange = false) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const token = guardRef.current.nextToken();

      setIsLoadingSlots(true);
      setSlotsError(null);

      try {
        const params = new URLSearchParams({ date: targetDate });
        if (useSimulatedChange && source === "review_fixture") {
          params.set("review_refresh_change", "1");
        }
        const res = await fetch(
          `/api/discovery/pitches/${pitch.id}/available-slots?${params.toString()}`,
          { cache: "no-store", signal: controller.signal }
        );
        const payload = await res.json();

        if (!guardRef.current.isCurrent(token)) {
          return;
        }

        if (!res.ok || !payload.ok) {
          setSlotsError(payload?.error?.message ?? copy.s04TimesErrorBody);
          return;
        }

        const nextData = payload.data as PlayerAvailableSlotsResult;
        setSlotsData(nextData);

        // P08: Detect price change or vanished slot after refreshing / returning from a call
        if (selectedSnapshot && targetDate === selectedDate) {
          const match = nextData.slots.find((s) => s.id === selectedSnapshot.id);
          if (!match) {
            setChangeNotice(copy.s04SelectionChangedGone);
            setSelectedSlotId(null);
            setSelectedSnapshot(null);
          } else if (match.onlinePrice !== selectedSnapshot.onlinePrice) {
            setChangeNotice(
              copy.s04SelectionChangedPrice
                .replace(
                  "{oldPrice}",
                  formatOnlineRate(
                    selectedSnapshot.onlinePrice,
                    locale,
                    copy.freePriceLabel,
                    copy.unavailableValue
                  )
                )
                .replace(
                  "{newPrice}",
                  formatOnlineRate(
                    match.onlinePrice,
                    locale,
                    copy.freePriceLabel,
                    copy.unavailableValue
                  )
                )
            );
            setSelectedSnapshot({
              id: match.id,
              onlinePrice: match.onlinePrice,
              startTime: match.startTime,
            });
          } else {
            setChangeNotice(null);
          }
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        if (!guardRef.current.isCurrent(token)) {
          return;
        }
        setSlotsError(copy.s04TimesErrorBody);
      } finally {
        if (guardRef.current.isCurrent(token)) {
          setIsLoadingSlots(false);
        }
      }
    },
    [
      copy.freePriceLabel,
      copy.s04SelectionChangedGone,
      copy.s04SelectionChangedPrice,
      copy.s04TimesErrorBody,
      copy.unavailableValue,
      locale,
      pitch.id,
      selectedDate,
      selectedSnapshot,
      source,
    ]
  );

  // Refresh availability when returning to the tab after a phone call (P08)
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible" && hasReturnedOnceRef.current) {
        void fetchSlotsForDate(selectedDate, simulateRefreshChange);
      } else if (document.visibilityState === "hidden") {
        hasReturnedOnceRef.current = true;
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [fetchSlotsForDate, selectedDate, simulateRefreshChange]);

  const handleDateChange = (nextDate: string) => {
    if (!nextDate || nextDate < todayIsoDate || nextDate > maxDate) {
      return;
    }
    setSelectedDate(nextDate);
    setSelectedSlotId(null);
    setSelectedSnapshot(null);
    setChangeNotice(null);
    setDialNotice(null);
    void fetchSlotsForDate(nextDate, simulateRefreshChange);
  };

  const handleSelectSlot = (slot: PlayerAvailableSlot) => {
    if (selectedSlotId === slot.id) {
      setSelectedSlotId(null);
      setSelectedSnapshot(null);
      setChangeNotice(null);
      return;
    }
    setSelectedSlotId(slot.id);
    setSelectedSnapshot({
      id: slot.id,
      onlinePrice: slot.onlinePrice,
      startTime: slot.startTime,
    });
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

  return (
    <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
      {/* Back navigation */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link
          href={localizePath(locale, "/explore")}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-3.5 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
        >
          <span aria-hidden="true" className="rtl:rotate-180">
            ←
          </span>
          <span>{copy.s04BackToExplore}</span>
        </Link>

        <span className="rounded-[var(--sf-radius-xs)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--sf-text)]">
          {formatSportLabel(pitch.sportType, locale)}
          {pitch.courtSize ? ` · ${formatCourtSizeLabel(pitch.courtSize, locale)}` : ""}
        </span>
      </div>

      {/* Main layout: Gallery & specs + sticky Call & Availability Summary */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_24.5rem] lg:items-start">
        <div className="min-w-0 space-y-6">
          {/* Heading */}
          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold text-[var(--sf-text)] sm:text-3xl">
              {pitch.name}
            </h1>
            <p className="text-sm text-[var(--sf-text-secondary)]">
              {pitch.venue.name ?? copy.unavailableValue} ·{" "}
              {formatCityLabel(pitch.venue.city, locale)}
              {pitch.venue.address ? ` — ${pitch.venue.address}` : ""}
            </p>
          </div>

          {/* Gallery with keyboard controls & missing-media fallback */}
          <section
            aria-label={copy.s04GalleryLabel}
            className="overflow-hidden rounded-[var(--sf-radius-hero)] border border-[var(--sf-divider)] bg-[var(--sf-surface)]"
          >
            <div className="relative aspect-[16/10] w-full bg-[var(--sf-surface-selected)]">
              {activeImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeImage.url}
                  alt={`${pitch.name} — ${activeImageIdx + 1}/${images.length}`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-[var(--sf-action)]">
                  <WhistleMark className="h-12 w-12 opacity-80" />
                  <p className="text-sm font-semibold">{copy.s04NoMediaLabel}</p>
                  <p className="text-xs text-[var(--sf-text-secondary)]">{pitch.name}</p>
                </div>
              )}

              {images.length > 1 ? (
                <div className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    aria-label={copy.s04PrevImage}
                    onClick={() =>
                      setActiveImageIdx((i) => (i - 1 + images.length) % images.length)
                    }
                    className="sf-touch-target inline-flex items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-call)]/90 px-3 text-xs font-semibold text-[var(--sf-on-call)] hover:bg-[var(--sf-call)]"
                  >
                    {copy.s04PrevImage}
                  </button>
                  <span className="sf-tabular rounded-[var(--sf-radius-control)] bg-[var(--sf-call)]/90 px-2.5 py-1 text-xs font-semibold text-[var(--sf-on-call)]">
                    <bdi dir="ltr">
                      {activeImageIdx + 1} / {images.length}
                    </bdi>
                  </span>
                  <button
                    type="button"
                    aria-label={copy.s04NextImage}
                    onClick={() => setActiveImageIdx((i) => (i + 1) % images.length)}
                    className="sf-touch-target inline-flex items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-call)]/90 px-3 text-xs font-semibold text-[var(--sf-on-call)] hover:bg-[var(--sf-call)]"
                  >
                    {copy.s04NextImage}
                  </button>
                </div>
              ) : null}
            </div>

            {images.length > 1 ? (
              <div className="flex gap-2 overflow-x-auto border-t border-[var(--sf-divider)] p-3">
                {images.map((img, idx) => (
                  <button
                    key={img.id}
                    type="button"
                    aria-label={`${copy.s04GalleryLabel} ${idx + 1}`}
                    aria-pressed={idx === activeImageIdx}
                    onClick={() => setActiveImageIdx(idx)}
                    className={twMerge(
                      "h-16 w-24 shrink-0 overflow-hidden rounded-[var(--sf-radius-control)] border-2 transition-colors",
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

          {/* Description & specifications */}
          <section className="rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-5 sm:p-6 space-y-5">
            <div className="space-y-2">
              <h2 className="text-lg font-bold text-[var(--sf-text)]">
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

            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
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
                      copy.unavailableValue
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
                      copy.unavailableValue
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
              <div className="space-y-2 border-t border-[var(--sf-divider)] pt-4">
                <h3 className="text-sm font-bold text-[var(--sf-text)]">
                  {copy.s04AmenitiesHeading}
                </h3>
                <ul className="flex flex-wrap gap-2">
                  {pitch.amenities.map((a) => (
                    <li
                      key={a}
                      className="rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--sf-text)]"
                    >
                      {formatAmenityLabel(a, locale)}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          {/* Venue address & context */}
          <section className="rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-5 sm:p-6 space-y-2">
            <h2 className="text-lg font-bold text-[var(--sf-text)]">
              {copy.s04VenueHeading}
            </h2>
            <p className="text-sm font-semibold text-[var(--sf-text)]">
              {pitch.venue.name ?? copy.unavailableValue}
            </p>
            <p className="text-sm text-[var(--sf-text-secondary)]">
              {formatCityLabel(pitch.venue.city, locale)}
              {pitch.venue.address ? ` · ${pitch.venue.address}` : ""}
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

        {/* Sticky Call & Availability Panel */}
        <aside
          aria-label={copy.s04AvailabilityHeading}
          className="space-y-4 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-5 lg:sticky lg:top-24"
          style={{ boxShadow: "var(--sf-shadow-nav)" }}
        >
          <div className="space-y-1 border-b border-[var(--sf-divider)] pb-3">
            <h2 className="text-lg font-bold text-[var(--sf-text)]">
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
                className="sf-touch-target inline-flex shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-3 text-sm font-bold text-[var(--sf-text)] disabled:border-dashed disabled:opacity-50"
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
                className="min-h-[44px] min-w-0 flex-1 rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-2.5 text-sm font-medium text-[var(--sf-text)]"
              />
              <button
                type="button"
                aria-label={copy.s04NextDay}
                disabled={selectedDate >= maxDate || isLoadingSlots}
                onClick={() => handleDateChange(addDaysIso(selectedDate, 1))}
                className="sf-touch-target inline-flex shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-3 text-sm font-bold text-[var(--sf-text)] disabled:border-dashed disabled:opacity-50"
              >
                <span aria-hidden="true" className="rtl:rotate-180">
                  ›
                </span>
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                isPending={isLoadingSlots}
                onClick={() => void fetchSlotsForDate(selectedDate, simulateRefreshChange)}
              >
                {copy.s04RefreshTimes}
              </Button>
              {source === "review_fixture" ? (
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[var(--sf-text-secondary)]">
                  <input
                    type="checkbox"
                    checked={simulateRefreshChange}
                    onChange={(e) => setSimulateRefreshChange(e.target.checked)}
                    className="h-4 w-4 accent-[var(--sf-action)]"
                  />
                  <span>{copy.s04SimulateChangeLabel}</span>
                </label>
              ) : null}
            </div>
          </div>

          {changeNotice ? (
            <InlineAlert
              tone="warning"
              title={copy.s04SelectionChangedTitle}
              description={changeNotice}
            />
          ) : null}

          {/* Slots selector */}
          <div className="space-y-2">
            {isLoadingSlots ? (
              <LoadingRegion label={copy.s04LoadingTimes} />
            ) : slotsError ? (
              <ErrorState
                title={copy.s04TimesErrorTitle}
                description={slotsError}
                retryLabel={copy.s02Retry}
                onRetry={() => void fetchSlotsForDate(selectedDate, simulateRefreshChange)}
              />
            ) : sortedSlots.length === 0 ? (
              <EmptyState
                title={copy.s04TimesEmptyTitle}
                description={copy.s04TimesEmptyBody}
                actionLabel={copy.s04NextDay}
                onAction={() => handleDateChange(addDaysIso(selectedDate, 1))}
              />
            ) : (
              <fieldset className="space-y-2">
                <legend className="sr-only">{copy.s04AvailabilityHeading}</legend>
                {sortedSlots.map((slot) => {
                  const isSelected = slot.id === selectedSlotId;
                  const actualText = slot.actualDate
                    ? formatDate(slot.actualDate, locale, {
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
                      aria-pressed={isSelected}
                      onClick={() => handleSelectSlot(slot)}
                      className={twMerge(
                        "flex w-full items-center justify-between gap-3 rounded-[var(--sf-radius-control)] border px-3.5 py-3 text-start transition-colors duration-[var(--sf-duration-select)]",
                        isSelected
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
                          {slot.isOvernightRollover ? (
                            <span className="font-semibold underline underline-offset-2">
                              {copy.s04OvernightBadge}
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <span className="sf-bidi-isolate sf-tabular shrink-0 text-sm font-bold">
                        {formatOnlineRate(
                          slot.onlinePrice,
                          locale,
                          copy.freePriceLabel,
                          copy.unavailableValue
                        )}
                      </span>
                    </button>
                  );
                })}
              </fieldset>
            )}
          </div>

          {/* Selected Slot Summary + Call CTA */}
          <div className="space-y-3 border-t border-[var(--sf-divider)] pt-4">
            {selectedSlot ? (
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
                      copy.unavailableValue
                    )}
                  </span>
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
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[var(--sf-radius-control)] bg-[var(--sf-call)] px-4 text-sm font-bold text-[var(--sf-on-call)] transition-opacity hover:opacity-95"
                >
                  <span>
                    {selectedSlot ? copy.s04CallCta : copy.s04CallGeneralCta}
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
      </div>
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
    <div className="rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-3">
      <dt className="text-[11px] font-medium text-[var(--sf-text-secondary)]">
        {label}
      </dt>
      <dd className="mt-1 text-sm font-bold text-[var(--sf-text)]">{value}</dd>
    </div>
  );
}
