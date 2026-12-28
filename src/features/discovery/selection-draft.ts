import { isValidIsoCalendarDate } from "./utils";

/**
 * Short-lived, tab-scoped guest selection draft (M08 Round A, v2).
 *
 * Strictly stores ONLY minimal untrusted comparison fields in sessionStorage:
 * - No tokens, credentials, personal info, eligibility flags, or raw responses.
 * - Never placed in URLs.
 * - Includes start/end clock times and end calendar dates so same-ID time moves
 *   (including midnight end-date changes) are rejected instead of restored.
 * - Discarded automatically when expired (>30 min), older/incomplete (e.g. v1),
 *   malformed, unrelated, consumed, cleared, or invalidated by incompatible identity.
 */
export const GUEST_SELECTION_DRAFT_KEY = "suffara_s04_selection_draft_v1";
export const GUEST_SELECTION_DRAFT_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const GUEST_SELECTION_DRAFT_VERSION = 2;

const DRAFT_CLOCK_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;

export interface GuestSelectionDraftInput {
  readonly pitchId: number;
  readonly playingDate: string;
  readonly orderedSlotIds: readonly number[];
  readonly operatingDates: readonly string[];
  readonly slotActualDates: readonly string[];
  readonly slotEndActualDates: readonly string[];
  readonly slotStartTimes: readonly string[];
  readonly slotEndTimes: readonly string[];
  /** Last explicitly accepted untrusted baseline values used strictly to flag price changes on return. */
  readonly expectedPriceHints: readonly (number | null)[];
  readonly expectedCurrencyHints: readonly (string | null)[];
}

export interface GuestSelectionDraft extends GuestSelectionDraftInput {
  readonly v: typeof GUEST_SELECTION_DRAFT_VERSION;
  readonly savedAtMs: number;
}

type DraftProvider = () => GuestSelectionDraftInput | null;

let activeProvider: DraftProvider | null = null;

/**
 * Registers the currently mounted pitch page's selection provider so intentional
 * clicks on Navbar/Mobile/Footer player auth links persist the active guest selection.
 */
export function registerActiveSelectionProvider(provider: DraftProvider): () => void {
  activeProvider = provider;
  return () => {
    if (activeProvider === provider) {
      activeProvider = null;
    }
  };
}

/**
 * Called immediately before navigating through an intentional player sign-in / signup link.
 */
export function persistActiveGuestSelection(
  storage?: Storage,
  nowMs: number = Date.now()
): boolean {
  if (!activeProvider) return false;
  const payload = activeProvider();
  if (!payload || payload.orderedSlotIds.length === 0) return false;
  return saveGuestSelectionDraft(payload, storage, nowMs);
}

/**
 * Normalizes HH:MM or HH:MM:SS into comparable HH:MM:SS without timezone conversion.
 */
export function normalizeDraftClock(clock: string | null | undefined): string | null {
  if (typeof clock !== "string") return null;
  const match = clock.trim().match(DRAFT_CLOCK_RE);
  if (!match) return null;
  return `${match[1]}:${match[2]}:${match[3] ?? "00"}`;
}

function getDefaultStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function isPositiveSafeInt(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v > 0;
}

function isValidDraftInput(value: unknown): value is GuestSelectionDraftInput {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  if (!isPositiveSafeInt(obj.pitchId)) return false;
  if (typeof obj.playingDate !== "string" || !isValidIsoCalendarDate(obj.playingDate)) {
    return false;
  }
  if (!Array.isArray(obj.orderedSlotIds) || obj.orderedSlotIds.length === 0) {
    return false;
  }
  const len = obj.orderedSlotIds.length;
  if (len > 48) return false;

  const seenIds = new Set<number>();
  for (const id of obj.orderedSlotIds) {
    if (!isPositiveSafeInt(id) || seenIds.has(id)) return false;
    seenIds.add(id);
  }

  const dateArrays = [obj.operatingDates, obj.slotActualDates, obj.slotEndActualDates];
  for (const arr of dateArrays) {
    if (!Array.isArray(arr) || arr.length !== len) return false;
    for (const d of arr) {
      if (typeof d !== "string" || !isValidIsoCalendarDate(d)) return false;
    }
  }

  const timeArrays = [obj.slotStartTimes, obj.slotEndTimes];
  for (const arr of timeArrays) {
    if (!Array.isArray(arr) || arr.length !== len) return false;
    for (const t of arr) {
      if (typeof t !== "string" || normalizeDraftClock(t) === null) return false;
    }
  }

  if (!Array.isArray(obj.expectedPriceHints) || obj.expectedPriceHints.length !== len) {
    return false;
  }
  for (const p of obj.expectedPriceHints) {
    if (p !== null && (typeof p !== "number" || !Number.isFinite(p) || p < 0)) {
      return false;
    }
  }

  if (
    !Array.isArray(obj.expectedCurrencyHints) ||
    obj.expectedCurrencyHints.length !== len
  ) {
    return false;
  }
  for (const c of obj.expectedCurrencyHints) {
    if (c !== null && (typeof c !== "string" || c.trim().length > 10)) {
      return false;
    }
  }

  return true;
}

export function saveGuestSelectionDraft(
  input: GuestSelectionDraftInput,
  storage?: Storage,
  nowMs: number = Date.now()
): boolean {
  if (!isValidDraftInput(input)) return false;
  const target = storage ?? getDefaultStorage();
  if (!target) return false;

  const record: GuestSelectionDraft = {
    v: GUEST_SELECTION_DRAFT_VERSION,
    pitchId: input.pitchId,
    playingDate: input.playingDate,
    orderedSlotIds: [...input.orderedSlotIds],
    operatingDates: [...input.operatingDates],
    slotActualDates: [...input.slotActualDates],
    slotEndActualDates: [...input.slotEndActualDates],
    slotStartTimes: input.slotStartTimes.map((t) => normalizeDraftClock(t)!),
    slotEndTimes: input.slotEndTimes.map((t) => normalizeDraftClock(t)!),
    expectedPriceHints: input.expectedPriceHints.map((p) => (p === null ? null : p)),
    expectedCurrencyHints: input.expectedCurrencyHints.map((c) =>
      c ? c.trim().toUpperCase() : null
    ),
    savedAtMs: nowMs,
  };

  try {
    target.setItem(GUEST_SELECTION_DRAFT_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function clearGuestSelectionDraft(storage?: Storage): void {
  const target = storage ?? getDefaultStorage();
  if (!target) return;
  try {
    target.removeItem(GUEST_SELECTION_DRAFT_KEY);
  } catch {
    // Blocked storage must never break page rendering or logout
  }
}

export function readGuestSelectionDraft(
  storage?: Storage,
  nowMs: number = Date.now()
): GuestSelectionDraft | null {
  const target = storage ?? getDefaultStorage();
  if (!target) return null;

  let raw: string | null = null;
  try {
    raw = target.getItem(GUEST_SELECTION_DRAFT_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    clearGuestSelectionDraft(target);
    return null;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    clearGuestSelectionDraft(target);
    return null;
  }
  const obj = parsed as Record<string, unknown>;
  if (
    obj.v !== GUEST_SELECTION_DRAFT_VERSION ||
    typeof obj.savedAtMs !== "number" ||
    !Number.isFinite(obj.savedAtMs) ||
    nowMs < obj.savedAtMs ||
    nowMs - obj.savedAtMs > GUEST_SELECTION_DRAFT_TTL_MS ||
    !isValidDraftInput(obj)
  ) {
    clearGuestSelectionDraft(target);
    return null;
  }

  return {
    v: GUEST_SELECTION_DRAFT_VERSION,
    pitchId: obj.pitchId,
    playingDate: obj.playingDate,
    orderedSlotIds: [...obj.orderedSlotIds],
    operatingDates: [...obj.operatingDates],
    slotActualDates: [...obj.slotActualDates],
    slotEndActualDates: [...obj.slotEndActualDates],
    slotStartTimes: [...obj.slotStartTimes],
    slotEndTimes: [...obj.slotEndTimes],
    expectedPriceHints: [...obj.expectedPriceHints],
    expectedCurrencyHints: [...obj.expectedCurrencyHints],
    savedAtMs: obj.savedAtMs,
  };
}

export function isDraftMatchingContext(
  draft: GuestSelectionDraft,
  pitchId: number,
  playingDate: string
): boolean {
  return draft.pitchId === pitchId && draft.playingDate === playingDate;
}
