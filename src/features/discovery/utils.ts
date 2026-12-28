import type { Locale } from "@/i18n/config";
import type {
  ExplorePitchesQueryInput,
  PlayerAvailableSlot,
} from "./adapters/types";

export function localizePath(locale: Locale, routePath: string): string {
  const clean = routePath.startsWith("/") ? routePath : `/${routePath}`;
  if (locale === "en") {
    return clean === "/" ? "/en" : `/en${clean}`;
  }
  return clean;
}

export function buildExploreHref(
  locale: Locale,
  filters: ExplorePitchesQueryInput
): string {
  const params = new URLSearchParams();
  const add = (key: string, val: string | number | boolean | null | undefined) => {
    if (val === undefined || val === null || val === "") {
      return;
    }
    params.set(key, typeof val === "boolean" ? (val ? "1" : "0") : String(val));
  };

  add("search", filters.search);
  add("city", filters.city);
  add("sport_type", filters.sportType);
  add("court_size", filters.courtSize);
  add("surface_type", filters.surfaceType);
  add("is_indoor", filters.isIndoor);
  add("max_price", filters.maxPrice);
  add("date", filters.date);
  add("time", filters.time);
  add("time_from", filters.timeFrom);
  add("time_to", filters.timeTo);
  add("sort", filters.sort);
  if (filters.page && Number(filters.page) > 1) {
    add("page", filters.page);
  }
  if (filters.perPage && Number(filters.perPage) !== 15) {
    add("per_page", filters.perPage);
  }
  // Intentionally never persist latitude/longitude in shareable navigation URLs!

  const qs = params.toString();
  const base = localizePath(locale, "/explore");
  return qs ? `${base}?${qs}` : base;
}

export function isDialablePhone(phone: string | null | undefined): boolean {
  if (!phone) {
    return false;
  }
  const stripped = phone.trim().replace(/[\s()-]/g, "");
  return /^\+?\d{7,15}$/.test(stripped);
}

export function toTelHref(phone: string): string {
  return `tel:${phone.trim().replace(/[\s()-]/g, "")}`;
}

export function sortAvailableSlotsChronologically(
  slots: readonly PlayerAvailableSlot[]
): readonly PlayerAvailableSlot[] {
  return [...slots].sort((a, b) => {
    const aDate = a.actualDate ?? a.operatingDate ?? "9999-99-99";
    const bDate = b.actualDate ?? b.operatingDate ?? "9999-99-99";
    if (aDate !== bDate) {
      return aDate.localeCompare(bDate);
    }
    if (a.startTime !== b.startTime) {
      return a.startTime.localeCompare(b.startTime);
    }
    return a.id - b.id;
  });
}

const SPORT_LABELS: Record<string, Record<Locale, string>> = {
  football: { ar: "كرة قدم", en: "Football" },
  padel: { ar: "بادل", en: "Padel" },
  basketball: { ar: "كرة سلة", en: "Basketball" },
  tennis: { ar: "تنس", en: "Tennis" },
};

const CITY_LABELS: Record<string, Record<Locale, string>> = {
  Cairo: { ar: "القاهرة", en: "Cairo" },
  Giza: { ar: "الجيزة", en: "Giza" },
  Alexandria: { ar: "الإسكندرية", en: "Alexandria" },
  "New Cairo": { ar: "القاهرة الجديدة", en: "New Cairo" },
  "Sheikh Zayed": { ar: "الشيخ زايد", en: "Sheikh Zayed" },
};

const SURFACE_LABELS: Record<string, Record<Locale, string>> = {
  artificial: { ar: "نجيل صناعي", en: "Artificial turf" },
  artificial_grass: { ar: "نجيل صناعي", en: "Artificial grass" },
  artificial_turf: { ar: "نجيل صناعي", en: "Artificial turf" },
  hybrid: { ar: "نجيل هجين", en: "Hybrid turf" },
  hybrid_turf: { ar: "نجيل هجين", en: "Hybrid turf" },
  natural: { ar: "نجيل طبيعي", en: "Natural grass" },
  natural_grass: { ar: "نجيل طبيعي", en: "Natural grass" },
  panoramic_turf: { ar: "أرضية بادل زجاجية", en: "Panoramic padel turf" },
  clay: { ar: "ترابية", en: "Clay" },
  hard_court: { ar: "أرضية صلبة", en: "Hard court" },
};

const AMENITY_LABELS: Record<string, Record<Locale, string>> = {
  lighting: { ar: "كشّافات ليلية", en: "Floodlights" },
  parking: { ar: "مواقف سيارات", en: "Parking" },
  changing_rooms: { ar: "غرف تغيير ملابس", en: "Changing rooms" },
  cafe: { ar: "كافيه ومشروبات", en: "Café" },
  water: { ar: "مياه شرب", en: "Drinking water" },
  seating: { ar: "مدرجات وجلوس", en: "Seating area" },
  prayer_room: { ar: "مصلى", en: "Prayer room" },
  equipment_rental: { ar: "تأجير أدوات", en: "Gear rental" },
  indoor: { ar: "ملعب مغطى", en: "Indoor hall" },
};

export function formatSportLabel(sport: string | null, locale: Locale): string {
  if (!sport) return locale === "ar" ? "رياضة أخرى" : "Other sport";
  return SPORT_LABELS[sport.toLowerCase()]?.[locale] ?? sport;
}

export function formatCityLabel(city: string | null, locale: Locale): string {
  if (!city) return locale === "ar" ? "مدينة غير محددة" : "Unspecified city";
  return CITY_LABELS[city]?.[locale] ?? city;
}

export function formatCourtSizeLabel(size: string | null, locale: Locale): string {
  if (!size) return "";
  const lower = size.toLowerCase().trim();
  if (lower === "double") return locale === "ar" ? "زوجي" : "Double";
  if (lower === "single") return locale === "ar" ? "فردي" : "Single";
  if (lower === "5x5" || lower === "5v5") return "5×5";
  if (lower === "7x7" || lower === "7v7") return "7×7";
  if (lower === "11x11" || lower === "11v11") return "11×11";
  return size;
}

export function formatSurfaceLabel(surface: string | null, locale: Locale): string {
  if (!surface) return locale === "ar" ? "غير محدد" : "Unspecified";
  const key = surface.toLowerCase().trim().replace(/[\s-]+/g, "_");
  return SURFACE_LABELS[key]?.[locale] ?? surface;
}

export function formatAmenityLabel(key: string, locale: Locale): string {
  return AMENITY_LABELS[key.toLowerCase()]?.[locale] ?? key;
}

const ISO_CALENDAR_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Pure strict YYYY-MM-DD calendar check (safe for both client and server modules).
 * Rejects impossible dates like 2026-12-32, 2027-01-00, and non-leap 2027-02-29.
 */
export function isValidIsoCalendarDate(dateStr: string): boolean {
  const m = dateStr.match(ISO_CALENDAR_DATE_RE);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function addDaysIso(isoDate: string, days: number): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

const ALLOWED_RETURN_QUERY_KEYS = new Set([
  "search",
  "city",
  "sport_type",
  "court_size",
  "surface_type",
  "is_indoor",
  "max_price",
  "date",
  "time",
  "time_from",
  "time_to",
  "sort",
  "page",
  "per_page",
]);

/**
 * Validates and re-localizes a return_to parameter pointing strictly to Explore.
 * Rejects external origins, protocol-relative URLs, non-Explore paths, and coordinates.
 */
export function validateSafeExploreReturn(
  raw: string | null | undefined,
  locale: Locale
): string {
  const fallback = localizePath(locale, "/explore");
  if (!raw || typeof raw !== "string") {
    return fallback;
  }
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed, "https://suffara.local");
  } catch {
    return fallback;
  }

  if (parsed.origin !== "https://suffara.local") {
    return fallback;
  }
  if (
    parsed.pathname !== "/explore" &&
    parsed.pathname !== "/ar/explore" &&
    parsed.pathname !== "/en/explore"
  ) {
    return fallback;
  }

  const safeParams = new URLSearchParams();
  for (const [key, value] of parsed.searchParams.entries()) {
    if (!ALLOWED_RETURN_QUERY_KEYS.has(key) || !value.trim()) {
      continue;
    }
    if ((key === "page" || key === "per_page") && !/^[1-9]\d*$/.test(value.trim())) {
      continue;
    }
    safeParams.set(key, value.trim().slice(0, 100));
  }

  const qs = safeParams.toString();
  return qs ? `${fallback}?${qs}` : fallback;
}
