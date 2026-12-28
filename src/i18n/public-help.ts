import type { Locale } from "./config";
import type { Dictionary } from "./dictionaries";
import { arDictionary } from "./messages/ar";
import { enDictionary } from "./messages/en";

/**
 * Client-safe accessor for public shell / footer help labels.
 * Reads directly from the single-source-of-truth AR/EN dictionaries
 * without pulling `get-dictionary.ts` (`server-only`) into client bundles.
 */
export function getPublicHelpCopy(locale: Locale): Dictionary["publicHelp"] {
  return locale === "ar" ? arDictionary.publicHelp : enDictionary.publicHelp;
}
