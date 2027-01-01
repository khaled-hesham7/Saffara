"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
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
import { buildAuthHref } from "@/features/identity/routing";
import { createCheckoutAction } from "@/actions/checkout/create-checkout-action";
import { findUniqueMatchingHold } from "@/features/checkout/adapters/booking-adapter";
import { fetchPlayerBookingsPageClient } from "@/features/checkout/client/booking-api";
import {
  compareBookingAgainstQuote,
  doesQuoteMatchSelection,
  type ComparablePeriodSchedule,
  type ComparableQuoteSummary,
} from "@/features/checkout/quote-comparison";
import {
  fetchSlotQuoteClient,
  type ClientQuoteError,
  type ClientSlotQuote,
} from "@/features/checkout/client/quote-api";
import {
  PriceReviewPanel,
  type CheckoutUiNotice,
} from "@/features/checkout/components/PriceReviewPanel";
import { getPriceReviewCopy } from "@/features/checkout/copy";
import type { Locale } from "@/i18n/config";
import type {
  PlayerAvailableSlotsResult,
  PlayerPitchDetail,
} from "../adapters/types";
import { fetchPlayingDateAvailabilityClient } from "../client/discovery-api";
import { getDiscoveryCopy } from "../copy";
import {
  clearGuestSelectionDraft,
  isDraftMatchingContext,
  normalizeDraftClock,
  persistActiveGuestSelection,
  readGuestSelectionDraft,
  registerActiveSelectionProvider,
  saveGuestSelectionDraft,
  type GuestSelectionDraftInput,
} from "../selection-draft";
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
  acceptSnapshotPrices,
  createSnapshotFromRange,
  evaluateRangeToggle,
  filterExactContinuationSlots,
  getPendingPriceIssues,
  getSlotInstantBounds,
  revalidateSlotRange,
  sortSlotsChronologically,
  summarizeSlotRange,
  type RevalidatedSlotIssue,
  type SlotRangeSnapshotItem,
} from "../slot-range";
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
  /** Minimal role classification for M08 draft isolation & restoration (zero PII). */
  authRole?: "guest" | "player" | "other";
  /** Optional non-sensitive opaque session boundary key so identity swaps clear open quotes. */
  sessionKey?: string | null;
  source: "live" | "review_fixture" | "unconfigured";
}

type VerificationState = "idle" | "verifying" | "verified" | "failed" | "needs_review";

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
  authRole = "guest",
  sessionKey = null,
  source,
}: PitchDetailClientProps) {
  const router = useRouter();
  const copy = getDiscoveryCopy(locale);
  const priceCopy = getPriceReviewCopy(locale);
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

  const [selectedRange, setSelectedRange] = useState<SlotRangeSnapshotItem[]>([]);
  const [continuationDate, setContinuationDate] = useState<string | null>(null);
  const [continuationPayload, setContinuationPayload] =
    useState<PlayingDateAvailabilityPayload | null>(null);
  const [continuationFailed, setContinuationFailed] = useState(false);
  const [isLoadingContinuation, setIsLoadingContinuation] = useState(false);
  const [continuationError, setContinuationError] = useState<string | null>(null);
  const [rangeNotice, setRangeNotice] = useState<{
    readonly tone: "info" | "warning";
    readonly text: string;
  } | null>(null);
  const [revalidationIssues, setRevalidationIssues] = useState<RevalidatedSlotIssue[]>([]);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");
  const [verificationState, setVerificationState] =
    useState<VerificationState>("idle");
  // Availability verification is tracked strictly independently of price acknowledgement.
  const [availabilityStatus, setAvailabilityStatus] = useState<
    "idle" | "verifying" | "verified" | "failed"
  >("idle");
  const [dialNotice, setDialNotice] = useState<string | null>(null);
  const [simulateRefreshChange, setSimulateRefreshChange] = useState(false);
  const [simulatePriorDayFail, setSimulatePriorDayFail] = useState(false);
  const [simulateCurrentDayFail, setSimulateCurrentDayFail] = useState(false);

  const sessionBoundary = `${authRole}:${sessionKey ?? ""}:${pitch.id}`;
  const [quoteSession, setQuoteSession] = useState({
    boundary: sessionBoundary,
    epoch: 0,
  });
  if (quoteSession.boundary !== sessionBoundary) {
    setQuoteSession((prev) => ({
      boundary: sessionBoundary,
      epoch: prev.epoch + 1,
    }));
  }

  const [quoteState, setQuoteState] = useState<{
    readonly epoch: number;
    readonly boundary: string | null;
    readonly selectionKey: string | null;
    readonly status: "idle" | "loading" | "ready" | "error";
    readonly quote: ClientSlotQuote | null;
    readonly error: ClientQuoteError | null;
  }>({
    epoch: 0,
    boundary: null,
    selectionKey: null,
    status: "idle",
    quote: null,
    error: null,
  });
  const [isStartingCheckout, setIsStartingCheckout] = useState(false);
  const [checkoutNotice, setCheckoutNotice] = useState<CheckoutUiNotice | null>(null);
  // P2-B / P2-F: Keep confirmed and unresolved checkout attempts independent of quote refreshes!
  const [confirmedHold, setConfirmedHold] = useState<{
    readonly epoch: number;
    readonly boundary: string;
    readonly selectionKey: string;
    readonly bookingCode: string;
    readonly redirectPath: string;
  } | null>(null);
  const [unresolvedCheckout, setUnresolvedCheckout] = useState<{
    readonly epoch: number;
    readonly boundary: string;
    readonly selectionKey: string;
    readonly pitchId: number;
    readonly orderedSlotIds: readonly number[];
    readonly expectedSlots: readonly ComparablePeriodSchedule[];
    readonly reviewedBaseline: ComparableQuoteSummary;
    readonly attemptStartedAtMs: number;
    readonly checkState: "idle" | "checking" | "not_found" | "ambiguous" | "error";
  } | null>(null);

  const guardRef = useRef(createStaleResponseGuard());
  const continuationGuardRef = useRef(createStaleResponseGuard());
  const quoteGuardRef = useRef(createStaleResponseGuard());
  const reconcileGuardRef = useRef(createStaleResponseGuard());
  const checkoutAttemptRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const continuationAbortRef = useRef<AbortController | null>(null);
  const quoteAbortRef = useRef<AbortController | null>(null);
  const reconcileAbortRef = useRef<AbortController | null>(null);
  const inFlightCheckoutRef = useRef(false);
  const hasReturnedOnceRef = useRef(false);
  const selectedDateRef = useRef(selectedDate);
  const recoveredDraftKeyRef = useRef<string | null>(null);

  const resetQuote = useCallback(() => {
    quoteAbortRef.current?.abort();
    quoteGuardRef.current.nextToken();
    reconcileAbortRef.current?.abort();
    reconcileGuardRef.current.nextToken();
    checkoutAttemptRef.current += 1;
    inFlightCheckoutRef.current = false;
    setIsStartingCheckout(false);
    setCheckoutNotice(null);
    setConfirmedHold(null);
    setUnresolvedCheckout(null);
    setQuoteState({
      epoch: quoteSession.epoch,
      boundary: null,
      selectionKey: null,
      status: "idle",
      quote: null,
      error: null,
    });
  }, [quoteSession.epoch]);

  // Abort & invalidate any in-flight quote or reconciliation on unmount or identity/role/pitch transition
  useEffect(() => {
    const quoteGuard = quoteGuardRef.current;
    const reconcileGuard = reconcileGuardRef.current;
    return () => {
      quoteAbortRef.current?.abort();
      quoteGuard.nextToken();
      reconcileAbortRef.current?.abort();
      reconcileGuard.nextToken();
    };
  }, []);

  useEffect(() => {
    quoteAbortRef.current?.abort();
    quoteGuardRef.current.nextToken();
    reconcileAbortRef.current?.abort();
    reconcileGuardRef.current.nextToken();
  }, [authRole, sessionBoundary]);

  // Discard any in-flight or displayed private quote immediately when another tab
  // signs out OR signs in (without clearing intentional M08 guest drafts on signed_in).
  useEffect(() => {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
      return;
    }
    const ch = new BroadcastChannel("suffara_auth_events");
    ch.onmessage = (evt) => {
      if (evt?.data?.type === "signed_out" || evt?.data?.type === "signed_in") {
        resetQuote();
      }
    };
    return () => {
      ch.close();
    };
  }, [resetQuote]);

  useEffect(() => {
    selectedDateRef.current = selectedDate;
  }, [selectedDate]);

  const buildCurrentPitchAuthPath = useCallback((): string => {
    const params = new URLSearchParams();
    params.set("date", selectedDate);
    if (typeof window !== "undefined") {
      const existing = new URLSearchParams(window.location.search);
      const rawReturn = existing.get("return_to");
      if (rawReturn) {
        params.set("return_to", rawReturn);
      }
    } else if (returnToHref && returnToHref !== localizePath(locale, "/explore")) {
      params.set("return_to", returnToHref);
    }
    return `${localizePath(locale, `/pitches/${pitch.id}`)}?${params.toString()}`;
  }, [locale, pitch.id, returnToHref, selectedDate]);

  const syncPlayingDateInUrl = useCallback(
    (nextDate: string, mode: "push" | "replace") => {
      if (typeof window === "undefined") return;
      const url = new URL(window.location.href);
      url.searchParams.set("date", nextDate);
      const nextHref = `${url.pathname}${url.search}${url.hash}`;
      const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (nextHref === currentHref) return;
      if (mode === "push") {
        window.history.pushState(null, "", nextHref);
      } else {
        window.history.replaceState(null, "", nextHref);
      }
      window.dispatchEvent(new Event("suffara:url-change"));
    },
    []
  );

  const buildSelectionDraftInput = useCallback((): GuestSelectionDraftInput | null => {
    if (selectedRange.length === 0) {
      return null;
    }
    return {
      pitchId: pitch.id,
      playingDate: selectedDate,
      orderedSlotIds: selectedRange.map((item) => item.id),
      operatingDates: selectedRange.map((item) => item.operatingDate),
      slotActualDates: selectedRange.map((item) => item.actualDate),
      slotEndActualDates: selectedRange.map((item) => item.endActualDate),
      slotStartTimes: selectedRange.map((item) => item.startTime),
      slotEndTimes: selectedRange.map((item) => item.endTime),
      // Persist the last EXPLICITLY accepted baseline (not an unaccepted display price!)
      // while preserving 0 and null accurately.
      expectedPriceHints: selectedRange.map((item) =>
        typeof item.lastAcceptedPrice === "number" &&
        Number.isFinite(item.lastAcceptedPrice)
          ? item.lastAcceptedPrice
          : null
      ),
      expectedCurrencyHints: selectedRange.map(
        (item) => item.lastAcceptedCurrency ?? pitch.currency ?? "EGP"
      ),
    };
  }, [pitch.currency, pitch.id, selectedDate, selectedRange]);

  // Register active guest selection provider so Navbar/Mobile/Footer player auth links
  // persist ONLY intentional selections without leaking state across pitches.
  useEffect(() => {
    if (authRole !== "guest" || selectedRange.length === 0) {
      return;
    }
    return registerActiveSelectionProvider(buildSelectionDraftInput);
  }, [authRole, buildSelectionDraftInput, selectedRange.length]);

  const visibleSlots = availability ? availability.slots : [];
  const selectedSlots = useMemo(
    () => selectedRange.map((item) => item.slot),
    [selectedRange]
  );
  const rangeSummary = useMemo(
    () => summarizeSlotRange(selectedSlots, pitch.currency ?? "EGP"),
    [selectedSlots, pitch.currency]
  );
  const selectedIndexById = useMemo(() => {
    const map = new Map<number, number>();
    selectedRange.forEach((item, idx) => map.set(item.id, idx));
    return map;
  }, [selectedRange]);

  const continuationSlots = useMemo(() => {
    if (!continuationPayload || !continuationDate) {
      return [] as ResolvedPlayingSlot[];
    }
    // Only render FRESH slots actually present in continuationPayload.slots.
    // Never fall back to a stale selectedRange snapshot item after confirmed removal.
    const selectedIdsFromNext = new Set(
      selectedRange
        .filter((item) => item.actualDate === continuationDate)
        .map((item) => item.id)
    );
    const freshAlreadySelected = continuationPayload.slots.filter((s) =>
      selectedIdsFromNext.has(s.id)
    );
    const exactNewMatches = filterExactContinuationSlots(
      selectedSlots,
      continuationPayload.slots
    );
    const byId = new Map<number, ResolvedPlayingSlot>();
    for (const s of [...freshAlreadySelected, ...exactNewMatches]) {
      byId.set(s.id, s);
    }
    return sortSlotsChronologically(Array.from(byId.values()));
  }, [continuationPayload, continuationDate, selectedRange, selectedSlots]);

  const canOfferMidnightContinuation =
    rangeSummary !== null &&
    rangeSummary.midnightContinuationDate !== null &&
    rangeSummary.midnightContinuationDate <= maxDate &&
    (continuationDate !== rangeSummary.midnightContinuationDate || continuationFailed);

  // Only render the after-midnight continuation card (and any empty/error claim inside it)
  // when an active selection actually reaches that continuation date — never when the
  // selection is empty during a failed primary read or before a new selection after retry.
  const hasRelevantMidnightCard =
    continuationDate !== null &&
    selectedRange.length > 0 &&
    rangeSummary !== null &&
    (rangeSummary.midnightContinuationDate === continuationDate ||
      selectedRange.some((item) => item.actualDate === continuationDate));

  const hasOnlyPriceChangeIssues =
    availabilityStatus === "verified" &&
    revalidationIssues.length > 0 &&
    revalidationIssues.every((issue) => issue.kind === "price_changed");

  // Time-specific CTA is ONLY enabled when availability is verified AND zero pending review issues remain!
  const isSelectionVerifiedAndCallReady =
    selectedRange.length > 0 &&
    rangeSummary !== null &&
    selectedSlots.every((slot) => isSlotSelectable(slot)) &&
    availabilityStatus === "verified" &&
    verificationState === "verified" &&
    revalidationIssues.length === 0;

  const dialable = isDialablePhone(pitch.venue.phone);
  const images = pitch.images;
  const activeImage = images[activeImageIdx] ?? null;

  const partialReasonsText =
    availability && availability.coverageStatus === "partial"
      ? getPartialReasonText(availability.partialReasons, copy)
      : "";

  const formatSlotWindow = useCallback(
    (startTime: string, endTime: string) =>
      `${formatTime(startTime, locale, "player")} – ${formatTime(endTime, locale, "player")}`,
    [locale]
  );

  const fetchSlotsForDate = useCallback(
    async (
      targetDate: string,
      useSimulatedChange = false,
      useSimulatedPriorFail = false,
      useSimulatedCurrentFail = false,
      overrideRange?: SlotRangeSnapshotItem[]
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const token = guardRef.current.nextToken();

      const activeRange = overrideRange ?? selectedRange;
      const isRevalidatingActiveRange =
        activeRange.length > 0 &&
        (targetDate === selectedDate || activeRange.some((item) => item.actualDate === targetDate));

      setIsLoadingSlots(true);
      setSlotsError(null);
      const c = getDiscoveryCopy(locale);
      if (isRevalidatingActiveRange) {
        // P1-a: Always invalidate displayed & in-flight quotes whenever availability refreshes
        resetQuote();
        setAvailabilityStatus("verifying");
        setVerificationState("verifying");
      }

      try {
        // Fetch primary target date, any continuation date inside activeRange,
        // and any already-loaded continuation date so unselected stale midnight options are always revalidated.
        const datesToRefresh = new Set<string>([targetDate]);
        if (isRevalidatingActiveRange) {
          for (const item of activeRange) {
            datesToRefresh.add(item.actualDate);
          }
        }
        if (continuationDate && !overrideRange) {
          datesToRefresh.add(continuationDate);
        }

        const fetchedByDate = new Map<string, PlayingDateAvailabilityPayload | null>();
        let primaryErrorMessage: string | null = null;

        await Promise.all(
          Array.from(datesToRefresh).map(async (d) => {
            try {
              const res = await fetchPlayingDateAvailabilityClient({
                pitchId: pitch.id,
                playingDate: d,
                signal: controller.signal,
                simulateRefreshChange: useSimulatedChange,
                simulatePriorDayFail: useSimulatedPriorFail,
                simulateCurrentDayFail: useSimulatedCurrentFail,
                isReviewFixture: source === "review_fixture",
              });
              if (res.ok && res.payload.ok && res.payload.data) {
                fetchedByDate.set(d, res.payload.data);
              } else {
                if (d === targetDate) {
                  primaryErrorMessage = res.payload?.error?.message ?? null;
                }
                fetchedByDate.set(d, null);
              }
            } catch {
              fetchedByDate.set(d, null);
            }
          })
        );

        if (!guardRef.current.isCurrent(token)) {
          return;
        }

        const primaryData = fetchedByDate.get(targetDate) ?? null;
        if (!primaryData) {
          setSlotsError(primaryErrorMessage ?? c.s04TimesErrorBody);
          if (isRevalidatingActiveRange) {
            setAvailabilityStatus("failed");
            setVerificationState("failed");
          }
          return;
        }

        setAvailability(primaryData);

        if (continuationDate && fetchedByDate.has(continuationDate)) {
          const updatedCont = fetchedByDate.get(continuationDate);
          if (updatedCont) {
            setContinuationPayload(updatedCont);
            setContinuationFailed(false);
          } else {
            // Distinguish failed continuation read from confirmed removal.
            setContinuationFailed(true);
          }
        }

        if (isRevalidatingActiveRange) {
          const reval = revalidateSlotRange(
            activeRange,
            fetchedByDate,
            pitch.currency ?? "EGP"
          );
          setSelectedRange([...reval.nextSnapshot]);
          setRevalidationIssues([...reval.issues]);

          const hasUnverified = reval.issues.some((i) => i.kind === "unverified");
          const hasInvalidated = reval.issues.some(
            (i) => i.kind === "gone" || i.kind === "details_changed"
          );

          if (reval.status === "verified") {
            setAvailabilityStatus("verified");
            setVerificationState("verified");
          } else if (reval.status === "unverified" || hasUnverified) {
            setAvailabilityStatus("failed");
            setVerificationState("failed");
          } else if (hasInvalidated) {
            setAvailabilityStatus("failed");
            setVerificationState("needs_review");
          } else {
            // Pure price change: availability is verified, price review still required.
            setAvailabilityStatus("verified");
            setVerificationState("needs_review");
          }
        } else {
          setAvailabilityStatus("idle");
          setVerificationState("idle");
          setRevalidationIssues([]);
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        if (!guardRef.current.isCurrent(token)) {
          return;
        }
        setSlotsError(c.s04TimesErrorBody);
        if (isRevalidatingActiveRange) {
          setAvailabilityStatus("failed");
          setVerificationState("failed");
        }
      } finally {
        if (guardRef.current.isCurrent(token)) {
          setIsLoadingSlots(false);
        }
      }
    },
    [
      continuationDate,
      locale,
      pitch.currency,
      pitch.id,
      resetQuote,
      selectedDate,
      selectedRange,
      source,
    ]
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

  const handleClearSelection = () => {
    abortRef.current?.abort();
    guardRef.current.nextToken();
    continuationAbortRef.current?.abort();
    continuationGuardRef.current.nextToken();
    resetQuote();
    clearGuestSelectionDraft();
    setIsLoadingSlots(false);
    setSelectedRange([]);
    setContinuationDate(null);
    setContinuationPayload(null);
    setContinuationFailed(false);
    setContinuationError(null);
    setIsLoadingContinuation(false);
    setRangeNotice(null);
    setRevalidationIssues([]);
    setAvailabilityStatus("idle");
    setVerificationState("idle");
    setDialNotice(null);
    setLiveAnnouncement(copy.s04LiveRangeCleared);
  };

  const applyDateChange = useCallback(
    (nextDate: string, syncHistory: "push" | "none") => {
      if (
        !nextDate ||
        !isValidIsoCalendarDate(nextDate) ||
        nextDate < todayIsoDate ||
        nextDate > maxDate
      ) {
        return;
      }
      if (syncHistory === "push") {
        clearGuestSelectionDraft();
        syncPlayingDateInUrl(nextDate, "push");
      }
      continuationAbortRef.current?.abort();
      continuationGuardRef.current.nextToken();
      resetQuote();
      setSelectedDate(nextDate);
      setSelectedRange([]);
      setContinuationDate(null);
      setContinuationPayload(null);
      setContinuationFailed(false);
      setContinuationError(null);
      setIsLoadingContinuation(false);
      setRangeNotice(null);
      setRevalidationIssues([]);
      setAvailabilityStatus("idle");
      setVerificationState("idle");
      setDialNotice(null);
      void fetchSlotsForDate(
        nextDate,
        simulateRefreshChange,
        simulatePriorDayFail,
        simulateCurrentDayFail,
        []
      );
    },
    [
      fetchSlotsForDate,
      maxDate,
      resetQuote,
      simulateCurrentDayFail,
      simulatePriorDayFail,
      simulateRefreshChange,
      syncPlayingDateInUrl,
      todayIsoDate,
    ]
  );

  const handleDateChange = (nextDate: string) => {
    applyDateChange(nextDate, "push");
  };

  // Sync browser Back/Forward date navigation without pushing duplicate history entries
  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const rawDate = params.get("date")?.trim();
      const targetDate =
        rawDate && isValidIsoCalendarDate(rawDate) && rawDate >= todayIsoDate && rawDate <= maxDate
          ? rawDate
          : initialDate;
      if (targetDate !== selectedDateRef.current) {
        applyDateChange(targetDate, "none");
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [applyDateChange, initialDate, maxDate, todayIsoDate]);

  // Recover & strictly revalidate a matching guest selection draft when an active player returns
  useEffect(() => {
    if (authRole === "other") {
      clearGuestSelectionDraft();
      return;
    }
    if (authRole !== "player") {
      return;
    }
    const key = `${pitch.id}:${initialDate}`;
    if (recoveredDraftKeyRef.current === key) {
      return;
    }
    const draft = readGuestSelectionDraft();
    if (!draft) {
      return;
    }
    if (!isDraftMatchingContext(draft, pitch.id, initialDate)) {
      // Discard unrelated drafts when arriving at a different pitch or date
      // so revisiting the old URL can never replay a stale selection.
      clearGuestSelectionDraft();
      return;
    }

    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    const token = guardRef.current.nextToken();

    const actualDatesToFetch = Array.from(
      new Set<string>([draft.playingDate, ...draft.slotActualDates])
    ).sort();
    const extraDates = actualDatesToFetch.filter((d) => d !== draft.playingDate);
    const targetContinuationDate = extraDates[0] ?? null;

    let cancelled = false;

    const runRecovery = async () => {
      setIsLoadingSlots(true);
      setAvailabilityStatus("verifying");
      setVerificationState("verifying");
      setSlotsError(null);
      setRangeNotice(null);

      const fetchedByDate = new Map<string, PlayingDateAvailabilityPayload | null>();
      let primaryErrorMessage: string | null = null;

      await Promise.all(
        actualDatesToFetch.map(async (d) => {
          try {
            const res = await fetchPlayingDateAvailabilityClient({
              pitchId: pitch.id,
              playingDate: d,
              signal: controller.signal,
              isReviewFixture: source === "review_fixture",
            });
            if (res.ok && res.payload.ok && res.payload.data) {
              fetchedByDate.set(d, res.payload.data);
            } else {
              if (d === draft.playingDate) {
                primaryErrorMessage = res.payload?.error?.message ?? null;
              }
              fetchedByDate.set(d, null);
            }
          } catch {
            fetchedByDate.set(d, null);
          }
        })
      );

      if (cancelled || !guardRef.current.isCurrent(token)) {
        return;
      }

      recoveredDraftKeyRef.current = key;
      clearGuestSelectionDraft();
      setIsLoadingSlots(false);

      const c = getDiscoveryCopy(locale);
      const primaryPayload = fetchedByDate.get(draft.playingDate) ?? null;
      if (primaryPayload) {
        setAvailability(primaryPayload);
      } else {
        // Always invalidate the stale initial primary list when recovery's fresh
        // read fails (offline, parse error, or missing error message) so clicking
        // stale slots can never masquerade as a verified fresh selection.
        setAvailability(null);
        setSlotsError(primaryErrorMessage ?? c.s04TimesErrorBody);
      }

      if (targetContinuationDate) {
        const contData = fetchedByDate.get(targetContinuationDate) ?? null;
        setContinuationDate(targetContinuationDate);
        if (contData) {
          setContinuationPayload(contData);
          setContinuationFailed(false);
        } else {
          setContinuationFailed(true);
        }
      }
      const fallbackCurrency = pitch.currency ?? "EGP";
      const missingOrFailed = actualDatesToFetch.some(
        (d) => !fetchedByDate.get(d)
      );

      const resolvedSlots: ResolvedPlayingSlot[] = [];
      let invalidated = false;
      const currencies = new Set<string>();

      for (let i = 0; i < draft.orderedSlotIds.length; i++) {
        const expectedId = draft.orderedSlotIds[i];
        const expectedOp = draft.operatingDates[i];
        const expectedAct = draft.slotActualDates[i];
        const expectedEndAct = draft.slotEndActualDates[i];
        const expectedStart = normalizeDraftClock(draft.slotStartTimes[i]);
        const expectedEnd = normalizeDraftClock(draft.slotEndTimes[i]);
        const payload = fetchedByDate.get(expectedAct) ?? null;
        if (!payload) {
          continue;
        }
        const fresh = payload.slots.find((s) => s.id === expectedId) ?? null;
        const freshBounds = fresh ? getSlotInstantBounds(fresh) : null;
        const freshStart = fresh ? normalizeDraftClock(fresh.startTime) : null;
        const freshEnd = fresh ? normalizeDraftClock(fresh.endTime) : null;
        const freshEndAct = freshBounds?.endActualDate ?? fresh?.endActualDate ?? null;
        if (
          !fresh ||
          !isSlotSelectable(fresh) ||
          (fresh.operatingDate ?? expectedAct) !== expectedOp ||
          (fresh.actualDate ?? expectedAct) !== expectedAct ||
          freshStart !== expectedStart ||
          freshEnd !== expectedEnd ||
          freshEndAct !== expectedEndAct
        ) {
          invalidated = true;
          continue;
        }
        if (payload.pitch.id !== draft.pitchId) {
          invalidated = true;
          continue;
        }
        currencies.add((fresh.currency ?? fallbackCurrency).trim().toUpperCase());
        resolvedSlots.push(fresh);
      }

      if (missingOrFailed) {
        setRevalidationIssues([]);
        setAvailabilityStatus("failed");
        setVerificationState("failed");
        setRangeNotice({ tone: "warning", text: c.s04SelectionRecoveryFailed });
        return;
      }

      if (
        invalidated ||
        resolvedSlots.length !== draft.orderedSlotIds.length ||
        currencies.size > 1
      ) {
        setRevalidationIssues([]);
        setAvailabilityStatus("failed");
        setVerificationState("needs_review");
        setRangeNotice({ tone: "warning", text: c.s04SelectionRecoveryChanged });
        return;
      }

      // Verify exact adjacency across the entire restored range (never silently shorten!)
      let orderedRange: readonly ResolvedPlayingSlot[] = [];
      for (const slot of resolvedSlots) {
        const toggle = evaluateRangeToggle(orderedRange, slot, {
          expectedPitchId: pitch.id,
          candidatePitchId: pitch.id,
        });
        if (toggle.action === "rejected") {
          setRevalidationIssues([]);
          setAvailabilityStatus("failed");
          setVerificationState("needs_review");
          setRangeNotice({ tone: "warning", text: c.s04SelectionRecoveryChanged });
          return;
        }
        orderedRange = toggle.range;
      }

      // Build snapshot with untrusted draft price hints strictly as review baseline
      const baselineSnapshot: SlotRangeSnapshotItem[] = createSnapshotFromRange(
        orderedRange,
        draft.playingDate,
        fallbackCurrency
      ).map((item) => {
        const idx = draft.orderedSlotIds.indexOf(item.id);
        const hintPrice = idx >= 0 ? draft.expectedPriceHints[idx] : item.onlinePrice;
        const hintCurrency = idx >= 0 ? draft.expectedCurrencyHints[idx] : item.currency;
        return {
          ...item,
          lastAcceptedPrice: hintPrice,
          lastAcceptedCurrency: hintCurrency ?? fallbackCurrency,
        };
      });

      const pendingPriceIssues = getPendingPriceIssues(
        baselineSnapshot,
        fallbackCurrency
      );

      setSelectedRange(baselineSnapshot);
      setRevalidationIssues(pendingPriceIssues);
      setAvailabilityStatus("verified");

      if (pendingPriceIssues.length > 0) {
        setVerificationState("needs_review");
        setRangeNotice({ tone: "warning", text: c.s04ReviewRequiredTitle });
      } else {
        setVerificationState("verified");
        setRangeNotice({ tone: "info", text: c.s04SelectionRestoredTitle });
      }
    };

    void runRecovery();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [authRole, initialDate, locale, pitch.currency, pitch.id, source]);

  const handleLoadAfterMidnight = async () => {
    const targetNextDate = rangeSummary?.midnightContinuationDate;
    if (!targetNextDate || targetNextDate > maxDate) {
      return;
    }
    continuationAbortRef.current?.abort();
    const controller = new AbortController();
    continuationAbortRef.current = controller;
    const token = continuationGuardRef.current.nextToken();

    setIsLoadingContinuation(true);
    setContinuationError(null);
    setRangeNotice(null);
    try {
      const { ok, payload } = await fetchPlayingDateAvailabilityClient({
        pitchId: pitch.id,
        playingDate: targetNextDate,
        signal: controller.signal,
        isReviewFixture: source === "review_fixture",
      });
      if (!continuationGuardRef.current.isCurrent(token)) {
        return;
      }
      if (!ok || !payload.ok || !payload.data) {
        setContinuationError(payload?.error?.message ?? copy.s04AfterMidnightError);
        return;
      }
      setContinuationDate(targetNextDate);
      setContinuationPayload(payload.data);
      setContinuationFailed(false);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
      if (!continuationGuardRef.current.isCurrent(token)) {
        return;
      }
      setContinuationError(copy.s04AfterMidnightError);
    } finally {
      if (continuationGuardRef.current.isCurrent(token)) {
        setIsLoadingContinuation(false);
      }
    }
  };

  const resolveFreshSlot = (slot: ResolvedPlayingSlot): ResolvedPlayingSlot | null => {
    const primaryMatch = availability?.slots.find((s) => s.id === slot.id) ?? null;
    if (primaryMatch) {
      return isSlotSelectable(primaryMatch) && primaryMatch.actualDate !== null
        ? primaryMatch
        : null;
    }
    if (!continuationFailed && continuationPayload) {
      const contMatch = continuationPayload.slots.find((s) => s.id === slot.id) ?? null;
      if (contMatch) {
        return isSlotSelectable(contMatch) && contMatch.actualDate !== null
          ? contMatch
          : null;
      }
    }
    return null;
  };

  const handleSelectSlot = (slot: ResolvedPlayingSlot) => {
    // Only fresh, currently eligible data may start or extend a verified selection.
    const freshSlot = resolveFreshSlot(slot);

    // If the previous snapshot has invalidated slots (gone / details_changed),
    // clicking a genuinely fresh eligible slot starts a clean new selection.
    const hasInvalidatedSnapshot = revalidationIssues.some(
      (issue) => issue.kind === "gone" || issue.kind === "details_changed"
    );
    if (hasInvalidatedSnapshot) {
      if (!freshSlot) {
        return;
      }
      const freshSnapshot = createSnapshotFromRange(
        [freshSlot],
        selectedDate,
        pitch.currency ?? "EGP"
      );
      setSelectedRange(freshSnapshot);
      resetQuote();
      setRevalidationIssues([]);
      setRangeNotice(null);
      setDialNotice(null);
      setAvailabilityStatus("verified");
      setVerificationState("verified");
      const nextSummary = summarizeSlotRange(
        freshSnapshot.map((s) => s.slot),
        pitch.currency ?? "EGP"
      );
      if (nextSummary) {
        setLiveAnnouncement(
          copy.s04LiveRangeSelected
            .replace("{range}", formatSlotWindow(nextSummary.startTime, nextSummary.endTime))
            .replace("{duration}", String(nextSummary.totalDurationMinutes))
        );
      }
      return;
    }

    if (!freshSlot) {
      const msg = copy.s04RangeRejectUnavailable;
      setRangeNotice({ tone: "warning", text: msg });
      setLiveAnnouncement("");
      return;
    }

    const outcome = evaluateRangeToggle(selectedSlots, freshSlot);
    if (outcome.action === "rejected") {
      const msg =
        outcome.reason === "gap"
          ? copy.s04RangeRejectGap
          : outcome.reason === "overlap"
          ? copy.s04RangeRejectOverlap
          : outcome.reason === "middle_split"
          ? copy.s04RangeRejectMiddleSplit
          : copy.s04RangeRejectUnavailable;
      setRangeNotice({ tone: "warning", text: msg });
      // InlineAlert already renders role="status" / "alert"; clear sr-only live region to avoid double announcements.
      setLiveAnnouncement("");
      return;
    }

    // Preserve lastAcceptedPrice / lastAcceptedCurrency for all retained slots
    // so adding or trimming unchanged slots never silently accepts a pending price change.
    const nextSnapshot = createSnapshotFromRange(
      outcome.range,
      selectedDate,
      pitch.currency ?? "EGP",
      selectedRange
    );
    setSelectedRange(nextSnapshot);
    resetQuote();
    setRangeNotice(null);
    setDialNotice(null);

    if (nextSnapshot.length === 0) {
      clearGuestSelectionDraft();
      setRevalidationIssues([]);
      setAvailabilityStatus("idle");
      setVerificationState("idle");
      setLiveAnnouncement(copy.s04LiveRangeCleared);
      return;
    }

    // Preserve ALL non-price issues (unverified / gone / details_changed) for any retained slot,
    // and never let adding or trimming a retained range override a failed or in-flight verification!
    // When starting a brand-new selection from scratch (selectedSlots.length === 0) with no primary
    // day error, evaluate the fresh verified selection on its own rather than inheriting an abandoned
    // recovery failure.
    const retainedIds = new Set(nextSnapshot.map((s) => s.id));
    const retainedNonPriceIssues = revalidationIssues.filter(
      (issue) => issue.kind !== "price_changed" && retainedIds.has(issue.snapshot.id)
    );
    const pendingPriceIssues = getPendingPriceIssues(
      nextSnapshot,
      pitch.currency ?? "EGP"
    );
    const nextIssues = [...retainedNonPriceIssues, ...pendingPriceIssues];
    const stillHasUnverified = retainedNonPriceIssues.some((i) => i.kind === "unverified");
    const stillHasInvalidated = retainedNonPriceIssues.some(
      (i) => i.kind === "gone" || i.kind === "details_changed"
    );

    setRevalidationIssues(nextIssues);

    const nextAvailability: "idle" | "verifying" | "verified" | "failed" =
      stillHasUnverified || stillHasInvalidated
        ? "failed"
        : availabilityStatus === "verifying"
        ? "verifying"
        : selectedSlots.length === 0 && !slotsError
        ? "verified"
        : availabilityStatus === "failed"
        ? "failed"
        : "verified";
    setAvailabilityStatus(nextAvailability);

    if (stillHasUnverified || nextAvailability === "failed") {
      setVerificationState("failed");
    } else if (nextAvailability === "verifying") {
      setVerificationState("verifying");
    } else if (nextIssues.length > 0) {
      setVerificationState("needs_review");
    } else {
      setVerificationState("verified");
    }

    const nextSummary = summarizeSlotRange(
      nextSnapshot.map((s) => s.slot),
      pitch.currency ?? "EGP"
    );
    if (nextSummary) {
      const formattedRange = formatSlotWindow(nextSummary.startTime, nextSummary.endTime);
      const template =
        outcome.action === "trimmed_start" || outcome.action === "trimmed_end"
          ? copy.s04LiveRangeTrimmed
          : copy.s04LiveRangeSelected;
      setLiveAnnouncement(
        template
          .replace("{range}", formattedRange)
          .replace("{duration}", String(nextSummary.totalDurationMinutes))
      );
    }
  };

  const handleConfirmUpdatedPrices = () => {
    // Price acknowledgement must NEVER override a failed, in-flight, or unverified availability state!
    if (!hasOnlyPriceChangeIssues || availabilityStatus !== "verified") {
      return;
    }
    resetQuote();
    setSelectedRange((prev) => acceptSnapshotPrices(prev, pitch.currency ?? "EGP"));
    setRevalidationIssues([]);
    setVerificationState("verified");
    setRangeNotice(null);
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

  const currentSelectionKey = useMemo(
    () =>
      selectedRange
        .map(
          (item) =>
            `${item.id}@${item.operatingDate}:${item.actualDate}-${item.endActualDate}:${item.startTime}-${item.endTime}`
        )
        .join("|"),
    [selectedRange]
  );

  const canQuoteSelection =
    isSelectionVerifiedAndCallReady &&
    rangeSummary !== null &&
    selectedRange.length >= 1 &&
    selectedRange.length <= 1440 &&
    rangeSummary.distinctOperatingDates.length === 1;

  const hasDifferentOperatingDates =
    isSelectionVerifiedAndCallReady &&
    rangeSummary !== null &&
    selectedRange.length > 1 &&
    rangeSummary.distinctOperatingDates.length > 1;

  const hasRangeTooLarge =
    isSelectionVerifiedAndCallReady && selectedRange.length > 1440;

  const handleRequestQuote = useCallback(
    async (requestedSnapshot: readonly SlotRangeSnapshotItem[]) => {
      if (
        authRole !== "player" ||
        !isSelectionVerifiedAndCallReady ||
        requestedSnapshot.length === 0 ||
        requestedSnapshot.length > 1440
      ) {
        return;
      }
      const distinctOps = new Set(requestedSnapshot.map((s) => s.operatingDate));
      if (distinctOps.size !== 1) {
        return;
      }

      const orderedIds = requestedSnapshot.map((s) => s.id);
      const anchorSlotId = orderedIds[0];
      const requestSelectionKey = requestedSnapshot
        .map(
          (item) =>
            `${item.id}@${item.operatingDate}:${item.actualDate}-${item.endActualDate}:${item.startTime}-${item.endTime}`
        )
        .join("|");

      quoteAbortRef.current?.abort();
      const controller = new AbortController();
      quoteAbortRef.current = controller;
      const token = quoteGuardRef.current.nextToken();

      const requestEpoch = quoteSession.epoch;
      // P2-F / P2-G: Refreshing quote must NEVER clear an unresolved, confirmed, or schedule-changed notice!
      setCheckoutNotice((prev) =>
        prev?.kind === "ambiguous" ||
        prev?.kind === "confirmed" ||
        prev?.kind === "schedule_changed"
          ? prev
          : null
      );
      setQuoteState({
        epoch: requestEpoch,
        boundary: sessionBoundary,
        selectionKey: requestSelectionKey,
        status: "loading",
        quote: null,
        error: null,
      });
      try {
        const res = await fetchSlotQuoteClient(anchorSlotId, {
          slotIds: orderedIds.length > 1 ? orderedIds : undefined,
          signal: controller.signal,
        });
        if (!quoteGuardRef.current.isCurrent(token)) {
          return;
        }
        if (res.ok) {
          // Verify every returned quote period strictly against the player's verified selection (P2-G)
          const expectedSchedule: ComparablePeriodSchedule[] = requestedSnapshot.map(
            (expected) => ({
              id: expected.id,
              operatingDate: expected.operatingDate,
              startTime: expected.startTime.trim().slice(0, 5),
              endTime: expected.endTime.trim().slice(0, 5),
              durationMinutes: getSlotInstantBounds(expected.slot)?.durationMinutes ?? 60,
            })
          );
          if (!doesQuoteMatchSelection(res.data, expectedSchedule)) {
            setQuoteState({
              epoch: requestEpoch,
              boundary: sessionBoundary,
              selectionKey: requestSelectionKey,
              status: "error",
              quote: null,
              error: {
                code: "malformed_response",
                status: 502,
                retryable: false,
                retryAfterMs: null,
              },
            });
            return;
          }

          setQuoteState({
            epoch: requestEpoch,
            boundary: sessionBoundary,
            selectionKey: requestSelectionKey,
            status: "ready",
            quote: res.data,
            error: null,
          });
        } else {
          setQuoteState({
            epoch: requestEpoch,
            boundary: sessionBoundary,
            selectionKey: requestSelectionKey,
            status: "error",
            quote: null,
            error: res.error,
          });
        }
      } catch (err) {
        if (err instanceof Error && err.name === "AbortError") {
          return;
        }
        if (!quoteGuardRef.current.isCurrent(token)) {
          return;
        }
        setQuoteState({
          epoch: requestEpoch,
          boundary: sessionBoundary,
          selectionKey: requestSelectionKey,
          status: "error",
          quote: null,
          error: {
            code: "network_error",
            status: 0,
            retryable: true,
            retryAfterMs: null,
          },
        });
      }
    },
    [
      authRole,
      isSelectionVerifiedAndCallReady,
      quoteSession.epoch,
      sessionBoundary,
    ]
  );

  const activeQuoteState =
    authRole === "player" &&
    canQuoteSelection &&
    currentSelectionKey.length > 0 &&
    quoteState.epoch === quoteSession.epoch &&
    quoteState.boundary === sessionBoundary &&
    quoteState.selectionKey === currentSelectionKey
      ? quoteState
      : {
          epoch: quoteSession.epoch,
          boundary: null,
          selectionKey: null,
          status: "idle" as const,
          quote: null,
          error: null,
        };

  const activeConfirmedHold =
    confirmedHold &&
    confirmedHold.epoch === quoteSession.epoch &&
    confirmedHold.boundary === sessionBoundary &&
    confirmedHold.selectionKey === currentSelectionKey
      ? confirmedHold
      : null;

  const activeUnresolvedCheckout =
    unresolvedCheckout &&
    unresolvedCheckout.epoch === quoteSession.epoch &&
    unresolvedCheckout.boundary === sessionBoundary &&
    unresolvedCheckout.selectionKey === currentSelectionKey
      ? unresolvedCheckout
      : null;

  const effectiveCheckoutNotice: CheckoutUiNotice | null = activeConfirmedHold
    ? {
        kind: "confirmed",
        bookingCode: activeConfirmedHold.bookingCode,
        redirectPath: activeConfirmedHold.redirectPath,
      }
    : activeUnresolvedCheckout
    ? {
        kind: "ambiguous",
        checkState: activeUnresolvedCheckout.checkState,
      }
    : checkoutNotice;

  const handleStartCheckout = useCallback(async () => {
    const q = activeQuoteState.quote;
    if (
      inFlightCheckoutRef.current ||
      activeConfirmedHold !== null ||
      activeUnresolvedCheckout !== null ||
      checkoutNotice?.kind === "schedule_changed" ||
      authRole !== "player" ||
      !canQuoteSelection ||
      activeQuoteState.status !== "ready" ||
      !q ||
      selectedRange.length === 0
    ) {
      return;
    }

    // P2-G: Always build period schedule from verified player selection (never from a drifted quote).
    const expectedSchedule: ComparablePeriodSchedule[] = selectedRange.map((item) => ({
      id: item.id,
      operatingDate: item.operatingDate,
      startTime: item.startTime.trim().slice(0, 5),
      endTime: item.endTime.trim().slice(0, 5),
      durationMinutes: getSlotInstantBounds(item.slot)?.durationMinutes ?? 60,
    }));

    if (!doesQuoteMatchSelection(q, expectedSchedule)) {
      setCheckoutNotice({ kind: "schedule_changed" });
      return;
    }

    const requestEpoch = quoteSession.epoch;
    const requestBoundary = sessionBoundary;
    const requestSelectionKey = currentSelectionKey;
    const requestToken = quoteGuardRef.current.nextToken();
    const attemptId = ++checkoutAttemptRef.current;
    const attemptStartedAtMs = Date.now();
    const expectedSlots = expectedSchedule.map((sched, idx) => ({
      ...sched,
      priceMinorUnits:
        q.slots?.[idx]?.priceMinorUnits ??
        (selectedRange.length === 1 ? q.totalMinorUnits : 0),
    }));
    const reviewedBaseline: ComparableQuoteSummary = {
      slotIds: selectedRange.map((s) => s.id),
      periodCount: selectedRange.length,
      durationMinutes: expectedSchedule.reduce((acc, s) => acc + s.durationMinutes, 0),
      currency: q.currency,
      totalMinorUnits: q.totalMinorUnits,
      depositMinorUnits: q.depositMinorUnits,
      slots: expectedSlots,
    };

    inFlightCheckoutRef.current = true;
    setIsStartingCheckout(true);
    setCheckoutNotice(null);

    try {
      const res = await createCheckoutAction({
        locale,
        pitchId: pitch.id,
        operatingDate: selectedRange[0].operatingDate,
        orderedSlotIds: selectedRange.map((s) => s.id),
        reviewedQuote: {
          currency: q.currency,
          precision: q.precision,
          totalMinorUnits: q.totalMinorUnits,
          depositMinorUnits: q.depositMinorUnits,
          remainingMinorUnits: q.remainingMinorUnits,
          cancellationDeadlineHours: q.cancellationDeadlineHours,
          slotPricesMinorUnits: q.slots
            ? q.slots.map((item) => item.priceMinorUnits)
            : [],
          slots: expectedSlots,
        },
      });

      if (!quoteGuardRef.current.isCurrent(requestToken)) {
        return;
      }

      if (res.status === "created" || res.status === "recovered") {
        // P2-B: Keep checkout permanently locked until navigation commits or selection resets!
        clearGuestSelectionDraft();
        setConfirmedHold({
          epoch: requestEpoch,
          boundary: requestBoundary,
          selectionKey: requestSelectionKey,
          bookingCode: res.booking.bookingCode,
          redirectPath: res.redirectPath,
        });
        setCheckoutNotice({
          kind: "confirmed",
          bookingCode: res.booking.bookingCode,
          redirectPath: res.redirectPath,
        });
        router.push(res.redirectPath);
        return;
      }

      if (res.status === "review_changed") {
        inFlightCheckoutRef.current = false;
        // P2-G: Validate the refreshed review_changed quote against the player's actual selection!
        if (!doesQuoteMatchSelection(res.freshQuote, expectedSchedule)) {
          setCheckoutNotice({ kind: "schedule_changed" });
          return;
        }
        setQuoteState({
          epoch: requestEpoch,
          boundary: requestBoundary,
          selectionKey: requestSelectionKey,
          status: "ready",
          quote: res.freshQuote,
          error: null,
        });
        setCheckoutNotice({ kind: "review_changed" });
        return;
      }

      if (res.status === "ambiguous") {
        inFlightCheckoutRef.current = false;
        setUnresolvedCheckout({
          epoch: requestEpoch,
          boundary: requestBoundary,
          selectionKey: requestSelectionKey,
          pitchId: pitch.id,
          orderedSlotIds: selectedRange.map((s) => s.id),
          expectedSlots: expectedSchedule,
          reviewedBaseline,
          attemptStartedAtMs: res.attemptStartedAtMs,
          checkState: "idle",
        });
        setCheckoutNotice({ kind: "ambiguous", checkState: "idle" });
        return;
      }

      if (res.status === "error") {
        inFlightCheckoutRef.current = false;
        setCheckoutNotice({ kind: "error", code: res.code });
      }
    } catch {
      if (!quoteGuardRef.current.isCurrent(requestToken)) {
        return;
      }
      inFlightCheckoutRef.current = false;
      setUnresolvedCheckout({
        epoch: requestEpoch,
        boundary: requestBoundary,
        selectionKey: requestSelectionKey,
        pitchId: pitch.id,
        orderedSlotIds: selectedRange.map((s) => s.id),
        expectedSlots: expectedSchedule,
        reviewedBaseline,
        attemptStartedAtMs,
        checkState: "idle",
      });
      setCheckoutNotice({ kind: "ambiguous", checkState: "idle" });
    } finally {
      // P2-B: Guard old finally callbacks from clearing a newer attempt!
      if (checkoutAttemptRef.current === attemptId) {
        setIsStartingCheckout(false);
      }
    }
  }, [
    activeConfirmedHold,
    activeQuoteState.quote,
    activeQuoteState.status,
    activeUnresolvedCheckout,
    authRole,
    canQuoteSelection,
    checkoutNotice?.kind,
    currentSelectionKey,
    locale,
    pitch.id,
    quoteSession.epoch,
    router,
    selectedRange,
    sessionBoundary,
  ]);

  const handleCheckAmbiguousStatus = useCallback(async () => {
    const target = activeUnresolvedCheckout;
    if (!target || target.checkState === "checking") {
      return;
    }

    // P2-H: Abort & guard recovery checks against sign-out, sign-in, account/selection swap, or unmount
    reconcileAbortRef.current?.abort();
    const controller = new AbortController();
    reconcileAbortRef.current = controller;
    const reconcileToken = reconcileGuardRef.current.nextToken();

    setUnresolvedCheckout((prev) =>
      prev &&
      prev.epoch === target.epoch &&
      prev.boundary === target.boundary &&
      prev.selectionKey === target.selectionKey
        ? { ...prev, checkState: "checking" }
        : prev
    );

    const candidates = [];
    let failed = false;
    try {
      for (let page = 1; page <= 3; page++) {
        const res = await fetchPlayerBookingsPageClient({
          page,
          perPage: 50,
          signal: controller.signal,
        });
        if (!reconcileGuardRef.current.isCurrent(reconcileToken)) {
          return;
        }
        if (!res.ok) {
          failed = true;
          break;
        }
        candidates.push(...res.data.items);
        const match = findUniqueMatchingHold(candidates, {
          pitchId: target.pitchId,
          orderedSlotIds: target.orderedSlotIds,
          expectedSlots: target.expectedSlots,
          attemptStartedAtMs: target.attemptStartedAtMs,
        });
        if (match.status === "unique") {
          if (!reconcileGuardRef.current.isCurrent(reconcileToken)) {
            return;
          }
          // P2-I: Compare recovered hold against original reviewed monetary baseline!
          const mismatches = compareBookingAgainstQuote(
            match.booking,
            target.reviewedBaseline,
            target.pitchId
          );
          const baseDest = localizePath(locale, `/bookings/${match.booking.id}`);
          const dest =
            mismatches.length > 0 ? `${baseDest}?notice=price_mismatch` : baseDest;
          setUnresolvedCheckout(null);
          setConfirmedHold({
            epoch: target.epoch,
            boundary: target.boundary,
            selectionKey: target.selectionKey,
            bookingCode: match.booking.bookingCode,
            redirectPath: dest,
          });
          router.push(dest);
          return;
        }
        if (match.status === "ambiguous") {
          if (!reconcileGuardRef.current.isCurrent(reconcileToken)) {
            return;
          }
          setUnresolvedCheckout((prev) =>
            prev &&
            prev.epoch === target.epoch &&
            prev.boundary === target.boundary &&
            prev.selectionKey === target.selectionKey
              ? { ...prev, checkState: "ambiguous" }
              : prev
          );
          return;
        }
        if (page >= res.data.lastPage) {
          break;
        }
      }
    } catch (err) {
      if (
        (err instanceof Error && err.name === "AbortError") ||
        !reconcileGuardRef.current.isCurrent(reconcileToken)
      ) {
        return;
      }
      failed = true;
    }

    if (!reconcileGuardRef.current.isCurrent(reconcileToken)) {
      return;
    }
    setUnresolvedCheckout((prev) =>
      prev &&
      prev.epoch === target.epoch &&
      prev.boundary === target.boundary &&
      prev.selectionKey === target.selectionKey
        ? { ...prev, checkState: failed ? "error" : "not_found" }
        : prev
    );
  }, [activeUnresolvedCheckout, locale, router]);

  const showMobileSelectionBar =
    dialable &&
    Boolean(pitch.venue.phone) &&
    isSelectionVerifiedAndCallReady &&
    rangeSummary !== null;

  const formatRangeTotalText = (summary: NonNullable<typeof rangeSummary>) => {
    if (summary.totalPriceState === "mixed_currency") {
      return copy.s04RangeTotalMixedCurrency;
    }
    if (summary.totalPriceState !== "exact" || summary.totalOnlinePrice === null) {
      return copy.s04RangeTotalUnavailable;
    }
    return formatOnlineRate(
      summary.totalOnlinePrice,
      locale,
      copy.freePriceLabel,
      copy.unavailableValue,
      summary.currency ?? pitch.currency ?? "EGP"
    );
  };

  return (
    <div
      className={twMerge(
        "mx-auto max-w-[var(--sf-container-public)] px-4 pt-5 sm:px-6 sm:pt-7 lg:px-8 lg:py-8",
        showMobileSelectionBar ? "pb-28" : "pb-10"
      )}
    >
      {/* Back navigation restoring validated Explore filters & pagination */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2.5">
        <Link
          href={safeBackHref}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-[var(--sf-radius-control)] px-2 text-sm font-semibold text-[var(--sf-action)] transition-colors hover:bg-[var(--sf-surface-selected)]"
        >
          <span aria-hidden="true" className="rtl:rotate-180">
            ←
          </span>
          <span>{copy.s04BackToExplore}</span>
        </Link>

        <span className="inline-flex items-center rounded-full bg-[#EAF5F0] px-3.5 py-1 text-xs font-bold text-[#062320]">
          {formatSportLabel(pitch.sportType, locale)}
          {pitch.courtSize ? ` · ${formatCourtSizeLabel(pitch.courtSize, locale)}` : ""}
        </span>
      </div>

      {/*
       * Logical reading & tab order:
       * 1. Title + 1-tap Jump Links (View times / Contact) + Gallery
       * 2. Bounded-height sticky Date Picker, scrollable Slots & pinned Call Panel (DOM #2!)
       * 3. Full Specifications, Amenities & Venue cards (DOM #3)
       */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_25rem] lg:items-start lg:gap-7">
        {/* 1. Title, 1-tap mobile jumps & refined gallery */}
        <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-1">
          <div className="space-y-2">
            <h1 className="text-2xl font-extrabold leading-[1.28] tracking-tight text-[var(--sf-text)] sm:text-[2rem]">
              <MixedTitle text={pitch.name} />
            </h1>
            <p className="text-xs font-medium text-[var(--sf-text-secondary)] sm:text-sm">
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

          {/* Gallery — sleek circular overlay controls & crisp bottom counter */}
          <section
            aria-label={copy.s04GalleryLabel}
            className="overflow-hidden rounded-[1.125rem] border border-[var(--sf-divider)] bg-[var(--sf-surface)] shadow-[0_6px_24px_rgba(6,35,32,0.04)]"
          >
            <div className="relative aspect-[16/9] w-full bg-[#062320] sm:aspect-[16/10]">
              {activeImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeImage.url}
                  alt={`${pitch.name} — ${activeImageIdx + 1}/${images.length}`}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="relative flex h-full flex-col items-center justify-center gap-2.5 p-5 text-center">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-6 rounded-[8px] border border-white/10"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute h-24 w-24 rounded-full border border-white/10"
                  />
                  <span className="relative z-10 inline-flex h-12 w-12 items-center justify-center rounded-[28%] bg-[#CBFA53] text-[#062320]">
                    <WhistleMark className="h-7 w-7" />
                  </span>
                  <p className="relative z-10 text-sm font-bold text-white">
                    {copy.s04NoMediaLabel}
                  </p>
                  <p dir="auto" className="relative z-10 text-xs text-[#CBE2D8]">
                    <bdi>{pitch.name}</bdi>
                  </p>
                </div>
              )}

              {images.length > 1 ? (
                <>
                  <button
                    type="button"
                    aria-label={copy.s04PrevImage}
                    onClick={() =>
                      setActiveImageIdx((i) => (i - 1 + images.length) % images.length)
                    }
                    className="absolute start-3 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-[#062320]/75 text-lg font-bold text-white backdrop-blur-sm transition-colors hover:bg-[#062320]"
                  >
                    <span aria-hidden="true" className="leading-none rtl:rotate-180">
                      ‹
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={copy.s04NextImage}
                    onClick={() => setActiveImageIdx((i) => (i + 1) % images.length)}
                    className="absolute end-3 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-[#062320]/75 text-lg font-bold text-white backdrop-blur-sm transition-colors hover:bg-[#062320]"
                  >
                    <span aria-hidden="true" className="leading-none rtl:rotate-180">
                      ›
                    </span>
                  </button>
                  <span className="sf-tabular absolute bottom-3 end-3 rounded-full bg-[#062320]/75 px-3 py-1 text-xs font-bold text-white backdrop-blur-sm">
                    <bdi dir="ltr">
                      {activeImageIdx + 1} / {images.length}
                    </bdi>
                  </span>
                </>
              ) : null}
            </div>

            {images.length > 1 ? (
              <div className="flex gap-2.5 overflow-x-auto border-t border-[var(--sf-divider)] bg-white p-3">
                {images.map((img, idx) => (
                  <button
                    key={img.id}
                    type="button"
                    aria-label={`${copy.s04GalleryLabel} ${idx + 1}`}
                    aria-pressed={idx === activeImageIdx}
                    onClick={() => setActiveImageIdx(idx)}
                    className={twMerge(
                      "h-14 w-20 shrink-0 overflow-hidden rounded-[0.625rem] border-2 transition-all sm:h-16 sm:w-24",
                      idx === activeImageIdx
                        ? "border-[var(--sf-action)] ring-2 ring-[var(--sf-action)]/15"
                        : "border-transparent opacity-70 hover:opacity-100"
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

        {/* 2. Bounded-height sticky Availability & Call Panel:
               pinned header + date, internally scrollable slots, pinned Call CTA & phone! */}
        <aside
          aria-labelledby="s04-times-heading"
          className="flex flex-col gap-4 rounded-[1.125rem] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-4 sm:p-5 lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-[5.75rem] lg:max-h-[calc(100svh-6.75rem)] lg:overflow-hidden"
          style={{ boxShadow: "0 10px 30px rgba(6, 35, 32, 0.06)" }}
        >
          {/* Pinned top: heading + date picker */}
          <div className="shrink-0 space-y-3 border-b border-[var(--sf-divider)] pb-3.5">
            <div className="space-y-0.5">
              <h2
                id="s04-times-heading"
                tabIndex={-1}
                className="scroll-mt-36 text-[17px] font-extrabold text-[var(--sf-text)] outline-none lg:scroll-mt-24"
              >
                {copy.s04AvailabilityHeading}
              </h2>
              <p className="text-[11px] leading-relaxed text-[var(--sf-text-secondary)]">
                {copy.s04RangeHint} {copy.s04ReturnHint}
              </p>
            </div>

            {/* Date controls (0..+59 inclusive, zero prefetch) */}
            <div className="space-y-1.5">
              <label
                htmlFor="s04-shift-date"
                className="block text-xs font-bold text-[var(--sf-text)]"
              >
                {copy.s04DateSelectLabel}
              </label>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label={copy.s04PrevDay}
                  disabled={selectedDate <= todayIsoDate || isLoadingSlots}
                  onClick={() => handleDateChange(addDaysIso(selectedDate, -1))}
                  className="sf-touch-target inline-flex shrink-0 scroll-mt-24 scroll-mb-28 items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-3 text-sm font-bold text-[var(--sf-text)] transition-colors hover:bg-[var(--sf-surface-selected)] disabled:border-dashed disabled:opacity-45 lg:scroll-mb-6"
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
                  className="min-h-[44px] min-w-0 flex-1 scroll-mt-24 scroll-mb-28 rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-2.5 text-sm font-semibold text-[var(--sf-text)] lg:scroll-mb-6"
                />
                <button
                  type="button"
                  aria-label={copy.s04NextDay}
                  disabled={selectedDate >= maxDate || isLoadingSlots}
                  onClick={() => handleDateChange(addDaysIso(selectedDate, 1))}
                  className="sf-touch-target inline-flex shrink-0 scroll-mt-24 scroll-mb-28 items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-3 text-sm font-bold text-[var(--sf-text)] transition-colors hover:bg-[var(--sf-surface-selected)] disabled:border-dashed disabled:opacity-45 lg:scroll-mb-6"
                >
                  <span aria-hidden="true" className="rtl:rotate-180">
                    ›
                  </span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[36px] scroll-mt-24 scroll-mb-28 px-3 text-xs lg:scroll-mb-6"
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
                {visibleSlots.length > 0 && !isLoadingSlots && !slotsError ? (
                  <span className="sf-tabular text-[11px] font-bold text-[var(--sf-action)]">
                    {visibleSlots.length} {locale === "ar" ? "فترة متاحة" : "slots"}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          {/* Scrollable middle: alerts & chronological slots list */}
          <div className="space-y-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain lg:pe-1.5 [scrollbar-width:thin] [scrollbar-color:rgba(12,74,66,0.25)_transparent]">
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

            {partialReasonsText ? (
              <InlineAlert
                tone="warning"
                title={copy.s04PartialCoverageTitle}
                description={partialReasonsText}
              />
            ) : null}

            {verificationState === "verifying" && selectedRange.length > 0 ? (
              <InlineAlert
                tone="info"
                title={copy.s04UnverifiedTitle}
                description={copy.s04UnverifiedPendingBody}
              />
            ) : null}

            {verificationState === "failed" && selectedRange.length > 0 ? (
              <InlineAlert
                tone="danger"
                title={copy.s04UnverifiedTitle}
                description={copy.s04UnverifiedFailedBody}
              />
            ) : null}

            {revalidationIssues.length > 0 ? (
              <div className="space-y-2 rounded-[var(--sf-radius-control)] border border-[var(--sf-warning)]/40 bg-[#FFF8EB] p-3 text-xs text-[var(--sf-text)]">
                <p className="font-extrabold text-[var(--sf-text)]">
                  {copy.s04SelectionChangedTitle}
                </p>
                <p className="text-[11px] text-[var(--sf-text-secondary)]">
                  {copy.s04ReviewRequiredTitle}
                </p>
                <ul className="list-disc space-y-1 ps-4">
                  {revalidationIssues.map((issue) => {
                    const timeStr = formatSlotWindow(
                      issue.snapshot.startTime,
                      issue.snapshot.endTime
                    );
                    if (issue.kind === "price_changed") {
                      return (
                        <li key={`${issue.kind}-${issue.snapshot.id}`}>
                          {copy.s04SlotPriceChangedItem
                            .replace("{time}", timeStr)
                            .replace(
                              "{oldPrice}",
                              formatOnlineRate(
                                issue.oldPrice,
                                locale,
                                copy.freePriceLabel,
                                copy.unavailableValue,
                                issue.oldCurrency ?? pitch.currency ?? "EGP"
                              )
                            )
                            .replace(
                              "{newPrice}",
                              formatOnlineRate(
                                issue.newPrice,
                                locale,
                                copy.freePriceLabel,
                                copy.unavailableValue,
                                issue.newCurrency ?? pitch.currency ?? "EGP"
                              )
                            )}
                        </li>
                      );
                    }
                    if (issue.kind === "gone") {
                      return (
                        <li key={`${issue.kind}-${issue.snapshot.id}`}>
                          {copy.s04SlotGoneItem.replace("{time}", timeStr)}
                        </li>
                      );
                    }
                    if (issue.kind === "details_changed") {
                      return (
                        <li key={`${issue.kind}-${issue.snapshot.id}`}>
                          {copy.s04SlotDetailsChangedItem.replace("{time}", timeStr)}
                        </li>
                      );
                    }
                    return (
                      <li key={`${issue.kind}-${issue.snapshot.id}`}>
                        {copy.s04SlotUnverifiedItem.replace("{time}", timeStr)}
                      </li>
                    );
                  })}
                </ul>
                <div className="flex flex-wrap gap-2 pt-1">
                  {hasOnlyPriceChangeIssues ? (
                    <Button
                      type="button"
                      className="min-h-[36px] px-3 text-xs"
                      onClick={handleConfirmUpdatedPrices}
                    >
                      {copy.s04ConfirmUpdatedPrice}
                    </Button>
                  ) : null}
                  {availabilityStatus === "failed" &&
                  revalidationIssues.some((i) => i.kind === "unverified") ? (
                    <Button
                      type="button"
                      className="min-h-[36px] px-3 text-xs"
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
                      {copy.s02Retry}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[36px] px-3 text-xs"
                    onClick={handleClearSelection}
                  >
                    {copy.s04ClearSelection}
                  </Button>
                </div>
              </div>
            ) : null}

            {/* Screen-reader live region for consecutive range updates & rejections */}
            <p aria-live="polite" className="sr-only">
              {liveAnnouncement}
            </p>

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
                    const selIdx = selectedIndexById.get(slot.id);
                    const isSelected = selIdx !== undefined && selectable;
                    const badgeLabel = isSelected
                      ? selectedRange.length === 1
                        ? copy.s04SelectedBadge
                        : selIdx === 0
                        ? copy.s04SlotStartBadge
                        : selIdx === selectedRange.length - 1
                        ? copy.s04SlotEndBadge
                        : copy.s04SlotIncludedBadge
                      : null;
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
                          "flex w-full scroll-mt-24 scroll-mb-28 items-center justify-between gap-3 rounded-[0.75rem] border px-3.5 py-2.5 text-start transition-all duration-[var(--sf-duration-select)] lg:scroll-mb-6",
                          !selectable
                            ? "cursor-not-allowed border-dashed border-[var(--sf-divider)] bg-[var(--sf-canvas)] text-[var(--sf-text-secondary)] opacity-75"
                            : isSelected
                            ? "border-[#062320] bg-[#062320] text-white shadow-sm"
                            : "border-[var(--sf-divider)] bg-[var(--sf-canvas)] text-[var(--sf-text)] hover:border-[var(--sf-action)]/45 hover:bg-[#F1F7F4]"
                        )}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[13.5px] font-bold">
                              <bdi dir="ltr" className="sf-tabular">
                                {formatTime(slot.startTime, locale, "player")} –{" "}
                                {formatTime(slot.endTime, locale, "player")}
                              </bdi>
                            </span>
                            {badgeLabel ? (
                              <span className="rounded-full bg-[#CBFA53] px-2 py-0.5 text-[10px] font-extrabold text-[#062320]">
                                ✓ {badgeLabel}
                              </span>
                            ) : null}
                          </div>
                          <div
                            className={twMerge(
                              "flex flex-wrap items-center gap-1.5 text-[11px]",
                              isSelected ? "text-[#CBE2D8]" : "text-[var(--sf-text-secondary)]"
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

                        <span
                          className={twMerge(
                            "sf-bidi-isolate sf-tabular shrink-0 rounded-md px-2 py-1 text-xs font-extrabold",
                            isSelected
                              ? "bg-white/15 text-[#CBFA53]"
                              : "bg-white text-[var(--sf-action)] border border-[var(--sf-divider)]"
                          )}
                        >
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

              {/* Explicit user-triggered next-day continuation for ranges ending at midnight (zero auto-prefetch!) */}
              {canOfferMidnightContinuation ? (
                <div className="pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[40px] w-full text-xs"
                    isPending={isLoadingContinuation}
                    onClick={() => void handleLoadAfterMidnight()}
                  >
                    {copy.s04LoadAfterMidnight}
                  </Button>
                </div>
              ) : null}

              {isLoadingContinuation ? (
                <LoadingRegion label={copy.s04LoadingAfterMidnight} />
              ) : continuationError ? (
                <InlineAlert tone="warning" title={continuationError} />
              ) : hasRelevantMidnightCard && continuationDate ? (
                <div className="space-y-2 rounded-[0.75rem] border border-[var(--sf-divider)] bg-[#F4F8F6] p-3">
                  <p className="text-[11px] font-bold text-[var(--sf-text)]">
                    {copy.s04AfterMidnightHeading.replace(
                      "{date}",
                      formatDate(continuationDate, locale, {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        numberingSystem: "latn",
                      })
                    )}
                  </p>
                  {continuationFailed ? (
                    <p className="text-[11px] font-semibold text-[var(--sf-warning)]">
                      {copy.s04AfterMidnightError}
                    </p>
                  ) : null}
                  {continuationSlots.length === 0 && !continuationFailed ? (
                    <p className="text-[11px] text-[var(--sf-text-secondary)]">
                      {copy.s04AfterMidnightEmpty}
                    </p>
                  ) : (
                    continuationSlots.map((slot) => {
                      const selectable = isSlotSelectable(slot) && !continuationFailed;
                      const selIdx = selectedIndexById.get(slot.id);
                      const isSelected = selIdx !== undefined && selectable;
                      const badgeLabel = isSelected
                        ? selIdx === selectedRange.length - 1
                          ? copy.s04SlotEndBadge
                          : copy.s04SlotIncludedBadge
                        : null;
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          disabled={!selectable}
                          aria-pressed={isSelected}
                          onClick={() => handleSelectSlot(slot)}
                          className={twMerge(
                            "flex w-full items-center justify-between gap-3 rounded-[0.75rem] border px-3 py-2 text-start transition-all",
                            isSelected
                              ? "border-[#062320] bg-[#062320] text-white"
                              : "border-[var(--sf-divider)] bg-white text-[var(--sf-text)] hover:border-[var(--sf-action)]/45"
                          )}
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[13px] font-bold">
                                <bdi dir="ltr" className="sf-tabular">
                                  {formatTime(slot.startTime, locale, "player")} –{" "}
                                  {formatTime(slot.endTime, locale, "player")}
                                </bdi>
                              </span>
                              {badgeLabel ? (
                                <span className="rounded-full bg-[#CBFA53] px-2 py-0.5 text-[10px] font-extrabold text-[#062320]">
                                  ✓ {badgeLabel}
                                </span>
                              ) : null}
                            </div>
                            <span
                              className={twMerge(
                                "block text-[11px]",
                                isSelected ? "text-[#CBE2D8]" : "text-[var(--sf-text-secondary)]"
                              )}
                            >
                              {formatDate(slot.actualDate, locale, {
                                weekday: "short",
                                day: "numeric",
                                month: "short",
                                numberingSystem: "latn",
                              })}
                            </span>
                          </div>
                          <span
                            className={twMerge(
                              "sf-bidi-isolate sf-tabular shrink-0 rounded-md px-2 py-1 text-xs font-extrabold",
                              isSelected
                                ? "bg-white/15 text-[#CBFA53]"
                                : "border border-[var(--sf-divider)] bg-[#F4F8F6] text-[var(--sf-action)]"
                            )}
                          >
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
                    })
                  )}
                </div>
              ) : null}
            </div>
          </div>

          {/* Pinned bottom: Selected Range Summary + Call CTA */}
          <div
            id="s04-contact-section"
            className="shrink-0 scroll-mt-36 space-y-2.5 border-t border-[var(--sf-divider)] bg-[var(--sf-surface)] pt-3.5 lg:scroll-mt-24"
          >
            {rangeNotice ? (
              <div className="shrink-0">
                <InlineAlert
                  tone={rangeNotice.tone}
                  title={rangeNotice.text}
                />
              </div>
            ) : null}

            {isSelectionVerifiedAndCallReady && rangeSummary ? (
              <div className="rounded-[0.75rem] border border-[var(--sf-action)]/40 bg-[var(--sf-surface-selected)] px-3 py-2.5 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-[var(--sf-text)]">
                    <bdi dir="ltr" className="sf-tabular">
                      {formatTime(rangeSummary.startTime, locale, "player")} –{" "}
                      {formatTime(rangeSummary.endTime, locale, "player")}
                    </bdi>
                    <span className="font-semibold text-[var(--sf-text-secondary)]">
                      {" · "}
                      <span className="sf-tabular">
                        {rangeSummary.totalDurationMinutes} {copy.s04MinutesUnit}
                      </span>
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    className="shrink-0 font-bold text-[var(--sf-action)] underline"
                  >
                    {copy.s04ClearSelection}
                  </button>
                </div>

                {rangeSummary.count > 1 ? (
                  <p className="text-[11px] font-semibold text-[var(--sf-action)]">
                    {locale === "ar"
                      ? rangeSummary.count === 2
                        ? "فترتين متتاليتين"
                        : rangeSummary.count <= 10
                        ? `${rangeSummary.count} فترات متتالية`
                        : `${rangeSummary.count} فترة متتالية`
                      : copy.s04RangeCountLabel.replace(
                          "{count}",
                          String(rangeSummary.count)
                        )}
                  </p>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                  <span className="text-[var(--sf-text)]">
                    <strong>{copy.s04ActualDateLabel}:</strong>{" "}
                    {formatDate(rangeSummary.startActualDate, locale, {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      numberingSystem: "latn",
                    })}
                    {rangeSummary.crossesCalendarDates
                      ? ` (${copy.s04EndsNextDayPrefix} ${formatDate(
                          rangeSummary.endActualDate,
                          locale,
                          {
                            weekday: "short",
                            day: "numeric",
                            month: "short",
                            numberingSystem: "latn",
                          }
                        )})`
                      : ""}
                  </span>
                  <span
                    className={twMerge(
                      "sf-bidi-isolate sf-tabular font-extrabold",
                      rangeSummary.totalPriceState === "exact"
                        ? "text-[var(--sf-action)]"
                        : "text-[var(--sf-warning)]"
                    )}
                  >
                    {formatRangeTotalText(rangeSummary)}
                  </span>
                </div>

                {selectedSlots.some((s) => s.isOvernightRollover) &&
                rangeSummary.distinctOperatingDates.length > 0 ? (
                  <p className="text-[11px] text-[var(--sf-text-secondary)]">
                    {copy.s04OperatingDateLabel}:{" "}
                    {rangeSummary.distinctOperatingDates
                      .map((opDate) =>
                        formatDate(opDate, locale, {
                          weekday: "short",
                          day: "numeric",
                          month: "short",
                          numberingSystem: "latn",
                        })
                      )
                      .join(" · ")}
                  </p>
                ) : null}
              </div>
            ) : selectedRange.length > 0 && rangeSummary ? (
              <div className="rounded-[var(--sf-radius-control)] border border-dashed border-[var(--sf-warning)] bg-[var(--sf-canvas)] p-3 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[var(--sf-warning)]">
                    {copy.s04UnverifiedSnapshotLabel}
                  </span>
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    className="font-semibold text-[var(--sf-action)] underline"
                  >
                    {copy.s04ClearSelection}
                  </button>
                </div>
                <p className="text-[var(--sf-text)]">
                  <bdi dir="ltr" className="sf-tabular font-bold">
                    {formatTime(rangeSummary.startTime, locale, "player")} –{" "}
                    {formatTime(rangeSummary.endTime, locale, "player")}
                  </bdi>{" "}
                  ·{" "}
                  <span className="sf-tabular">
                    {rangeSummary.totalDurationMinutes} {copy.s04MinutesUnit}
                  </span>{" "}
                  ·{" "}
                  {formatDate(rangeSummary.startActualDate, locale, {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    numberingSystem: "latn",
                  })}
                </p>
                <p className="text-[var(--sf-text-secondary)]">
                  {formatRangeTotalText(rangeSummary)}
                </p>
                <p className="text-[var(--sf-text-secondary)]">
                  {copy.s04OperatingDateLabel}:{" "}
                  {rangeSummary.distinctOperatingDates.join(" · ")}
                </p>
              </div>
            ) : (
              <p className="text-xs text-[var(--sf-text-secondary)]">
                {copy.s04SelectSlotPrompt}
              </p>
            )}

            {/* Player 1 — Single- or grouped-period online price review (never auto-prefetched, zero writes) */}
            {canQuoteSelection && rangeSummary ? (
              authRole === "player" ? (
                activeQuoteState.status === "idle" ? (
                  <Button
                    type="button"
                    className="min-h-[44px] w-full text-sm font-bold"
                    onClick={() => void handleRequestQuote(selectedRange)}
                  >
                    {priceCopy.reviewPriceCta}
                  </Button>
                ) : (
                  <PriceReviewPanel
                    locale={locale}
                    slot={{
                      pitchName: pitch.name,
                      venueName: pitch.venue.name,
                      periodCount: selectedRange.length,
                      actualDate: rangeSummary.startActualDate,
                      endActualDate: rangeSummary.endActualDate,
                      operatingDate: selectedRange[0].operatingDate,
                      isOvernightRollover: selectedRange.some(
                        (item) => item.isOvernightRollover
                      ),
                      startTime: rangeSummary.startTime,
                      endTime: rangeSummary.endTime,
                      durationMinutes: rangeSummary.totalDurationMinutes,
                      previousTotalPrice:
                        rangeSummary.totalPriceState === "exact"
                          ? rangeSummary.totalOnlinePrice
                          : null,
                      previousCurrency:
                        rangeSummary.currency ?? pitch.currency ?? "EGP",
                      items: selectedRange.map((item) => ({
                        id: item.id,
                        operatingDate: item.operatingDate,
                        actualDate: item.actualDate,
                        endActualDate: item.endActualDate,
                        startTime: item.startTime,
                        endTime: item.endTime,
                        durationMinutes:
                          getSlotInstantBounds(item.slot)?.durationMinutes ?? 60,
                        previousPrice: item.onlinePrice,
                        previousCurrency:
                          item.currency ?? pitch.currency ?? "EGP",
                      })),
                    }}
                    status={activeQuoteState.status}
                    quote={activeQuoteState.quote}
                    error={activeQuoteState.error}
                    signInHref={buildAuthHref(
                      locale,
                      "login",
                      buildCurrentPitchAuthPath()
                    )}
                    onBeforeSignIn={() => {
                      // P1-b: On explicit "Sign in again" after a 401 quote/checkout, persist ONLY
                      // the minimal M08 selection draft (never quote, token, or account data).
                      if (
                        activeQuoteState.error?.code === "unauthorized" ||
                        (checkoutNotice?.kind === "error" &&
                          checkoutNotice.code === "unauthorized")
                      ) {
                        const draft = buildSelectionDraftInput();
                        if (draft) {
                          saveGuestSelectionDraft(draft);
                        }
                        return;
                      }
                      persistActiveGuestSelection();
                    }}
                    onRefreshQuote={() =>
                      void handleRequestQuote(selectedRange)
                    }
                    onChangeTime={handleClearSelection}
                    onRefreshTimes={() => {
                      resetQuote();
                      void fetchSlotsForDate(
                        selectedDate,
                        simulateRefreshChange,
                        simulatePriorDayFail,
                        simulateCurrentDayFail
                      );
                    }}
                    onStartCheckout={
                      authRole === "player" &&
                      canQuoteSelection &&
                      !activeConfirmedHold &&
                      !activeUnresolvedCheckout
                        ? () => void handleStartCheckout()
                        : undefined
                    }
                    onCheckAmbiguousStatus={
                      activeUnresolvedCheckout
                        ? () => void handleCheckAmbiguousStatus()
                        : undefined
                    }
                    isStartingCheckout={isStartingCheckout}
                    checkoutNotice={effectiveCheckoutNotice}
                  />
                )
              ) : authRole === "guest" ? (
                <div className="space-y-2 rounded-[0.75rem] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-3 text-xs">
                  <p className="leading-relaxed text-[var(--sf-text-secondary)]">
                    {priceCopy.guestExplain}
                  </p>
                  <Link
                    href={buildAuthHref(
                      locale,
                      "login",
                      buildCurrentPitchAuthPath()
                    )}
                    onClick={() => persistActiveGuestSelection()}
                    className="flex min-h-[40px] items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-action)] bg-[var(--sf-surface)] px-3 text-xs font-bold text-[var(--sf-action)] transition-colors hover:bg-[var(--sf-surface-selected)]"
                  >
                    {priceCopy.guestSignInCta}
                  </Link>
                </div>
              ) : (
                <InlineAlert tone="info" title={priceCopy.nonPlayerNotice} />
              )
            ) : hasDifferentOperatingDates ? (
              <InlineAlert
                tone="info"
                title={priceCopy.differentOperatingDatesNotice}
              />
            ) : hasRangeTooLarge ? (
              <InlineAlert tone="info" title={priceCopy.rangeTooLargeNotice} />
            ) : null}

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

                {authRole === "guest" &&
                selectedRange.length > 1 &&
                !canQuoteSelection ? (
                  <Link
                    href={buildAuthHref(locale, "login", buildCurrentPitchAuthPath())}
                    onClick={() => persistActiveGuestSelection()}
                    className="flex min-h-[36px] items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-3 text-xs font-semibold text-[var(--sf-action)] underline-offset-4 transition-colors hover:bg-[var(--sf-surface-selected)] hover:underline"
                  >
                    {copy.s04SignInToKeepSelection}
                  </Link>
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

        {/* 3. Full Specifications, Amenities & Venue — crisp white cards */}
        <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-2">
          <section className="space-y-5 rounded-[1.125rem] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-5 shadow-[0_6px_24px_rgba(6,35,32,0.03)] sm:p-6">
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

            {/* Highlighted day/night online pricing row */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-[0.875rem] border border-[var(--sf-divider)] bg-[#F4F8F6] px-4 py-3">
                <span className="block text-[11px] font-semibold text-[var(--sf-text-secondary)]">
                  {copy.s04DayRateLabel}
                </span>
                <span className="sf-bidi-isolate sf-tabular mt-1 block text-lg font-extrabold text-[var(--sf-text)]">
                  {formatOnlineRate(
                    pitch.onlineDayPrice,
                    locale,
                    copy.freePriceLabel,
                    copy.unavailableValue,
                    pitch.currency ?? "EGP"
                  )}
                </span>
              </div>
              <div className="rounded-[0.875rem] border border-[var(--sf-action)]/20 bg-[#EAF5F0] px-4 py-3">
                <span className="block text-[11px] font-semibold text-[var(--sf-action)]">
                  {copy.s04NightRateLabel}
                </span>
                <span className="sf-bidi-isolate sf-tabular mt-1 block text-lg font-extrabold text-[#062320]">
                  {formatOnlineRate(
                    pitch.onlineNightPrice,
                    locale,
                    copy.freePriceLabel,
                    copy.unavailableValue,
                    pitch.currency ?? "EGP"
                  )}
                </span>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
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
                      className="rounded-full bg-[#EAF5F0] px-3.5 py-1.5 text-xs font-bold text-[#062320]"
                    >
                      {formatAmenityLabel(a, locale)}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>

          <section className="flex items-start gap-4 rounded-[1.125rem] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-5 shadow-[0_6px_24px_rgba(6,35,32,0.03)] sm:p-6">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[28%] bg-[#062320] text-[#CBFA53]">
              <WhistleMark className="h-6 w-6" />
            </span>
            <div className="min-w-0 space-y-1">
              <h2 className="text-base font-extrabold text-[var(--sf-text)]">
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
            </div>
          </section>
        </div>
      </div>

      {/* Compact safe-area mobile sticky summary & jump bar — shown ONLY after a valid slot is selected
          so focused date/filter controls are never covered before selection.
          Keeps a SINGLE authoritative tel: CTA next to the venue-confirms disclaimer in #s04-contact-section! */}
      {showMobileSelectionBar && rangeSummary ? (
        <div
          data-mobile-selection-bar="true"
          className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--sf-divider)] bg-[var(--sf-surface)]/95 px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] backdrop-blur-sm lg:hidden"
          style={{ boxShadow: "0 -4px 16px rgba(9,44,41,0.08)" }}
        >
          <div className="mx-auto flex max-w-[var(--sf-container-public)] items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[var(--sf-text)]">
                <bdi dir="ltr" className="sf-tabular">
                  {formatTime(rangeSummary.startTime, locale, "player")} –{" "}
                  {formatTime(rangeSummary.endTime, locale, "player")}
                </bdi>
                <span className="font-semibold text-[var(--sf-text-secondary)]">
                  {" · "}
                  <span className="sf-tabular">
                    {rangeSummary.totalDurationMinutes} {copy.s04MinutesUnit}
                  </span>
                </span>
              </p>
              <p className="truncate sf-bidi-isolate sf-tabular text-[11px] font-bold text-[var(--sf-action)]">
                {formatRangeTotalText(rangeSummary)}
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
