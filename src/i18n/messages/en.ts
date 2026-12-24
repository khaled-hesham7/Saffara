import type { Dictionary } from "../dictionaries";

export const enDictionary: Dictionary = {
  meta: {
    title: "Suffara · Document and locale foundations (M01 review)",
    description:
      "Internal review surface verifying Arabic RTL / English LTR routing, Floodlights tokens, typography, and formatting utilities.",
  },
  common: {
    brandName: "Suffara",
    skipToContent: "Skip to main content",
    unavailable: "Unavailable",
    switchLanguageLabel: "Switch language",
    currentLocaleLabel: "Current locale",
    directionLabel: "Direction",
    notFoundTitle: "Page not found",
    notFoundBody:
      "Check the link address or return to the foundation review surface.",
    backHome: "Back to home",
  },
  foundationReview: {
    badge: "Internal review · M01 · noindex",
    heading: "Document, locale, and design foundations",
    lead: "Minimal verification surface for Arabic (RTL) and English (LTR) routing, Floodlights tokens, and Alexandria / Barlow Condensed typography before building production screens.",
    scopeNotice:
      "Technical verification only — not the production homepage (S01), no live data, and no API calls.",
    campaignSectionTitle: "Dark campaign band (A · Floodlights)",
    campaignEyebrow: "Under the floodlights · identity foundation",
    campaignHeadline: "Ready to play tonight?",
    campaignSubcopy:
      "Sample copy demonstrating approved contrast on Pitch 900 with Lime 300 highlight and equal priority for both primary actions.",
    primaryActionSample: "Find a pitch",
    secondaryActionSample: "List your venue",
    tokensSectionTitle: "Approved semantic colors (Light)",
    tokensSectionLead:
      "Colors are consumed through semantic roles only. Legacy template blues and archived brand palettes are excluded.",
    roleLabels: {
      canvas: "Page canvas",
      surface: "Main surface",
      surfaceSelected: "Selected surface",
      text: "Primary text",
      textSecondary: "Secondary text",
      action: "Primary action",
      call: "Call action",
      accent: "Campaign accent",
      success: "Available / completed",
      warning: "Attention / deposit",
      danger: "Failure / cancelled",
      info: "Info / weekly",
    },
    typeSectionTitle: "Typography and rhythm",
    typeArabicLabel: "Alexandria · Arabic and regular-width Latin UI",
    typeEnglishLabel: "Barlow Condensed · short English campaign lines only",
    typeBodySample:
      "Amounts, times, and identifiers stay crisp and aligned without breaking reading order in either direction.",
    formattingSectionTitle: "Date, time, currency, and bidi isolation",
    formattingSectionLead:
      "Sample values demonstrating device-timezone-independent dates and D29 separation of operating day from actual after-midnight date.",
    dateLabel: "Operating date",
    overnightOperatingLabel: "Operating shift (staff)",
    overnightActualLabel: "Actual calendar date (D29)",
    playerTimeLabel: "Player time (12-hour)",
    staffTimeLabel: "Staff time (24-hour)",
    currencyPriceLabel: "Sample price",
    currencyZeroLabel: "Actual zero value",
    currencyMissingLabel: "Missing value",
    phoneLabel: "Phone (leading zero preserved)",
    emailLabel: "Email address",
    normalizedDigitsLabel: "Normalized digits (١٢٣٠)",
    routingSectionTitle: "Locale routing and style isolation",
    routingSectionLead:
      "Default Arabic paths use an internal rewrite with clean URLs, English lives under /en, and preserved TailAdmin pages stay isolated.",
    legacyTemplateLink: "Open preserved TailAdmin dashboard",
  },
};
