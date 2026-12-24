export const LOCALES = ["ar", "en"] as const;

export type Locale = (typeof LOCALES)[number];

export type Direction = "rtl" | "ltr";

export const DEFAULT_LOCALE: Locale = "ar";

export const LOCALE_METADATA: Record<
  Locale,
  {
    readonly code: Locale;
    readonly bcp47: string;
    readonly dir: Direction;
    readonly nativeName: string;
    readonly shortLabel: string;
  }
> = {
  ar: {
    code: "ar",
    bcp47: "ar-EG",
    dir: "rtl",
    nativeName: "العربية",
    shortLabel: "عربي",
  },
  en: {
    code: "en",
    bcp47: "en-EG",
    dir: "ltr",
    nativeName: "English",
    shortLabel: "EN",
  },
};

export function isLocale(value: string | null | undefined): value is Locale {
  return value === "ar" || value === "en";
}

export function normalizeLocale(
  value: string | null | undefined
): Locale | null {
  if (!value) {
    return null;
  }
  const normalized = value.trim().toLowerCase();
  return isLocale(normalized) ? normalized : null;
}

export function getDirection(locale: Locale): Direction {
  return LOCALE_METADATA[locale].dir;
}

export function getBcp47Locale(locale: Locale): string {
  return LOCALE_METADATA[locale].bcp47;
}

export function getAlternateLocale(locale: Locale): Locale {
  return locale === "ar" ? "en" : "ar";
}
