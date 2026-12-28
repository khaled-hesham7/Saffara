import { resolveActualCalendarDate } from "@/lib/format";
import {
  createApiError,
  err,
  ok,
  type ApiFieldErrors,
  type Result,
} from "@/lib/results";
import type { ValidatedQueryParams } from "@/server/transport";
import type {
  AvailableSlotsQueryInput,
  ExploreAppliedFilters,
  ExplorePitchCard,
  ExplorePitchesQueryInput,
  ExplorePitchesResult,
  ExploreVenueGroup,
  PitchDetailQueryInput,
  PitchMediaImage,
  PitchMediaVideo,
  PlayerAvailableSlot,
  PlayerAvailableSlotsResult,
  PlayerPitchDetail,
} from "./types";

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const HH_MM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const CLOCK_TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;
const DECIMAL_RE = /^-?\d+(?:\.\d+)?$/;
const COUNTRY_CODE_RE = /^[A-Z]{2}$/;
const CURRENCY_CODE_RE = /^[A-Z]{3}$/;

/** Verified against Saffara/config/app.php ('timezone' => 'UTC'). */
export const LARAVEL_APP_TIMEZONE = "UTC";

/**
 * Validates an explicit IANA timezone identifier without ever substituting browser TZ.
 */
export function isValidIanaTimeZone(tz: string | null | undefined): tz is string {
  if (typeof tz !== "string" || !tz.trim()) {
    return false;
  }
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz.trim() }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns today's YYYY-MM-DD calendar date in the authoritative Laravel app timezone.
 * Supports deterministic clock injection for tests.
 */
export function getServerTodayIsoDate(
  now: () => Date = () => new Date(),
  timeZone: string = LARAVEL_APP_TIMEZONE
): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now());
  const y = parts.find((p) => p.type === "year")?.value ?? "";
  const m = parts.find((p) => p.type === "month")?.value ?? "";
  const d = parts.find((p) => p.type === "day")?.value ?? "";
  return `${y}-${m}-${d}`;
}

/**
 * Returns today's YYYY-MM-DD calendar date inside a verified venue IANA timezone.
 * Returns null if the timezone is missing or invalid (never falls back to browser TZ).
 */
export function getVenueTodayIsoDate(
  venueTimeZone: string | null | undefined,
  now: () => Date = () => new Date()
): string | null {
  if (!isValidIanaTimeZone(venueTimeZone)) {
    return null;
  }
  return getServerTodayIsoDate(now, venueTimeZone.trim());
}

const ALLOWED_SORTS = new Set([
  "distance",
  "-distance",
  "name",
  "-name",
  "city",
  "-city",
  "created_at",
  "-created_at",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasOwn(obj: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

function isValidCalendarDate(dateStr: string): Date | null {
  const match = dateStr.match(ISO_DATE_RE);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return dt;
}

function addFieldError(
  errors: Record<string, string[]>,
  field: string,
  message: string
): void {
  if (!errors[field]) {
    errors[field] = [];
  }
  errors[field].push(message);
}

function parseFiniteNumberInput(value: number | string): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  const trimmed = value.trim();
  if (!trimmed || !DECIMAL_RE.test(trimmed)) {
    return null;
  }
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : null;
}

function parsePositiveIntInput(value: number | string): number | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 1 ? value : null;
  }
  const trimmed = value.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) {
    return null;
  }
  const num = Number(trimmed);
  return Number.isSafeInteger(num) && num >= 1 ? num : null;
}

/**
 * Preserves exact distinction between:
 * - missing property -> undefined
 * - explicit JSON null -> null
 * - valid numeric 0 or positive/negative decimal -> number
 * - invalid type -> { invalid: true }
 */
function parseOptionalNumber(
  obj: Record<string, unknown>,
  key: string
):
  | { readonly ok: true; readonly value: number | null | undefined }
  | { readonly ok: false } {
  if (!hasOwn(obj, key)) {
    return { ok: true, value: undefined };
  }
  const raw = obj[key];
  if (raw === undefined) {
    return { ok: true, value: undefined };
  }
  if (raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? { ok: true, value: raw } : { ok: false };
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed || !DECIMAL_RE.test(trimmed)) {
      return { ok: false };
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? { ok: true, value: parsed } : { ok: false };
  }
  return { ok: false };
}

function parseOptionalString(
  obj: Record<string, unknown>,
  key: string
):
  | { readonly ok: true; readonly value: string | null | undefined }
  | { readonly ok: false } {
  if (!hasOwn(obj, key)) {
    return { ok: true, value: undefined };
  }
  const raw = obj[key];
  if (raw === undefined) {
    return { ok: true, value: undefined };
  }
  if (raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw === "string") {
    return { ok: true, value: raw };
  }
  return { ok: false };
}

function parseNullableString(raw: unknown): string | null {
  if (raw === null || raw === undefined) {
    return null;
  }
  return typeof raw === "string" ? raw : null;
}

function parseStrictId(raw: unknown): number | null {
  return typeof raw === "number" && Number.isSafeInteger(raw) && raw > 0
    ? raw
    : null;
}

function parseNonNegInt(raw: unknown): number | null {
  return typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 0
    ? raw
    : null;
}

function invalidResponse(operationId: string, detail: string) {
  return err(
    createApiError({
      code: "invalid_response",
      message: `Unexpected API response format: ${detail}`,
      operationId,
    })
  );
}

/* ---------------- Query Validators ---------------- */

function validateCoordinatePair(
  latitude: number | string | null | undefined,
  longitude: number | string | null | undefined,
  errors: Record<string, string[]>
): { readonly hasCoords: boolean; readonly lat?: number; readonly lng?: number } {
  const latPresent =
    latitude !== undefined && latitude !== null && String(latitude).trim() !== "";
  const lngPresent =
    longitude !== undefined && longitude !== null && String(longitude).trim() !== "";

  if (!latPresent && !lngPresent) {
    return { hasCoords: false };
  }
  if (latPresent !== lngPresent) {
    addFieldError(
      errors,
      latPresent ? "longitude" : "latitude",
      "Both latitude and longitude must be supplied together."
    );
    return { hasCoords: false };
  }

  const lat = parseFiniteNumberInput(latitude as number | string);
  const lng = parseFiniteNumberInput(longitude as number | string);

  if (lat === null || lat < -90 || lat > 90) {
    addFieldError(errors, "latitude", "Latitude must be between -90 and 90.");
  }
  if (lng === null || lng < -180 || lng > 180) {
    addFieldError(errors, "longitude", "Longitude must be between -180 and 180.");
  }
  if (lat !== null && lng !== null && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
    return { hasCoords: true, lat, lng };
  }
  return { hasCoords: false };
}

/**
 * Validates flat query params for A42 (GET /api/v1/player/explore)
 * matching ExplorePitchesRequest.php rules at c4b9b20.
 */
export function validateExploreQuery(
  input: ExplorePitchesQueryInput = {},
  todayIsoDate?: string
): Result<ValidatedQueryParams> {
  const errors: Record<string, string[]> = {};
  const query: Record<string, string | number | boolean> = {};

  const coords = validateCoordinatePair(input.latitude, input.longitude, errors);
  if (coords.hasCoords && coords.lat !== undefined && coords.lng !== undefined) {
    query.latitude = coords.lat;
    query.longitude = coords.lng;
  }

  if (input.maxDistance !== undefined && input.maxDistance !== null && String(input.maxDistance).trim() !== "") {
    const md = parseFiniteNumberInput(input.maxDistance);
    if (md === null || md < 1 || md > 200) {
      addFieldError(errors, "max_distance", "max_distance must be between 1 and 200 km.");
    } else if (!coords.hasCoords) {
      addFieldError(errors, "max_distance", "max_distance requires latitude and longitude.");
    } else {
      query.max_distance = md;
    }
  }

  if (input.date !== undefined && input.date !== null && input.date.trim() !== "") {
    const trimmed = input.date.trim();
    const parsedDate = isValidCalendarDate(trimmed);
    if (!parsedDate) {
      addFieldError(errors, "date", "date must be a valid YYYY-MM-DD calendar date.");
    } else if (todayIsoDate) {
      const todayDate = isValidCalendarDate(todayIsoDate);
      // Laravel 2eaaed5 ExplorePitchesRequest allows `after_or_equal: now('UTC')->subDays(2)`
      if (todayDate && parsedDate.getTime() < todayDate.getTime() - 2 * 86_400_000) {
        addFieldError(errors, "date", "date is outside the permitted search range.");
      } else {
        query.date = trimmed;
      }
    } else {
      query.date = trimmed;
    }
  }

  if (input.time !== undefined && input.time !== null && input.time.trim() !== "") {
    const t = input.time.trim();
    if (!HH_MM_RE.test(t)) {
      addFieldError(errors, "time", "time must be in HH:mm format.");
    } else {
      query.time = t;
    }
  }

  const fromTrimmed = input.timeFrom?.trim() ?? "";
  const toTrimmed = input.timeTo?.trim() ?? "";
  if (fromTrimmed && !toTrimmed) {
    if (!HH_MM_RE.test(fromTrimmed)) {
      addFieldError(errors, "time_from", "time_from must be in HH:mm format.");
    } else {
      addFieldError(errors, "time_to", "time_to is required when time_from is supplied.");
    }
  } else if (toTrimmed && !fromTrimmed) {
    if (!HH_MM_RE.test(toTrimmed)) {
      addFieldError(errors, "time_to", "time_to must be in HH:mm format.");
    } else {
      addFieldError(errors, "time_from", "time_from is required when time_to is supplied.");
    }
  } else if (fromTrimmed && toTrimmed) {
    if (!HH_MM_RE.test(fromTrimmed)) {
      addFieldError(errors, "time_from", "time_from must be in HH:mm format.");
    }
    if (!HH_MM_RE.test(toTrimmed)) {
      addFieldError(errors, "time_to", "time_to must be in HH:mm format.");
    }
    if (HH_MM_RE.test(fromTrimmed) && HH_MM_RE.test(toTrimmed)) {
      // Paired distinct times; `time_from > time_to` is valid (wraps midnight inside same operating date!)
      if (fromTrimmed === toTrimmed) {
        addFieldError(errors, "time_to", "time_to must differ from time_from.");
      } else {
        query.time_from = fromTrimmed;
        query.time_to = toTrimmed;
      }
    }
  }

  if (input.countryCode !== undefined && input.countryCode !== null && input.countryCode.trim() !== "") {
    const cc = input.countryCode.trim().toUpperCase();
    if (!COUNTRY_CODE_RE.test(cc)) {
      addFieldError(errors, "country_code", "country_code must be a 2-letter ISO code.");
    } else {
      query.country_code = cc;
    }
  }

  if (input.currency !== undefined && input.currency !== null && input.currency.trim() !== "") {
    const cur = input.currency.trim().toUpperCase();
    if (!CURRENCY_CODE_RE.test(cur)) {
      addFieldError(errors, "currency", "currency must be a 3-letter ISO code.");
    } else {
      query.currency = cur;
    }
  }

  const checkStringMax = (
    raw: string | null | undefined,
    key: string,
    max: number
  ) => {
    if (raw === undefined || raw === null) {
      return;
    }
    const trimmed = raw.trim();
    if (!trimmed) {
      return;
    }
    if (trimmed.length > max) {
      addFieldError(errors, key, `${key} must be ${max} characters or fewer.`);
    } else {
      query[key] = trimmed;
    }
  };

  checkStringMax(input.sportType, "sport_type", 50);
  checkStringMax(input.courtSize, "court_size", 50);
  checkStringMax(input.surfaceType, "surface_type", 50);
  checkStringMax(input.city, "city", 100);
  checkStringMax(input.search, "search", 100);

  if (typeof input.isIndoor === "boolean") {
    query.is_indoor = input.isIndoor;
  }

  if (input.maxPrice !== undefined && input.maxPrice !== null && String(input.maxPrice).trim() !== "") {
    const mp = parseFiniteNumberInput(input.maxPrice);
    if (mp === null || mp < 0) {
      addFieldError(errors, "max_price", "max_price must be a non-negative number.");
    } else {
      query.max_price = mp;
    }
  }

  if (input.sort !== undefined && input.sort !== null && input.sort.trim() !== "") {
    const s = input.sort.trim();
    if (!ALLOWED_SORTS.has(s)) {
      addFieldError(errors, "sort", "Unsupported sort option.");
    } else if ((s === "distance" || s === "-distance") && !coords.hasCoords) {
      addFieldError(errors, "sort", "Distance sort requires latitude and longitude.");
    } else {
      query.sort = s;
    }
  }

  if (input.perPage !== undefined && input.perPage !== null && String(input.perPage).trim() !== "") {
    const pp = parsePositiveIntInput(input.perPage);
    if (pp === null || pp > 50) {
      addFieldError(errors, "per_page", "per_page must be an integer between 1 and 50.");
    } else {
      query.per_page = pp;
    }
  }

  if (input.page !== undefined && input.page !== null && String(input.page).trim() !== "") {
    const pg = parsePositiveIntInput(input.page);
    if (pg === null) {
      addFieldError(errors, "page", "page must be a positive integer.");
    } else {
      query.page = pg;
    }
  }

  if (Object.keys(errors).length > 0) {
    return err(
      createApiError({
        code: "invalid_request",
        message: "Invalid explore query parameters.",
        fieldErrors: errors as ApiFieldErrors,
        operationId: "A42",
      })
    );
  }

  return ok(query);
}

/**
 * Validates optional paired coordinates for A43 (GET /api/v1/player/pitches/{pitch}).
 */
export function validatePitchDetailQuery(
  input: PitchDetailQueryInput = {}
): Result<ValidatedQueryParams> {
  const errors: Record<string, string[]> = {};
  const query: Record<string, number> = {};
  const coords = validateCoordinatePair(input.latitude, input.longitude, errors);

  if (coords.hasCoords && coords.lat !== undefined && coords.lng !== undefined) {
    query.latitude = coords.lat;
    query.longitude = coords.lng;
  }

  if (Object.keys(errors).length > 0) {
    return err(
      createApiError({
        code: "invalid_request",
        message: "Invalid pitch detail query parameters.",
        fieldErrors: errors as ApiFieldErrors,
        operationId: "A43",
      })
    );
  }

  return ok(query);
}

/**
 * Validates strict YYYY-MM-DD for A44 aligned with Laravel 2eaaed5 VenueTime:
 * - Ordinary window: today through today + 59 inclusive (BOOKABLE_DAYS = 60).
 * - Rejects +60 and beyond.
 * - Allows yesterday (-1 day) ONLY when `allowPriorDayOvernight` is true so Laravel
 *   can determine whether upcoming overnight slots remain.
 */
export function validateAvailableSlotsQuery(
  input: AvailableSlotsQueryInput = {},
  todayIsoDate?: string
): Result<ValidatedQueryParams> {
  if (input.date === undefined || input.date === null || input.date.trim() === "") {
    return ok({});
  }
  const trimmed = input.date.trim();
  const parsedDate = isValidCalendarDate(trimmed);
  if (!parsedDate) {
    return err(
      createApiError({
        code: "invalid_request",
        message: "Invalid availability date parameter.",
        fieldErrors: { date: ["date must be a valid YYYY-MM-DD calendar date."] },
        operationId: "A44",
      })
    );
  }

  if (todayIsoDate) {
    const todayDate = isValidCalendarDate(todayIsoDate);
    if (todayDate) {
      const diffDays = Math.round(
        (parsedDate.getTime() - todayDate.getTime()) / 86_400_000
      );
      const minAllowed = input.allowPriorDayOvernight ? -1 : 0;
      if (diffDays < minAllowed) {
        return err(
          createApiError({
            code: "invalid_request",
            message: "Availability date cannot be in the past.",
            fieldErrors: { date: ["date must be today or in the future."] },
            operationId: "A44",
          })
        );
      }
      if (diffDays > 59) {
        return err(
          createApiError({
            code: "invalid_request",
            message: "Availability date cannot exceed 60 days including today.",
            fieldErrors: { date: ["date must be within today through today + 59 days."] },
            operationId: "A44",
          })
        );
      }
    }
  }

  return ok({ date: trimmed });
}

/* ---------------- Runtime Response Parsers ---------------- */

export function parseExploreResponse(raw: unknown): Result<ExplorePitchesResult> {
  if (!isRecord(raw) || raw.success !== true) {
    return invalidResponse("A42", "expected success envelope");
  }
  if (!Array.isArray(raw.data)) {
    return invalidResponse("A42", "expected data array");
  }
  if (!isRecord(raw.meta) || !isRecord(raw.meta.pagination)) {
    return invalidResponse("A42", "missing meta.pagination");
  }

  const pag = raw.meta.pagination;
  const currentPage = parseStrictId(pag.current_page);
  const perPage = parseStrictId(pag.per_page);
  const total = parseNonNegInt(pag.total);
  const lastPage = parseNonNegInt(pag.last_page);

  if (currentPage === null || perPage === null || total === null || lastPage === null) {
    return invalidResponse("A42", "invalid pagination integers");
  }

  const af = isRecord(raw.meta.applied_filters) ? raw.meta.applied_filters : {};
  const rawSport = af.sport_type;
  const sportType = Array.isArray(rawSport)
    ? rawSport.filter((s): s is string => typeof s === "string")
    : typeof rawSport === "string"
    ? rawSport
    : null;

  // Intentionally omit raw echoed latitude/longitude from domain model
  const appliedFilters: ExploreAppliedFilters = {
    hasCoordinates: af.has_coordinates === true,
    sportType,
    city: parseNullableString(af.city),
    countryCode: parseNullableString(af.country_code),
    currency: parseNullableString(af.currency),
    date: parseNullableString(af.date),
    dateMode: parseNullableString(af.date_mode),
    time: parseNullableString(af.time),
    timeFrom: parseNullableString(af.time_from),
    timeTo: parseNullableString(af.time_to),
    sort: parseNullableString(af.sort),
  };

  const venues: ExploreVenueGroup[] = [];
  for (const item of raw.data) {
    if (!isRecord(item)) {
      return invalidResponse("A42", "venue entry must be an object");
    }
    const id = parseStrictId(item.id);
    if (id === null || typeof item.name !== "string") {
      return invalidResponse("A42", "venue requires positive id and string name");
    }

    const phoneRes = parseOptionalString(item, "phone");
    const distRes = parseOptionalNumber(item, "distance_km");
    const startPriceRes = parseOptionalNumber(item, "starting_price");
    if (!phoneRes.ok || !distRes.ok || !startPriceRes.ok) {
      return invalidResponse("A42", "invalid venue scalar field");
    }

    const rawPitches = hasOwn(item, "pitches") ? item.pitches : [];
    if (!Array.isArray(rawPitches)) {
      return invalidResponse("A42", "venue.pitches must be an array");
    }

    const pitches: ExplorePitchCard[] = [];
    for (const p of rawPitches) {
      if (!isRecord(p)) {
        return invalidResponse("A42", "pitch card must be an object");
      }
      const pId = parseStrictId(p.id);
      if (pId === null || typeof p.name !== "string") {
        return invalidResponse("A42", "pitch card requires id and name");
      }
      const dayRes = parseOptionalNumber(p, "online_day_price");
      const nightRes = parseOptionalNumber(p, "online_night_price");
      const pStartRes = parseOptionalNumber(p, "starting_price");
      if (!dayRes.ok || !nightRes.ok || !pStartRes.ok) {
        return invalidResponse("A42", "invalid pitch card price");
      }

      const pDurRes = parseOptionalNumber(p, "slot_duration_minutes");
      if (!pDurRes.ok) {
        return invalidResponse("A42", "invalid pitch slot_duration_minutes");
      }

      pitches.push({
        id: pId,
        name: p.name,
        sportType: parseNullableString(p.sport_type),
        courtSize: parseNullableString(p.court_size),
        surfaceType: parseNullableString(p.surface_type),
        isIndoor: p.is_indoor === true,
        slotDurationMinutes: typeof pDurRes.value === "number" ? pDurRes.value : null,
        currency: parseNullableString(p.currency),
        onlineDayPrice: dayRes.value,
        onlineNightPrice: nightRes.value,
        startingPrice: pStartRes.value,
        primaryImageUrl: parseNullableString(p.primary_image_url),
      });
    }

    const sportsAvailable = Array.isArray(item.sports_available)
      ? item.sports_available.filter((s): s is string => typeof s === "string")
      : [];

    const pitchesCount =
      typeof item.pitches_count === "number" &&
      Number.isSafeInteger(item.pitches_count) &&
      item.pitches_count >= 0
        ? item.pitches_count
        : pitches.length;

    const rawVenueTz = parseNullableString(item.timezone);
    const validVenueTz = rawVenueTz && isValidIanaTimeZone(rawVenueTz) ? rawVenueTz : null;

    venues.push({
      id,
      name: item.name,
      slug: parseNullableString(item.slug),
      city: parseNullableString(item.city),
      countryCode: parseNullableString(item.country_code),
      currency: parseNullableString(item.currency),
      timezone: validVenueTz,
      address: parseNullableString(item.address),
      phone: phoneRes.value,
      logoUrl: parseNullableString(item.logo_url),
      distanceKm: distRes.value,
      sportsAvailable,
      startingPrice: startPriceRes.value,
      pitchesCount,
      pitches,
    });
  }

  return ok({
    venues,
    pagination: { currentPage, perPage, total, lastPage },
    appliedFilters,
  });
}

export function parsePitchDetailResponse(
  raw: unknown,
  expectedPitchId?: number
): Result<PlayerPitchDetail> {
  if (!isRecord(raw) || raw.success !== true || !isRecord(raw.data)) {
    return invalidResponse("A43", "expected success envelope with data object");
  }
  const d = raw.data;
  const id = parseStrictId(d.id);
  if (id === null || typeof d.name !== "string") {
    return invalidResponse("A43", "pitch requires positive id and name");
  }
  if (expectedPitchId !== undefined && id !== expectedPitchId) {
    return invalidResponse(
      "A43",
      `pitch id mismatch (expected ${expectedPitchId}, received ${id})`
    );
  }

  const dayRes = parseOptionalNumber(d, "online_day_price");
  const nightRes = parseOptionalNumber(d, "online_night_price");
  const distRes = parseOptionalNumber(d, "distance_km");
  const durRes = parseOptionalNumber(d, "slot_duration_minutes");
  if (!dayRes.ok || !nightRes.ok || !distRes.ok || !durRes.ok) {
    return invalidResponse("A43", "invalid numeric pitch field");
  }

  const images: PitchMediaImage[] = [];
  if (Array.isArray(d.images)) {
    for (const img of d.images) {
      if (!isRecord(img)) {
        return invalidResponse("A43", "image entry must be an object");
      }
      const imgId = parseStrictId(img.id);
      if (imgId === null || typeof img.url !== "string") {
        return invalidResponse("A43", "image requires id and url");
      }
      images.push({ id: imgId, url: img.url });
    }
  } else if (hasOwn(d, "images") && d.images !== null) {
    return invalidResponse("A43", "images must be an array or null");
  }

  const videos: PitchMediaVideo[] = [];
  if (Array.isArray(d.videos)) {
    for (const vid of d.videos) {
      if (!isRecord(vid)) {
        return invalidResponse("A43", "video entry must be an object");
      }
      const vidId = parseStrictId(vid.id);
      if (vidId === null || typeof vid.url !== "string") {
        return invalidResponse("A43", "video requires id and url");
      }
      videos.push({
        id: vidId,
        url: vid.url,
        mimeType: parseNullableString(vid.mime_type),
      });
    }
  } else if (hasOwn(d, "videos") && d.videos !== null) {
    return invalidResponse("A43", "videos must be an array or null");
  }

  if (hasOwn(d, "venue") && d.venue !== null && !isRecord(d.venue)) {
    return invalidResponse("A43", "venue must be an object or null");
  }
  const v = isRecord(d.venue) ? d.venue : {};
  const vPhoneRes = parseOptionalString(v, "phone");
  const vLatRes = parseOptionalNumber(v, "latitude");
  const vLngRes = parseOptionalNumber(v, "longitude");
  if (!vPhoneRes.ok || !vLatRes.ok || !vLngRes.ok) {
    return invalidResponse("A43", "invalid venue field");
  }

  const rawDetailTz = parseNullableString(d.timezone);
  const venueTimeZone =
    rawDetailTz && isValidIanaTimeZone(rawDetailTz) ? rawDetailTz : null;
  const rawCountry = parseNullableString(d.country_code);
  const rawCurrency = parseNullableString(d.currency);

  return ok({
    id,
    name: d.name,
    description: parseNullableString(d.description),
    sportType: parseNullableString(d.sport_type),
    courtSize: parseNullableString(d.court_size),
    surfaceType: parseNullableString(d.surface_type),
    isIndoor: d.is_indoor === true,
    onlineDayPrice: dayRes.value,
    onlineNightPrice: nightRes.value,
    nightStartAt: parseNullableString(d.night_start_at),
    openingTime: parseNullableString(d.opening_time),
    closingTime: parseNullableString(d.closing_time),
    slotDurationMinutes:
      typeof durRes.value === "number" ? durRes.value : null,
    venueTimeZone,
    countryCode: rawCountry && COUNTRY_CODE_RE.test(rawCountry) ? rawCountry : null,
    currency: rawCurrency && CURRENCY_CODE_RE.test(rawCurrency) ? rawCurrency : null,
    amenities: Array.isArray(d.amenities)
      ? d.amenities.filter((a): a is string => typeof a === "string")
      : [],
    images,
    videos,
    distanceKm: distRes.value,
    venue: {
      id: parseStrictId(v.id),
      name: parseNullableString(v.name),
      city: parseNullableString(v.city),
      address: parseNullableString(v.address),
      phone: vPhoneRes.value,
      description: parseNullableString(v.description),
      logoUrl: parseNullableString(v.logo_url),
      latitude: vLatRes.value,
      longitude: vLngRes.value,
    },
  });
}

export function parseAvailableSlotsResponse(
  raw: unknown,
  operatingHours?: {
    readonly openingTime?: string | null;
    readonly closingTime?: string | null;
  },
  expected?: {
    readonly pitchId?: number;
    readonly date?: string;
  }
): Result<PlayerAvailableSlotsResult> {
  if (!isRecord(raw) || raw.success !== true || !isRecord(raw.data)) {
    return invalidResponse("A44", "expected success envelope with data object");
  }
  const d = raw.data;
  if (!isRecord(d.pitch)) {
    return invalidResponse("A44", "missing pitch summary");
  }
  const pitchId = parseStrictId(d.pitch.id);
  if (pitchId === null || typeof d.pitch.name !== "string") {
    return invalidResponse("A44", "pitch requires positive id and name");
  }
  if (expected?.pitchId !== undefined && pitchId !== expected.pitchId) {
    return invalidResponse(
      "A44",
      `pitch id mismatch (expected ${expected.pitchId}, received ${pitchId})`
    );
  }
  if (typeof d.date !== "string" || !isValidCalendarDate(d.date)) {
    return invalidResponse("A44", "date must be valid YYYY-MM-DD");
  }
  if (expected?.date !== undefined && d.date !== expected.date) {
    return invalidResponse(
      "A44",
      `operating date mismatch (expected ${expected.date}, received ${d.date})`
    );
  }
  if (!Array.isArray(d.slots)) {
    return invalidResponse("A44", "slots must be an array");
  }

  const availableCount = parseNonNegInt(d.available_count);
  if (availableCount === null) {
    return invalidResponse("A44", "available_count must be a non-negative integer");
  }
  if (availableCount !== d.slots.length) {
    return invalidResponse(
      "A44",
      `available_count (${availableCount}) does not match slots length (${d.slots.length})`
    );
  }

  const rawResTz = parseNullableString(d.timezone);
  if (rawResTz !== null && !isValidIanaTimeZone(rawResTz)) {
    return invalidResponse("A44", `invalid IANA timezone (${rawResTz})`);
  }
  const rawResCurrency = parseNullableString(d.currency);
  if (rawResCurrency !== null && !CURRENCY_CODE_RE.test(rawResCurrency)) {
    return invalidResponse("A44", `invalid currency code (${rawResCurrency})`);
  }
  const pitchDurRes = parseOptionalNumber(d.pitch, "slot_duration_minutes");
  if (!pitchDurRes.ok) {
    return invalidResponse("A44", "invalid pitch.slot_duration_minutes");
  }

  const seenSlotIds = new Set<number>();
  const slots: PlayerAvailableSlot[] = [];
  for (const s of d.slots) {
    if (!isRecord(s)) {
      return invalidResponse("A44", "slot item must be an object");
    }
    const slotId = parseStrictId(s.id);
    if (
      slotId === null ||
      typeof s.start_time !== "string" ||
      typeof s.end_time !== "string"
    ) {
      return invalidResponse("A44", "slot requires id, start_time, and end_time");
    }
    if (seenSlotIds.has(slotId)) {
      return invalidResponse("A44", `duplicate slot id (${slotId})`);
    }
    seenSlotIds.add(slotId);

    if (!CLOCK_TIME_RE.test(s.start_time) || !CLOCK_TIME_RE.test(s.end_time)) {
      return invalidResponse("A44", "slot start_time and end_time must be valid HH:mm(:ss) clock times");
    }

    const dateRes = parseOptionalString(s, "date");
    const priceRes = parseOptionalNumber(s, "online_price");
    const slotDurRes = parseOptionalNumber(s, "duration_minutes");
    const depositRes = parseOptionalNumber(s, "deposit_amount");
    const remainingRes = parseOptionalNumber(s, "remaining_amount");
    if (!dateRes.ok || !priceRes.ok || !slotDurRes.ok || !depositRes.ok || !remainingRes.ok) {
      return invalidResponse("A44", "invalid slot numeric/date field");
    }
    const slotCurrency = parseNullableString(s.currency);
    if (slotCurrency !== null && !CURRENCY_CODE_RE.test(slotCurrency)) {
      return invalidResponse("A44", `invalid slot currency (${slotCurrency})`);
    }

    const rawOperatingDate = dateRes.value ?? null;
    if (rawOperatingDate !== null && rawOperatingDate !== d.date) {
      return invalidResponse(
        "A44",
        `slot operating date (${rawOperatingDate}) conflicts with response date (${d.date})`
      );
    }
    let actualDate: string | null = null;
    let isOvernightRollover = false;
    let unresolvedDateReason: PlayerAvailableSlot["unresolvedDateReason"] = null;

    if (
      rawOperatingDate !== null &&
      operatingHours?.openingTime &&
      operatingHours?.closingTime
    ) {
      const resolved = resolveActualCalendarDate(
        rawOperatingDate,
        s.start_time,
        operatingHours.openingTime,
        operatingHours.closingTime
      );
      if (resolved.status === "resolved") {
        actualDate = resolved.actualDate;
        isOvernightRollover = resolved.isOvernightRollover;
      } else {
        unresolvedDateReason = resolved.reason;
      }
    }

    slots.push({
      id: slotId,
      operatingDate: rawOperatingDate,
      actualDate,
      isOvernightRollover,
      unresolvedDateReason,
      startTime: s.start_time,
      endTime: s.end_time,
      timeLabel: parseNullableString(s.time_label),
      durationMinutes: typeof slotDurRes.value === "number" ? slotDurRes.value : null,
      depositAmount: depositRes.value,
      remainingAmount: remainingRes.value,
      currency: slotCurrency ?? rawResCurrency,
      onlinePrice: priceRes.value,
    });
  }

  return ok({
    pitch: {
      id: pitchId,
      name: d.pitch.name,
      slotDurationMinutes: typeof pitchDurRes.value === "number" ? pitchDurRes.value : null,
    },
    date: d.date,
    timezone: rawResTz,
    currency: rawResCurrency,
    countryCode: parseNullableString(d.country_code),
    availableCount,
    slots,
    channelStatusProvided: false,
  });
}
