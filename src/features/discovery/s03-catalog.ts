import type { Locale } from "@/i18n/config";

export interface S03TermEntry {
  readonly slug: string;
  readonly apiValue: string;
  readonly labels: { readonly ar: string; readonly en: string };
}

export interface S03ResolvedCombination {
  readonly sport: S03TermEntry;
  readonly city: S03TermEntry;
}

/**
 * Explicit verified mappings from localized URL slugs to A42 query terms.
 * Unsupported slugs return null so S03 serves a genuine HTTP 404 (never fabricated landing pages!).
 */
export const S03_SPORTS: readonly S03TermEntry[] = [
  {
    slug: "football",
    apiValue: "football",
    labels: { ar: "كرة القدم", en: "Football" },
  },
  {
    slug: "padel",
    apiValue: "padel",
    labels: { ar: "البادل", en: "Padel" },
  },
];

export const S03_CITIES: readonly S03TermEntry[] = [
  {
    slug: "cairo",
    apiValue: "Cairo",
    labels: { ar: "القاهرة", en: "Cairo" },
  },
  {
    slug: "giza",
    apiValue: "Giza",
    labels: { ar: "الجيزة", en: "Giza" },
  },
  {
    slug: "alexandria",
    apiValue: "Alexandria",
    labels: { ar: "الإسكندرية", en: "Alexandria" },
  },
];

export function resolveS03Combination(
  sportSlug: string,
  citySlug: string
): S03ResolvedCombination | null {
  const s = sportSlug.trim().toLowerCase();
  const c = citySlug.trim().toLowerCase();
  const sport = S03_SPORTS.find((item) => item.slug === s);
  const city = S03_CITIES.find((item) => item.slug === c);
  if (!sport || !city) {
    return null;
  }
  return { sport, city };
}

export function getS03Copy(
  combo: S03ResolvedCombination,
  locale: Locale
): {
  readonly heading: string;
  readonly subtitle: string;
  readonly metaTitle: string;
  readonly metaDesc: string;
  readonly refineInExplore: string;
  readonly emptyTitle: string;
  readonly emptyBody: string;
  readonly errorTitle: string;
  readonly errorBody: string;
  readonly unconfiguredTitle: string;
  readonly unconfiguredBody: string;
  readonly browseAll: string;
  readonly viewPitch: string;
  readonly startingFrom: string;
  readonly dayRate: string;
  readonly nightRate: string;
  readonly prevPage: string;
  readonly nextPage: string;
  readonly pageIndicator: string;
  readonly freeLabel: string;
  readonly unavailableLabel: string;
  readonly breadcrumbHome: string;
  readonly breadcrumbExplore: string;
} {
  const sportName = combo.sport.labels[locale];
  const cityName = combo.city.labels[locale];

  if (locale === "en") {
    return {
      heading: `${sportName} pitches in ${cityName}`,
      subtitle: `Compare verified ${sportName.toLowerCase()} venues in ${cityName}, check online day and night rates, and open any pitch to confirm times by phone.`,
      metaTitle: `${sportName} pitches in ${cityName} | Suffara`,
      metaDesc: `Browse ${sportName.toLowerCase()} courts in ${cityName} with clear evening schedules and direct venue phone contact.`,
      refineInExplore: "Adjust filters in Explore",
      emptyTitle: `No ${sportName.toLowerCase()} venues listed in ${cityName} right now`,
      emptyBody: "Try browsing another city or adjusting your search filters in Explore.",
      errorTitle: "Could not load venues temporarily",
      errorBody: "Please try reloading this page in a moment or return to Explore.",
      unconfiguredTitle: "Live discovery is not connected in this environment",
      unconfiguredBody: "No live API origin is configured here, so no fictional venues are shown.",
      browseAll: "Browse all pitches",
      viewPitch: "View times & details",
      startingFrom: "From",
      dayRate: "Day",
      nightRate: "Night",
      prevPage: "Previous",
      nextPage: "Next",
      pageIndicator: "Page {current} of {last}",
      freeLabel: "Free (0)",
      unavailableLabel: "Unavailable",
      breadcrumbHome: "Home",
      breadcrumbExplore: "Explore",
    };
  }

  return {
    heading: `ملاعب ${sportName} في ${cityName}`,
    subtitle: `قارن بين مجمّعات ${sportName} في ${cityName}، وراجع الأسعار الأونلاين النهارية والليلية ثم افتح الملعب لتأكيد الميعاد بالاتصال المباشر.`,
    metaTitle: `ملاعب ${sportName} في ${cityName} | صفّارة`,
    metaDesc: `تصفّح ملاعب ${sportName} في ${cityName} مع مواعيد مسائية واضحة وتواصل مباشر بالملعب.`,
    refineInExplore: "تعديل الفلاتر في الاستكشاف",
    emptyTitle: `لا توجد ملاعب ${sportName} متاحة في ${cityName} حالياً`,
    emptyBody: "جرّب مدينة أخرى أو عدّل معايير البحث في صفحة الاستكشاف.",
    errorTitle: "تعذّر تحميل الملاعب مؤقتاً",
    errorBody: "أعد تحميل الصفحة بعد لحظات أو عد إلى صفحة الاستكشاف.",
    unconfiguredTitle: "خدمة استكشاف الملاعب غير مفعّلة في هذه البيئة",
    unconfiguredBody: "لم يتم ربط خادم الملاعب بعد في هذه النسخة، لذلك لا تُعرض بيانات وهمية.",
    browseAll: "تصفّح كل الملاعب",
    viewPitch: "عرض المواعيد والتفاصيل",
    startingFrom: "يبدأ من",
    dayRate: "نهاري",
    nightRate: "ليلي",
    prevPage: "السابق",
    nextPage: "التالي",
    pageIndicator: "صفحة {current} من {last}",
    freeLabel: "مجاني (0)",
    unavailableLabel: "غير متاح",
    breadcrumbHome: "الرئيسية",
    breadcrumbExplore: "استكشف",
  };
}
