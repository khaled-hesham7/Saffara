"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Button,
  EmptyState,
  ErrorState,
  InlineAlert,
  LoadingRegion,
  SelectField,
  Sheet,
  TextField,
  WhistleMark,
} from "@/components/suffara";
import { formatCurrency, formatNumber } from "@/lib/format";
import { createStaleResponseGuard } from "@/lib/results";
import type { Locale } from "@/i18n/config";
import type {
  ExplorePitchesQueryInput,
  ExplorePitchesResult,
} from "../adapters/types";
import { fetchExploreVenuesClient } from "../client/discovery-api";
import { getDiscoveryCopy } from "../copy";
import { MixedTitle } from "./MixedTitle";
import {
  buildExploreHref,
  formatCityLabel,
  formatCourtSizeLabel,
  formatSportLabel,
  formatSurfaceLabel,
  localizePath,
} from "../utils";

export interface ExploreClientProps {
  locale: Locale;
  initialFilters: ExplorePitchesQueryInput;
  initialResult: ExplorePitchesResult | null;
  initialError: string | null;
  initialSource: "live" | "review_fixture" | "unconfigured";
  todayIsoDate: string;
}

const SCROLL_STORAGE_KEY = "suffara_explore_scroll_v1";

function formatRate(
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

export function ExploreClient({
  locale,
  initialFilters,
  initialResult,
  initialError,
  initialSource,
  todayIsoDate,
}: ExploreClientProps) {
  const copy = getDiscoveryCopy(locale);

  const [applied, setApplied] = useState<ExplorePitchesQueryInput>(initialFilters);
  const [draft, setDraft] = useState<ExplorePitchesQueryInput>(initialFilters);
  const [result, setResult] = useState<ExplorePitchesResult | null>(initialResult);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError);
  const [lastFailedRequest, setLastFailedRequest] = useState<{
    readonly filters: ExplorePitchesQueryInput;
    readonly coords: { readonly lat: number; readonly lng: number } | null;
  } | null>(initialError ? { filters: initialFilters, coords: null } : null);
  const [source, setSource] = useState(initialSource);
  const [isLoading, setIsLoading] = useState(false);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);

  // Ephemeral session-only geolocation (NEVER persisted in URL or browser storage!)
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [locationStatus, setLocationStatus] = useState<"idle" | "busy" | "active" | "denied">("idle");

  const guardRef = useRef(createStaleResponseGuard());
  const abortRef = useRef<AbortController | null>(null);

  const currentExploreHref = buildExploreHref(locale, applied);
  const scrollKey = `${SCROLL_STORAGE_KEY}:${currentExploreHref}`;

  // Restore scroll position for the exact active filter/page URL when returning from S04
  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(scrollKey);
      if (saved) {
        const y = Number(saved);
        if (Number.isFinite(y) && y > 0) {
          window.scrollTo({ top: y, behavior: "instant" });
        }
        window.sessionStorage.removeItem(scrollKey);
      }
    } catch {
      // Ignore storage access errors in private contexts
    }
  }, [scrollKey]);

  const saveScrollPosition = () => {
    try {
      window.sessionStorage.setItem(scrollKey, String(window.scrollY));
    } catch {
      // Ignore storage access errors
    }
  };

  const fetchExplore = useCallback(
    async (
      nextFilters: ExplorePitchesQueryInput,
      nextCoords: { readonly lat: number; readonly lng: number } | null,
      updateUrl: boolean,
      bypassCache = false
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const token = guardRef.current.nextToken();

      setIsLoading(true);
      setErrorMsg(null);
      setApplied(nextFilters);

      if (updateUrl && typeof window !== "undefined") {
        // Use History API directly so filter/page updates do not trigger an RSC
        // navigation that would hard-fail to chrome-error when the network drops.
        const href = buildExploreHref(locale, nextFilters);
        window.history.replaceState(null, "", href);
      }

      try {
        const { ok, payload } = await fetchExploreVenuesClient({
          filters: nextFilters,
          coords: nextCoords ? { lat: nextCoords.lat, lng: nextCoords.lng } : null,
          bypassCache,
          signal: controller.signal,
        });

        if (!guardRef.current.isCurrent(token)) {
          return;
        }

        if (payload.source) {
          setSource(payload.source);
        }

        if (!ok || !payload.ok || !payload.data) {
          setLastFailedRequest({ filters: nextFilters, coords: nextCoords });
          setErrorMsg(payload?.error?.message ?? copy.s02ErrorBody);
          return;
        }

        setLastFailedRequest(null);
        setResult(payload.data);
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        if (!guardRef.current.isCurrent(token)) {
          return;
        }
        setLastFailedRequest({ filters: nextFilters, coords: nextCoords });
        setErrorMsg(copy.s02ErrorBody);
      } finally {
        if (guardRef.current.isCurrent(token)) {
          setIsLoading(false);
        }
      }
    },
    [copy.s02ErrorBody, locale]
  );

  const handleApply = (e?: React.FormEvent) => {
    e?.preventDefault();
    // Always reset page to 1 when filters change (P06)
    const next: ExplorePitchesQueryInput = { ...draft, page: 1 };
    setDraft(next);
    setFilterSheetOpen(false);
    void fetchExplore(next, coords, true);
  };

  const handleReset = () => {
    const clean: ExplorePitchesQueryInput = { page: 1 };
    setDraft(clean);
    setCoords(null);
    setLocationStatus("idle");
    setLocationNotice(null);
    setFilterSheetOpen(false);
    void fetchExplore(clean, null, true);
  };

  const removeFilterKey = (key: keyof ExplorePitchesQueryInput) => {
    const next: ExplorePitchesQueryInput =
      key === "date"
        ? {
            ...applied,
            date: undefined,
            time: undefined,
            timeFrom: undefined,
            timeTo: undefined,
            page: 1,
          }
        : { ...applied, [key]: undefined, page: 1 };
    setDraft(next);
    void fetchExplore(next, coords, true);
  };

  const handlePageChange = (nextPage: number) => {
    const next: ExplorePitchesQueryInput = { ...applied, page: nextPage };
    setDraft(next);
    void fetchExplore(next, coords, true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const requestLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationStatus("denied");
      setLocationNotice(copy.s02LocationUnsupported);
      return;
    }
    setLocationStatus("busy");
    setLocationNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextCoords = {
          lat: Number(pos.coords.latitude.toFixed(4)),
          lng: Number(pos.coords.longitude.toFixed(4)),
        };
        setCoords(nextCoords);
        setLocationStatus("active");
        setLocationNotice(copy.s02LocationActive);
        const next: ExplorePitchesQueryInput = { ...applied, sort: "distance", page: 1 };
        setDraft(next);
        void fetchExplore(next, nextCoords, true);
      },
      () => {
        setLocationStatus("denied");
        setLocationNotice(copy.s02LocationDenied);
      },
      { timeout: 8000, maximumAge: 60_000 }
    );
  };

  const clearLocation = () => {
    setCoords(null);
    setLocationStatus("idle");
    setLocationNotice(null);
    const next: ExplorePitchesQueryInput = {
      ...applied,
      sort: applied.sort === "distance" || applied.sort === "-distance" ? undefined : applied.sort,
      page: 1,
    };
    setDraft(next);
    void fetchExplore(next, null, true);
  };

  const activeChips: Array<{ key: keyof ExplorePitchesQueryInput; label: string }> = [];
  if (applied.search) activeChips.push({ key: "search", label: applied.search });
  if (applied.city)
    activeChips.push({ key: "city", label: formatCityLabel(applied.city, locale) });
  if (applied.sportType)
    activeChips.push({
      key: "sportType",
      label: formatSportLabel(applied.sportType, locale),
    });
  if (applied.surfaceType)
    activeChips.push({
      key: "surfaceType",
      label: formatSurfaceLabel(applied.surfaceType, locale),
    });
  if (applied.courtSize) activeChips.push({ key: "courtSize", label: applied.courtSize });
  if (typeof applied.isIndoor === "boolean")
    activeChips.push({
      key: "isIndoor",
      label: applied.isIndoor ? copy.s02IndoorYes : copy.s02IndoorNo,
    });
  if (applied.maxPrice !== undefined && applied.maxPrice !== null && String(applied.maxPrice) !== "")
    activeChips.push({
      key: "maxPrice",
      label: `${copy.s02MaxPriceLabel}: ${applied.maxPrice}`,
    });
  if (applied.date) activeChips.push({ key: "date", label: applied.date });
  if (applied.time) activeChips.push({ key: "time", label: applied.time });

  const hasInvalidTimeRange =
    Boolean(draft.timeFrom && draft.timeTo) && draft.timeTo! <= draft.timeFrom!;

  const filtersFields = (
    <div className="flex flex-col gap-4">
      <TextField
        label={copy.s02SearchLabel}
        placeholder={copy.s02SearchPlaceholder}
        value={draft.search ?? ""}
        onChange={(e) => setDraft((d) => ({ ...d, search: e.target.value || undefined }))}
      />

      <SelectField
        label={copy.s02CityLabel}
        value={draft.city ?? ""}
        onChange={(e) => setDraft((d) => ({ ...d, city: e.target.value || undefined }))}
        options={[
          { value: "", label: copy.s01QuickAllCities },
          { value: "Cairo", label: locale === "ar" ? "القاهرة" : "Cairo" },
          { value: "Giza", label: locale === "ar" ? "الجيزة" : "Giza" },
          { value: "Alexandria", label: locale === "ar" ? "الإسكندرية" : "Alexandria" },
        ]}
      />

      <SelectField
        label={copy.s02SportLabel}
        value={draft.sportType ?? ""}
        onChange={(e) =>
          setDraft((d) => ({ ...d, sportType: e.target.value || undefined }))
        }
        options={[
          { value: "", label: copy.s01QuickAllSports },
          { value: "football", label: locale === "ar" ? "كرة قدم" : "Football" },
          { value: "padel", label: locale === "ar" ? "بادل" : "Padel" },
        ]}
      />

      <div className="grid grid-cols-1 gap-3.5">
        <SelectField
          label={copy.s02SizeLabel}
          value={draft.courtSize ?? ""}
          onChange={(e) =>
            setDraft((d) => ({ ...d, courtSize: e.target.value || undefined }))
          }
          options={[
            { value: "", label: copy.s02IndoorAny },
            { value: "5x5", label: "5×5" },
            { value: "7x7", label: "7×7" },
            { value: "double", label: locale === "ar" ? "زوجي" : "Double" },
          ]}
        />
        <SelectField
          label={copy.s02IndoorLabel}
          value={
            draft.isIndoor === true ? "1" : draft.isIndoor === false ? "0" : ""
          }
          onChange={(e) =>
            setDraft((d) => ({
              ...d,
              isIndoor:
                e.target.value === "1" ? true : e.target.value === "0" ? false : undefined,
            }))
          }
          options={[
            { value: "", label: copy.s02IndoorAny },
            { value: "0", label: copy.s02IndoorNo },
            { value: "1", label: copy.s02IndoorYes },
          ]}
        />
      </div>

      <TextField
        label={copy.s02MaxPriceLabel}
        inputMode="numeric"
        value={draft.maxPrice !== undefined && draft.maxPrice !== null ? String(draft.maxPrice) : ""}
        onChange={(e) =>
          setDraft((d) => ({ ...d, maxPrice: e.target.value || undefined }))
        }
        placeholder="500"
      />

      <div className="space-y-1.5 border-t border-[var(--sf-divider)] pt-3">
        <label
          htmlFor="explore-date"
          className="block text-sm font-medium text-[var(--sf-text)]"
        >
          {copy.s02DateLabel}
        </label>
        <input
          id="explore-date"
          type="date"
          min={todayIsoDate}
          value={draft.date ?? ""}
          onChange={(e) =>
            setDraft((d) => ({
              ...d,
              date: e.target.value || undefined,
              time: e.target.value ? d.time : undefined,
              timeFrom: e.target.value ? d.timeFrom : undefined,
              timeTo: e.target.value ? d.timeTo : undefined,
            }))
          }
          className="min-h-[44px] w-full rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-3 text-sm text-[var(--sf-text)]"
        />
        <p className="text-xs leading-relaxed text-[var(--sf-text-secondary)]">
          {copy.s02OvernightNote}
        </p>
      </div>

      {draft.date ? (
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <label htmlFor="explore-from" className="block text-xs font-medium text-[var(--sf-text)]">
              {copy.s02TimeFromLabel}
            </label>
            <input
              id="explore-from"
              type="time"
              value={draft.timeFrom ?? ""}
              onChange={(e) =>
                setDraft((d) => ({ ...d, timeFrom: e.target.value || undefined, time: undefined }))
              }
              className="min-h-[44px] w-full rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-2.5 text-sm text-[var(--sf-text)]"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="explore-to" className="block text-xs font-medium text-[var(--sf-text)]">
              {copy.s02TimeToLabel}
            </label>
            <input
              id="explore-to"
              type="time"
              value={draft.timeTo ?? ""}
              onChange={(e) =>
                setDraft((d) => ({ ...d, timeTo: e.target.value || undefined, time: undefined }))
              }
              className="min-h-[44px] w-full rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-2.5 text-sm text-[var(--sf-text)]"
            />
          </div>
          {hasInvalidTimeRange ? (
            <p className="col-span-2 text-xs font-medium text-[var(--sf-danger)]">
              {locale === "ar"
                ? "يجب أن يكون وقت النهاية بعد وقت البداية."
                : "End time must be after start time."}
            </p>
          ) : null}
        </div>
      ) : null}

      <SelectField
        label={copy.s02SortLabel}
        value={draft.sort ?? ""}
        onChange={(e) => setDraft((d) => ({ ...d, sort: e.target.value || undefined }))}
        options={[
          { value: "", label: copy.s02SortNewest },
          { value: "name", label: copy.s02SortName },
          { value: "city", label: copy.s02SortCity },
          ...(coords ? [{ value: "distance", label: copy.s02SortDistance }] : []),
        ]}
      />

      {/* Optional opt-in geolocation */}
      <div className="space-y-2 border-t border-[var(--sf-divider)] pt-3">
        <Button
          type="button"
          variant="outline"
          fullWidth
          isPending={locationStatus === "busy"}
          onClick={coords ? clearLocation : requestLocation}
        >
          {coords ? copy.s02ClearLocation : copy.s02UseLocation}
        </Button>
        <p className="text-xs leading-relaxed text-[var(--sf-text-secondary)]">
          {locationNotice ?? copy.s02LocationNote}
        </p>
      </div>
    </div>
  );

  const filterActionButtons = (
    <>
      <Button
        type="submit"
        variant="primary"
        fullWidth
        disabled={hasInvalidTimeRange}
        isPending={isLoading}
      >
        {copy.s02ApplyFilters}
      </Button>
      <Button type="button" variant="quiet" fullWidth onClick={handleReset}>
        {copy.s02ResetFilters}
      </Button>
    </>
  );

  const filtersForm = (
    <form onSubmit={handleApply} className="flex flex-col gap-4">
      {filtersFields}
      <div className="flex flex-col gap-2 pt-2">{filterActionButtons}</div>
    </form>
  );

  const quickSports: Array<{ value: string | undefined; label: string }> = [
    { value: undefined, label: copy.s01QuickAllSports },
    { value: "football", label: locale === "ar" ? "كرة قدم" : "Football" },
    { value: "padel", label: locale === "ar" ? "بادل" : "Padel" },
  ];

  const quickCities: Array<{ value: string; label: string }> = [
    { value: "Cairo", label: locale === "ar" ? "القاهرة" : "Cairo" },
    { value: "Giza", label: locale === "ar" ? "الجيزة" : "Giza" },
    { value: "Alexandria", label: locale === "ar" ? "الإسكندرية" : "Alexandria" },
  ];

  const applyQuickPatch = (patch: Partial<ExplorePitchesQueryInput>) => {
    const next: ExplorePitchesQueryInput = { ...applied, ...patch, page: 1 };
    setDraft(next);
    void fetchExplore(next, coords, true);
  };

  return (
    <div className="w-full">
      {/* Clean white editorial page header with one-tap sport & city shortcut pills */}
      <div className="border-b border-[var(--sf-divider)] bg-[var(--sf-surface)]">
        <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <div className="flex flex-col gap-5">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[var(--sf-action)]">
                <span
                  aria-hidden="true"
                  className="inline-block h-[2px] w-6 bg-[var(--sf-campaign-accent)]"
                />
                <span>{copy.navExplore}</span>
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight text-[var(--sf-text)] sm:text-[2.125rem]">
                {copy.s02Title}
              </h1>
              <p className="max-w-[60ch] text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-[15px]">
                {copy.s02Subtitle}
              </p>
            </div>

            {/* One-tap quick filter strip */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {quickSports.map((sport) => {
                const isSelected = (applied.sportType ?? undefined) === sport.value;
                return (
                  <button
                    key={sport.value ?? "__all_sports"}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => applyQuickPatch({ sportType: sport.value })}
                    className={
                      isSelected
                        ? "inline-flex min-h-[38px] items-center rounded-full bg-[#062320] px-4 text-xs font-bold text-[#CBFA53] transition-colors sm:text-[13px]"
                        : "inline-flex min-h-[38px] items-center rounded-full border border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-4 text-xs font-semibold text-[var(--sf-text)] transition-colors hover:border-[var(--sf-action)]/50 hover:text-[var(--sf-action)] sm:text-[13px]"
                    }
                  >
                    {sport.label}
                  </button>
                );
              })}

              <span
                aria-hidden="true"
                className="mx-1 hidden h-5 w-px bg-[var(--sf-divider)] sm:inline-block"
              />

              {quickCities.map((city) => {
                const isSelected = applied.city === city.value;
                return (
                  <button
                    key={city.value}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() =>
                      applyQuickPatch({ city: isSelected ? undefined : city.value })
                    }
                    className={
                      isSelected
                        ? "inline-flex min-h-[38px] items-center rounded-full bg-[var(--sf-action)] px-4 text-xs font-bold text-white transition-colors sm:text-[13px]"
                        : "inline-flex min-h-[38px] items-center rounded-full border border-[var(--sf-divider)] bg-white px-4 text-xs font-semibold text-[var(--sf-text-secondary)] transition-colors hover:border-[var(--sf-action)]/50 hover:text-[var(--sf-action)] sm:text-[13px]"
                    }
                  >
                    {city.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-[var(--sf-container-public)] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[18.5rem_minmax(0,1fr)] lg:items-start lg:gap-8">
          {/* Crisp white sticky filter card with internal scroll & pinned actions */}
          <aside
            aria-label={copy.s02FiltersHeading}
            className="hidden rounded-[1.125rem] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-5 shadow-[0_6px_24px_rgba(6,35,32,0.04)] lg:sticky lg:top-[5.75rem] lg:flex lg:max-h-[calc(100svh-6.75rem)] lg:flex-col lg:overflow-hidden"
          >
            <div className="mb-4 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--sf-divider)] pb-3">
              <h2 className="text-sm font-extrabold text-[var(--sf-text)]">
                {copy.s02FiltersHeading}
              </h2>
              {activeChips.length > 0 ? (
                <button
                  type="button"
                  onClick={handleReset}
                  className="text-xs font-bold text-[var(--sf-action)] hover:underline"
                >
                  {copy.s02ResetFilters}
                </button>
              ) : null}
            </div>
            <form onSubmit={handleApply} className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pe-2 pb-4 [scrollbar-width:thin] [scrollbar-color:rgba(12,74,66,0.25)_transparent]">
                {filtersFields}
              </div>
              <div className="flex shrink-0 flex-col gap-2 border-t border-[var(--sf-divider)] bg-[var(--sf-surface)] pt-3">
                {filterActionButtons}
              </div>
            </form>
          </aside>

          {/* Results column */}
          <section aria-label={copy.s02Title} className="min-w-0 space-y-5">
            {/* Result count bar + mobile filter trigger aligned cleanly on one row */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-3">
                <p
                  role="status"
                  aria-live="polite"
                  className="text-sm font-extrabold text-[var(--sf-text)] sm:text-[15px]"
                >
                  {isLoading ? (
                    copy.s02UpdatingLabel
                  ) : errorMsg || source === "unconfigured" ? null : result ? (
                    <>
                      {copy.s02ResultCountPrefix}{" "}
                      <span className="sf-tabular text-[var(--sf-action)]">
                        {formatNumber(result.pagination.total, locale)}
                      </span>{" "}
                      {locale === "en" && result.pagination.total === 1
                        ? "venue"
                        : copy.s02ResultCountUnit}
                    </>
                  ) : null}
                </p>

                <div className="flex shrink-0 items-center gap-2">
                  {activeChips.length > 0 ? (
                    <button
                      type="button"
                      onClick={handleReset}
                      className="hidden text-xs font-bold text-[var(--sf-action)] underline underline-offset-4 hover:text-[var(--sf-action-hover)] lg:inline-block"
                    >
                      {copy.s02ResetFilters}
                    </button>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[38px] px-3.5 text-xs lg:hidden"
                    onClick={() => setFilterSheetOpen(true)}
                  >
                    {copy.s02OpenFilters}
                    {activeChips.length > 0 ? ` (${activeChips.length})` : ""}
                  </Button>
                </div>
              </div>

              <p className="text-xs leading-relaxed text-[var(--sf-text-secondary)]">
                {copy.s02IndicativePriceNote}{" "}
                {activeChips.length > 1 ? copy.s02PartialCoverageNote : ""}
              </p>
            </div>

            {activeChips.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {activeChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    aria-label={`${copy.s02RemoveFilterPrefix}: ${chip.label}`}
                    onClick={() => removeFilterKey(chip.key)}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-[var(--sf-action)]/30 bg-[var(--sf-surface-selected)] px-3.5 text-xs font-bold text-[var(--sf-action)] transition-colors hover:bg-white"
                  >
                    <span>{chip.label}</span>
                    <span aria-hidden="true">×</span>
                  </button>
                ))}
              </div>
            ) : null}

          {/* States */}
          {source === "unconfigured" ? (
            <div className="rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6">
              <InlineAlert
                tone="info"
                title={copy.s02UnconfiguredTitle}
                description={copy.s02UnconfiguredBody}
              />
            </div>
          ) : errorMsg ? (
            <div className="rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6">
              <ErrorState
                title={copy.s02ErrorTitle}
                description={errorMsg}
                retryLabel={copy.s02Retry}
                onRetry={() => {
                  const target = lastFailedRequest ?? {
                    filters: applied,
                    coords,
                  };
                  void fetchExplore(target.filters, target.coords, false, true);
                }}
              />
            </div>
          ) : isLoading && !result ? (
            <div className="rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6">
              <LoadingRegion label={copy.s02UpdatingLabel} />
            </div>
          ) : !result || result.venues.length === 0 ? (
            <div className="rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6">
              <EmptyState
                title={copy.s02EmptyTitle}
                description={copy.s02EmptyBody}
                actionLabel={copy.s02ResetFilters}
                onAction={handleReset}
              />
            </div>
          ) : (
            <div className={isLoading ? "space-y-6 opacity-70 transition-opacity" : "space-y-6"}>
              {result.venues.map((venue) => (
                <article
                  key={venue.id}
                  className="overflow-hidden rounded-[1.125rem] border border-[var(--sf-divider)] bg-[var(--sf-surface)] transition-all duration-200 hover:border-[var(--sf-action)]/30 hover:shadow-[0_12px_32px_rgba(6,35,32,0.06)]"
                >
                  {/* Venue header — tinted crisp strip separating venue identity from courts */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--sf-divider)] bg-[#F7FAF8] px-4 py-3.5 sm:px-6 sm:py-4">
                    <div className="min-w-0 space-y-0.5">
                      <h2 className="text-base font-extrabold text-[var(--sf-text)] sm:text-lg">
                        <MixedTitle text={venue.name} />
                      </h2>
                      <p className="text-xs text-[var(--sf-text-secondary)]">
                        <span>{formatCityLabel(venue.city, locale)}</span>
                        {venue.address ? (
                          <>
                            {" · "}
                            <bdi dir="auto">{venue.address}</bdi>
                          </>
                        ) : null}
                        {typeof venue.distanceKm === "number" ? (
                          <>
                            {" · "}
                            <span className="sf-tabular font-semibold text-[var(--sf-action)]">
                              {formatNumber(venue.distanceKm, locale)} {copy.s02DistanceKmUnit}
                            </span>
                          </>
                        ) : null}
                      </p>
                    </div>

                    <div className="shrink-0 rounded-[var(--sf-radius-control)] border border-[var(--sf-action)]/15 bg-white px-3 py-1.5 text-start sm:text-end">
                      <span className="block text-[10px] font-semibold text-[var(--sf-text-secondary)]">
                        {copy.s02StartingFrom}
                      </span>
                      <span className="sf-bidi-isolate sf-tabular text-[15px] font-extrabold text-[var(--sf-action)]">
                        {formatRate(
                          venue.startingPrice,
                          locale,
                          copy.freePriceLabel,
                          copy.unavailableValue,
                          venue.currency ?? "EGP"
                        )}
                      </span>
                    </div>
                  </div>

                  {/* Individual pitches — hairline rows with rich hover & dark emerald placeholder */}
                  <div className="divide-y divide-[var(--sf-divider)]">
                    {venue.pitches.map((pitch) => {
                      const detailParams = new URLSearchParams();
                      if (applied.date) {
                        detailParams.set("date", applied.date);
                      }
                      // Preserve validated filters & pagination on return (never includes coords!)
                      detailParams.set("return_to", currentExploreHref);
                      const detailHref = localizePath(
                        locale,
                        `/pitches/${pitch.id}?${detailParams.toString()}`
                      );
                      return (
                        <div
                          key={pitch.id}
                          className="group grid grid-cols-1 gap-4 px-4 py-4 transition-colors hover:bg-[#FCFDFC] sm:grid-cols-[minmax(9.5rem,24%)_minmax(0,1fr)_auto] sm:items-center sm:gap-5 sm:px-6 sm:py-5"
                        >
                          {/* Pitch photo or branded dark-emerald court placeholder */}
                          <Link
                            href={detailHref}
                            onClick={saveScrollPosition}
                            tabIndex={-1}
                            aria-hidden="true"
                            className="relative block aspect-[16/9] w-full overflow-hidden rounded-[0.875rem] bg-[#062320] sm:aspect-[4/3]"
                          >
                            {pitch.primaryImageUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={pitch.primaryImageUrl}
                                alt=""
                                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                              />
                            ) : (
                              <div className="relative flex h-full flex-col items-center justify-center gap-2 overflow-hidden bg-[#062320] px-2 text-center">
                                {/* Subtle pitch geometry lines */}
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-3 rounded-[4px] border border-white/10"
                                />
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute h-14 w-14 rounded-full border border-white/10"
                                />
                                <span className="relative z-10 inline-flex h-10 w-10 items-center justify-center rounded-[28%] bg-[#CBFA53] text-[#062320]">
                                  <WhistleMark className="h-6 w-6" />
                                </span>
                                <span className="relative z-10 text-[11px] font-bold text-[#CBE2D8]">
                                  {formatSportLabel(pitch.sportType, locale)}
                                </span>
                              </div>
                            )}
                          </Link>

                          <div className="min-w-0 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="text-[15px] font-extrabold leading-snug text-[var(--sf-text)] sm:text-[17px]">
                                <Link
                                  href={detailHref}
                                  onClick={saveScrollPosition}
                                  className="transition-colors hover:text-[var(--sf-action)] hover:underline"
                                >
                                  <MixedTitle text={pitch.name} />
                                </Link>
                              </h3>
                              <span className="inline-flex items-center rounded-full bg-[#EAF5F0] px-2.5 py-0.5 text-[11px] font-bold text-[#062320]">
                                {formatSportLabel(pitch.sportType, locale)}
                              </span>
                            </div>

                            <p className="text-xs font-medium text-[var(--sf-text-secondary)]">
                              {[
                                formatCourtSizeLabel(pitch.courtSize, locale),
                                formatSurfaceLabel(pitch.surfaceType, locale),
                                pitch.isIndoor ? copy.s04IndoorLabel : copy.s04OutdoorLabel,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>

                            {/* Aligned day/night online rates with hairline divider */}
                            <dl className="inline-flex items-center gap-4 pt-0.5">
                              <div>
                                <dt className="text-[11px] font-medium text-[var(--sf-text-secondary)]">
                                  {copy.s02DayRate}
                                </dt>
                                <dd className="sf-bidi-isolate sf-tabular text-sm font-extrabold text-[var(--sf-text)]">
                                  {formatRate(
                                    pitch.onlineDayPrice,
                                    locale,
                                    copy.freePriceLabel,
                                    copy.unavailableValue,
                                    pitch.currency ?? venue.currency ?? "EGP"
                                  )}
                                </dd>
                              </div>
                              <span
                                aria-hidden="true"
                                className="h-7 w-px bg-[var(--sf-divider)]"
                              />
                              <div>
                                <dt className="text-[11px] font-medium text-[var(--sf-text-secondary)]">
                                  {copy.s02NightRate}
                                </dt>
                                <dd className="sf-bidi-isolate sf-tabular text-sm font-extrabold text-[var(--sf-text)]">
                                  {formatRate(
                                    pitch.onlineNightPrice,
                                    locale,
                                    copy.freePriceLabel,
                                    copy.unavailableValue,
                                    pitch.currency ?? venue.currency ?? "EGP"
                                  )}
                                </dd>
                              </div>
                            </dl>
                          </div>

                          <div className="sm:self-center">
                            <Link
                              href={detailHref}
                              onClick={saveScrollPosition}
                              className="sf-touch-target inline-flex w-full items-center justify-center gap-1.5 rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-5 text-sm font-bold text-[var(--sf-on-action)] transition-colors duration-[var(--sf-duration-hover)] hover:bg-[var(--sf-action-hover)] sm:w-auto sm:whitespace-nowrap"
                            >
                              <span>{copy.s02ViewPitchAndTimes}</span>
                              <span aria-hidden="true" className="text-xs rtl:rotate-180">
                                →
                              </span>
                            </Link>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </article>
              ))}

              {/* Pagination */}
              {result.pagination.lastPage > 1 ? (
                <nav
                  aria-label="Pagination"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] px-4 py-3"
                >
                  <Button
                    type="button"
                    variant="outline"
                    disabled={result.pagination.currentPage <= 1 || isLoading}
                    onClick={() => handlePageChange(result.pagination.currentPage - 1)}
                  >
                    {copy.s02PrevPage}
                  </Button>
                  <span className="sf-tabular text-sm font-semibold text-[var(--sf-text)]">
                    {copy.s02PageIndicator
                      .replace("{current}", formatNumber(result.pagination.currentPage, locale))
                      .replace("{last}", formatNumber(result.pagination.lastPage, locale))}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={
                      result.pagination.currentPage >= result.pagination.lastPage || isLoading
                    }
                    onClick={() => handlePageChange(result.pagination.currentPage + 1)}
                  >
                    {copy.s02NextPage}
                  </Button>
                </nav>
              ) : null}
            </div>
          )}
          </section>
        </div>
      </div>

      {/* Mobile filter drawer */}
      <Sheet
        isOpen={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        side="start"
        title={copy.s02FiltersHeading}
        closeLabel={copy.navClose}
      >
        {filtersForm}
      </Sheet>
    </div>
  );
}
