import type { Dictionary } from "../dictionaries";

export const enDictionary: Dictionary = {
  meta: {
    title: "Suffara · S10 Day Schedule Prototype (M04)",
    description:
      "Isolated interactive S10 day schedule prototype with fictional data for visual sign-off before production implementation.",
  },
  common: {
    brandName: "Suffara",
    skipToContent: "Skip to main content",
    unavailable: "Unavailable",
    switchLanguageLabel: "Switch language",
    currentLocaleLabel: "Current locale",
    directionLabel: "Direction",
    notFoundTitle: "Page not found",
    notFoundBody: "Check the link address or return to the homepage.",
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
  publicHelp: {
    footerAboutHeading: "About Suffara",
    navAbout: "About",
    navFaq: "FAQ",
    introHeading: "About us",
    introBody:
      "Suffara helps you find football and padel courts in Egypt. Choose a city and sport, compare prices and times, then contact the venue from its pitch page.",
    introAboutLink: "Learn more about Suffara",
    faqHeading: "Player FAQ",
    faqSubtitle: "Quick answers on browsing, after-midnight times, and confirming by phone.",
    faq1Q: "Do I need an account to see available times?",
    faq1A: "You can search and see available times as a guest.",
    faq2Q: "Does selecting a time reserve it?",
    faq2A: "Selecting a time lets you review the details. Call the venue to confirm the booking and final price.",
    faq3Q: "How do I find a time after midnight?",
    faq3A: "Choose the date you start playing. For 1 am on Friday, select Friday.",
    faq4Q: "How do I change or cancel a phone booking?",
    faq4A: "Contact the venue you booked with to ask about changes, cancellations and the deposit.",
    aboutMetaTitle: "About Suffara | How pitch discovery works",
    aboutMetaDesc:
      "Suffara helps players find football and padel courts in Egypt, compare prices and times, and contact venues directly.",
    aboutEyebrow: "About Suffara",
    aboutTitle: "A clearer way to find your next pitch in Egypt",
    aboutLead:
      "Suffara helps you find football and padel courts in Egypt. Choose a city and sport, compare prices and times, then contact the venue from its pitch page.",
    aboutWhoHeading: "Who Suffara serves",
    aboutWhoBody:
      "Suffara is built for players looking for a football or padel court without endless guesswork, and for venue owners who want a clearer way to present their courts and keep daily schedules organized.",
    aboutCompareHeading: "How players compare pitches",
    aboutCompareBody:
      "On Explore you can filter by city, sport, court size, indoor or outdoor setup, and maximum price, compare indicative day and night rates, and check the actual playing date — including times after midnight.",
    aboutConfirmHeading: "What the venue confirms directly",
    aboutConfirmBody:
      "Right now, selecting a time on Suffara helps you review the details and never creates a reservation automatically. Calling the venue from its pitch page confirms availability, the final price, and any deposit, change, or cancellation terms.",
    aboutExploreCta: "Explore pitches",
    aboutOwnersNote: "Own a sports venue?",
    aboutOwnersLink: "See information for venues",
    aboutFaqLink: "Read the player FAQ",
    navContact: "Contact",
    faqContactLink: "Still have a question? Visit Contact",
    contactMetaTitle: "Contact Suffara | Reach the right place",
    contactMetaDesc:
      "Choose the right destination on Suffara: venue contact details for times and prices, platform support status, or listing your venue.",
    contactEyebrow: "Contact Suffara",
    contactTitle: "Go straight to the right help",
    contactLead:
      "Pick what you need below so your question reaches the right place faster.",
    contactTimesHeading: "Times or prices",
    contactTimesBody:
      "Availability, final prices, deposits, changes, and cancellations are confirmed directly by each venue. Open Explore to find the venue's own phone number on its pitch page.",
    contactTimesCta: "Explore pitches to contact a venue",
    contactSupportHeading: "Site or account help",
    contactSupportBody:
      "This destination is only for technical issues or account questions on Suffara. Please do not call venue phone numbers for platform support.",
    contactSupportPendingNote:
      "Official platform support contact details (email or WhatsApp) are not finalized or published in this local build yet. They will appear here once approved.",
    contactSupportEmailLabel: "Email Suffara support",
    contactSupportWhatsAppLabel: "Message Suffara support on WhatsApp",
    contactVenueHeading: "List a venue",
    contactVenueBody:
      "If you run a football or padel venue, submit your application to join Suffara. Your 30-day free trial starts only after review and activation.",
    contactVenueCta: "Apply to list your venue",
    contactVenueLearnMore: "See details for venue owners",
    contactBackAboutLink: "Learn more about Suffara",
  },
};
