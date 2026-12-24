import "server-only";
import type { Locale } from "./config";
import type { Dictionary } from "./dictionaries";
import { arDictionary } from "./messages/ar";
import { enDictionary } from "./messages/en";

const DICTIONARIES: Record<Locale, Dictionary> = {
  ar: arDictionary,
  en: enDictionary,
};

export function getDictionary(locale: Locale): Dictionary {
  return DICTIONARIES[locale];
}
