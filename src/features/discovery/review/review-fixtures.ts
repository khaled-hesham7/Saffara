import type {
  ExplorePitchesQueryInput,
  ExplorePitchesResult,
  PlayerAvailableSlot,
  PlayerAvailableSlotsResult,
  PlayerPitchDetail,
} from "@/features/discovery/adapters/types";
import { getServerTodayIsoDate } from "@/features/discovery/adapters/validators";
import { resolveActualCalendarDate } from "@/lib/format";
import { createApiError, err, ok, type Result } from "@/lib/results";

/**
 * Explicitly marked synthetic M06 visual-review fixtures.
 * EXCLUDED from normal production builds via webpack NormalModuleReplacementPlugin
 * (DiscoveryFixtureProvider.enabled.ts -> DiscoveryFixtureProvider.disabled.ts).
 * Zero real venues, zero real phone numbers, zero real player data.
 */

interface FixturePitchRecord {
  readonly detail: PlayerPitchDetail;
  readonly venueSlug: string;
  readonly baseSlots: readonly {
    readonly idBase: number;
    readonly startTime: string;
    readonly endTime: string;
    readonly onlinePrice: number | null;
  }[];
  /** Simulates venues whose public list has empty online slots for general-contact fallback testing. */
  readonly emptyOnlineSlotsOnOffset?: number;
}

const REVIEW_PITCHES: readonly FixturePitchRecord[] = [
  {
    venueSlug: "al-gezirah-arena-review",
    detail: {
      id: 901,
      name: "خماسي الأضواء ١ · Light Arena 1",
      description:
        "ملعب خماسي خارجي بنجيل صناعي معتمد وكشّافات LED ليلية واضحة، مناسب لمباريات المجموعات بعد منتصف الليل.",
      sportType: "football",
      courtSize: "5x5",
      surfaceType: "artificial",
      isIndoor: false,
      onlineDayPrice: 320,
      onlineNightPrice: 420,
      nightStartAt: "17:00",
      openingTime: "18:00",
      closingTime: "03:00",
      slotDurationMinutes: 60,
      venueTimeZone: "Africa/Cairo",
      amenities: ["lighting", "parking", "changing_rooms", "cafe", "water"],
      images: [
        { id: 1, url: "/images/suffara/hero-floodlights.jpg" },
        { id: 2, url: "/images/suffara/sport-football.jpg" },
      ],
      videos: [],
      distanceKm: 2.4,
      venue: {
        id: 501,
        name: "ساحة الجزيرة الرياضية (بيانات معاينة)",
        city: "Cairo",
        address: "شارع تجريبي — مدينة نصر، القاهرة",
        phone: "01000000901",
        description: "مجمع ملاعب خارجي للمعاينة البصرية فقط — جميع الأرقام والأسعار وهمية.",
        logoUrl: null,
        latitude: 30.0561,
        longitude: 31.3301,
      },
    },
    baseSlots: [
      { idBase: 1, startTime: "20:00", endTime: "21:00", onlinePrice: 420 },
      { idBase: 2, startTime: "21:00", endTime: "22:00", onlinePrice: 420 },
      { idBase: 3, startTime: "23:00", endTime: "00:00", onlinePrice: 420 },
      { idBase: 4, startTime: "00:00", endTime: "01:00", onlinePrice: 420 },
      { idBase: 5, startTime: "01:00", endTime: "02:00", onlinePrice: 420 },
    ],
  },
  {
    venueSlug: "al-gezirah-arena-review",
    detail: {
      id: 902,
      name: "ملعب سباعي بريميوم · 7-a-side Court",
      description:
        "ملعب سباعي واسع بمدرجات جانبية ومواقف سيارات قريبة لفرق الشركات والبطولات الودية.",
      sportType: "football",
      courtSize: "7x7",
      surfaceType: "hybrid",
      isIndoor: false,
      onlineDayPrice: 540,
      onlineNightPrice: 680,
      nightStartAt: "17:00",
      openingTime: "16:00",
      closingTime: "02:00",
      slotDurationMinutes: 60,
      venueTimeZone: "Africa/Cairo",
      amenities: ["lighting", "parking", "seating", "prayer_room"],
      images: [{ id: 3, url: "/images/suffara/sport-football.jpg" }],
      videos: [],
      distanceKm: 2.4,
      venue: {
        id: 501,
        name: "ساحة الجزيرة الرياضية (بيانات معاينة)",
        city: "Cairo",
        address: "شارع تجريبي — مدينة نصر، القاهرة",
        phone: "01000000901",
        description: "مجمع ملاعب خارجي للمعاينة البصرية فقط — جميع الأرقام والأسعار وهمية.",
        logoUrl: null,
        latitude: 30.0561,
        longitude: 31.3301,
      },
    },
    baseSlots: [
      { idBase: 1, startTime: "19:00", endTime: "20:00", onlinePrice: 680 },
      { idBase: 2, startTime: "22:00", endTime: "23:00", onlinePrice: 680 },
    ],
  },
  {
    venueSlug: "palm-padel-giza-review",
    detail: {
      id: 903,
      name: "بادل بانوراما زجاجي · Glass Padel A",
      description:
        "ملعب بادل زجاجي مزدوج بإضاءة LED بدون وهج وأرضية معتمدة مع تأجير مضارب في الاستقبال.",
      sportType: "padel",
      courtSize: "double",
      surfaceType: "panoramic_turf",
      isIndoor: false,
      onlineDayPrice: 380,
      onlineNightPrice: 480,
      nightStartAt: "18:00",
      openingTime: "10:00",
      closingTime: "01:00",
      slotDurationMinutes: 60,
      venueTimeZone: "Africa/Cairo",
      amenities: ["lighting", "equipment_rental", "cafe", "changing_rooms"],
      images: [{ id: 4, url: "/images/suffara/sport-padel.jpg" }],
      videos: [],
      distanceKm: 5.1,
      venue: {
        id: 502,
        name: "نادي بالم بادل (بيانات معاينة)",
        city: "Giza",
        address: "طريق تجريبي — الشيخ زايد، الجيزة",
        phone: "01000000903",
        description: "مجمع ملاعب بادل زجاجية للمعاينة البصرية فقط.",
        logoUrl: null,
        latitude: 30.0252,
        longitude: 30.9882,
      },
    },
    baseSlots: [
      { idBase: 1, startTime: "18:00", endTime: "19:00", onlinePrice: 480 },
      { idBase: 2, startTime: "20:00", endTime: "21:00", onlinePrice: 480 },
      { idBase: 3, startTime: "00:00", endTime: "01:00", onlinePrice: 480 },
    ],
    emptyOnlineSlotsOnOffset: 1,
  },
  {
    venueSlug: "alex-harbor-court-review",
    detail: {
      id: 904,
      name: "ملعب الكورنيش المغطى · Indoor Court",
      description:
        "ملعب مغطى بدون صور مرفوعة بعد لاختبار حالة الصورة البديلة والسعر الصفري التجريبي وغياب رقم الهاتف.",
      sportType: "football",
      courtSize: "5x5",
      surfaceType: "artificial",
      isIndoor: true,
      onlineDayPrice: 0,
      onlineNightPrice: 360,
      nightStartAt: "18:00",
      openingTime: "09:00",
      closingTime: "23:00",
      slotDurationMinutes: 60,
      venueTimeZone: "Africa/Cairo",
      amenities: ["indoor", "lighting"],
      images: [],
      videos: [],
      distanceKm: null,
      venue: {
        id: 503,
        name: "مركز الميناء الرياضي (بيانات معاينة)",
        city: "Alexandria",
        address: "شارع تجريبي — سموحة، الإسكندرية",
        phone: null, // Intentionally missing phone for P08 fallback verification
        description: "حالة اختبار: ملعب بدون صور ورقم هاتف غير متاح.",
        logoUrl: null,
        latitude: null,
        longitude: null,
      },
    },
    baseSlots: [
      { idBase: 1, startTime: "11:00", endTime: "12:00", onlinePrice: 0 },
      { idBase: 2, startTime: "21:00", endTime: "22:00", onlinePrice: 360 },
    ],
  },
];

function computeDayOffset(targetIso: string, todayIso: string): number {
  const t = Date.parse(`${targetIso}T00:00:00Z`);
  const base = Date.parse(`${todayIso}T00:00:00Z`);
  return Math.round((t - base) / 86_400_000);
}

export function getReviewExploreResult(
  input: ExplorePitchesQueryInput
): Result<ExplorePitchesResult> {
  const search = (input.search ?? "").trim().toLowerCase();
  const city = (input.city ?? "").trim().toLowerCase();
  const sport = (input.sportType ?? "").trim().toLowerCase();
  const surface = (input.surfaceType ?? "").trim().toLowerCase();
  const courtSize = (input.courtSize ?? "").trim().toLowerCase();
  const isIndoor = typeof input.isIndoor === "boolean" ? input.isIndoor : null;
  const maxPrice =
    input.maxPrice !== undefined && input.maxPrice !== null && String(input.maxPrice).trim() !== ""
      ? Number(input.maxPrice)
      : null;

  const matchingPitches = REVIEW_PITCHES.filter((rec) => {
    const p = rec.detail;
    const v = p.venue;
    if (city && !(v.city ?? "").toLowerCase().includes(city)) return false;
    if (sport && (p.sportType ?? "").toLowerCase() !== sport) return false;
    if (surface && (p.surfaceType ?? "").toLowerCase() !== surface) return false;
    if (courtSize && (p.courtSize ?? "").toLowerCase() !== courtSize) return false;
    if (isIndoor !== null && p.isIndoor !== isIndoor) return false;
    if (maxPrice !== null && Number.isFinite(maxPrice)) {
      const minP = Math.min(p.onlineDayPrice ?? Infinity, p.onlineNightPrice ?? Infinity);
      if (minP > maxPrice) return false;
    }
    if (search) {
      const hay = `${p.name} ${v.name ?? ""} ${v.city ?? ""} ${v.address ?? ""} ${p.sportType ?? ""}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  // Group matching pitches by venue ID (A42 ExploreVenueGroup contract)
  const venueMap = new Map<number, FixturePitchRecord[]>();
  for (const rec of matchingPitches) {
    const vid = rec.detail.venue.id ?? 0;
    const arr = venueMap.get(vid) ?? [];
    arr.push(rec);
    venueMap.set(vid, arr);
  }

  let venues = Array.from(venueMap.entries()).map(([vid, recs]) => {
    const first = recs[0].detail.venue;
    const sports = Array.from(
      new Set(
        recs
          .map((r) => r.detail.sportType)
          .filter((s): s is string => typeof s === "string" && s.length > 0)
      )
    );
    const allPrices = recs.flatMap((r) =>
      [r.detail.onlineDayPrice, r.detail.onlineNightPrice].filter(
        (n): n is number => typeof n === "number"
      )
    );
    const startingPrice = allPrices.length > 0 ? Math.min(...allPrices) : null;

    return {
      id: vid,
      name: first.name ?? "Venue",
      slug: recs[0].venueSlug,
      city: first.city,
      address: first.address,
      phone: first.phone,
      logoUrl: first.logoUrl,
      distanceKm: input.latitude != null && input.longitude != null ? recs[0].detail.distanceKm : null,
      sportsAvailable: sports,
      startingPrice,
      pitchesCount: recs.length,
      pitches: recs.map((r) => {
        const day = r.detail.onlineDayPrice;
        const night = r.detail.onlineNightPrice;
        const minRate =
          typeof day === "number" && typeof night === "number"
            ? Math.min(day, night)
            : typeof day === "number"
            ? day
            : typeof night === "number"
            ? night
            : null;
        return {
          id: r.detail.id,
          name: r.detail.name,
          sportType: r.detail.sportType,
          courtSize: r.detail.courtSize,
          surfaceType: r.detail.surfaceType,
          isIndoor: r.detail.isIndoor,
          onlineDayPrice: day,
          onlineNightPrice: night,
          startingPrice: minRate,
          primaryImageUrl: r.detail.images[0]?.url ?? null,
        };
      }),
    };
  });

  // Sort safely according to A42 contract
  const sort = input.sort ?? (input.latitude != null && input.longitude != null ? "distance" : "-created_at");
  venues = [...venues].sort((a, b) => {
    switch (sort) {
      case "name":
        return a.name.localeCompare(b.name);
      case "-name":
        return b.name.localeCompare(a.name);
      case "city":
        return (a.city ?? "").localeCompare(b.city ?? "");
      case "-city":
        return (b.city ?? "").localeCompare(a.city ?? "");
      case "distance":
        return (a.distanceKm ?? 999) - (b.distanceKm ?? 999);
      case "-distance":
        return (b.distanceKm ?? -1) - (a.distanceKm ?? -1);
      default:
        return a.id - b.id;
    }
  });

  const perPage = Math.max(1, Math.min(50, Number(input.perPage ?? 15) || 15));
  const total = venues.length;
  const lastPage = Math.max(1, Math.ceil(total / perPage));
  const currentPage = Math.max(1, Math.min(lastPage, Number(input.page ?? 1) || 1));
  const paged = venues.slice((currentPage - 1) * perPage, currentPage * perPage);

  return ok({
    venues: paged,
    pagination: {
      currentPage,
      perPage,
      total,
      lastPage,
    },
    appliedFilters: {
      hasCoordinates: input.latitude != null && input.longitude != null,
      sportType: input.sportType ?? null,
      city: input.city ?? null,
      date: input.date ?? null,
      time: input.time ?? null,
      timeFrom: input.timeFrom ?? null,
      timeTo: input.timeTo ?? null,
      sort,
    },
  });
}

export function getReviewPitchDetail(pitchId: number): Result<PlayerPitchDetail> {
  const rec = REVIEW_PITCHES.find((r) => r.detail.id === pitchId);
  if (!rec) {
    return err(
      createApiError({
        code: "not_found",
        status: 404,
        message: "Pitch not found in review fixtures.",
        operationId: "A43",
      })
    );
  }
  return ok(rec.detail);
}

export function getReviewAvailableSlots(
  pitchId: number,
  dateIso: string,
  simulateRefreshChange?: boolean
): Result<PlayerAvailableSlotsResult> {
  const rec = REVIEW_PITCHES.find((r) => r.detail.id === pitchId);
  if (!rec) {
    return err(
      createApiError({
        code: "not_found",
        status: 404,
        message: "Pitch not found in review fixtures.",
        operationId: "A44",
      })
    );
  }

  const todayIso = getServerTodayIsoDate();
  const offset = computeDayOffset(dateIso, todayIso);
  if (rec.emptyOnlineSlotsOnOffset !== undefined && offset === rec.emptyOnlineSlotsOnOffset) {
    return ok({
      pitch: { id: rec.detail.id, name: rec.detail.name },
      date: dateIso,
      availableCount: 0,
      slots: [],
      channelStatusProvided: false,
    });
  }

  // Optional simulation: after returning from a call, drop one slot & bump another's price
  const baseList = simulateRefreshChange
    ? rec.baseSlots
        .filter((s) => s.startTime !== "01:00")
        .map((s) =>
          s.startTime === "00:00" && typeof s.onlinePrice === "number"
            ? { ...s, onlinePrice: s.onlinePrice + 50 }
            : s
        )
    : rec.baseSlots;

  const slots: PlayerAvailableSlot[] = baseList.map((s) => {
    const resolved = resolveActualCalendarDate(
      dateIso,
      s.startTime,
      rec.detail.openingTime,
      rec.detail.closingTime
    );
    return {
      id: pitchId * 1000 + Math.abs(offset) * 10 + s.idBase,
      operatingDate: dateIso,
      actualDate: resolved.status === "resolved" ? resolved.actualDate : null,
      isOvernightRollover:
        resolved.status === "resolved" ? resolved.isOvernightRollover : false,
      unresolvedDateReason: resolved.status === "unresolved" ? resolved.reason : null,
      startTime: s.startTime,
      endTime: s.endTime,
      timeLabel: `${s.startTime} - ${s.endTime}`,
      onlinePrice: s.onlinePrice,
    };
  });

  return ok({
    pitch: { id: rec.detail.id, name: rec.detail.name },
    date: dateIso,
    availableCount: slots.length,
    slots,
    channelStatusProvided: false,
  });
}
