export interface Dictionary {
  readonly meta: {
    readonly title: string;
    readonly description: string;
  };
  readonly common: {
    readonly brandName: string;
    readonly skipToContent: string;
    readonly unavailable: string;
    readonly switchLanguageLabel: string;
    readonly currentLocaleLabel: string;
    readonly directionLabel: string;
    readonly notFoundTitle: string;
    readonly notFoundBody: string;
    readonly backHome: string;
  };
  readonly foundationReview: {
    readonly badge: string;
    readonly heading: string;
    readonly lead: string;
    readonly scopeNotice: string;
    readonly campaignSectionTitle: string;
    readonly campaignEyebrow: string;
    readonly campaignHeadline: string;
    readonly campaignSubcopy: string;
    readonly primaryActionSample: string;
    readonly secondaryActionSample: string;
    readonly tokensSectionTitle: string;
    readonly tokensSectionLead: string;
    readonly roleLabels: {
      readonly canvas: string;
      readonly surface: string;
      readonly surfaceSelected: string;
      readonly text: string;
      readonly textSecondary: string;
      readonly action: string;
      readonly call: string;
      readonly accent: string;
      readonly success: string;
      readonly warning: string;
      readonly danger: string;
      readonly info: string;
    };
    readonly typeSectionTitle: string;
    readonly typeArabicLabel: string;
    readonly typeEnglishLabel: string;
    readonly typeBodySample: string;
    readonly formattingSectionTitle: string;
    readonly formattingSectionLead: string;
    readonly dateLabel: string;
    readonly overnightOperatingLabel: string;
    readonly overnightActualLabel: string;
    readonly playerTimeLabel: string;
    readonly staffTimeLabel: string;
    readonly currencyPriceLabel: string;
    readonly currencyZeroLabel: string;
    readonly currencyMissingLabel: string;
    readonly phoneLabel: string;
    readonly emailLabel: string;
    readonly normalizedDigitsLabel: string;
    readonly routingSectionTitle: string;
    readonly routingSectionLead: string;
    readonly legacyTemplateLink: string;
  };
  readonly publicHelp: {
    readonly footerAboutHeading: string;
    readonly navAbout: string;
    readonly navFaq: string;
    readonly introHeading: string;
    readonly introBody: string;
    readonly introAboutLink: string;
    readonly faqHeading: string;
    readonly faqSubtitle: string;
    readonly faq1Q: string;
    readonly faq1A: string;
    readonly faq2Q: string;
    readonly faq2A: string;
    readonly faq3Q: string;
    readonly faq3A: string;
    readonly faq4Q: string;
    readonly faq4A: string;
    readonly aboutMetaTitle: string;
    readonly aboutMetaDesc: string;
    readonly aboutEyebrow: string;
    readonly aboutTitle: string;
    readonly aboutLead: string;
    readonly aboutWhoHeading: string;
    readonly aboutWhoBody: string;
    readonly aboutCompareHeading: string;
    readonly aboutCompareBody: string;
    readonly aboutConfirmHeading: string;
    readonly aboutConfirmBody: string;
    readonly aboutExploreCta: string;
    readonly aboutOwnersNote: string;
    readonly aboutOwnersLink: string;
    readonly aboutFaqLink: string;
    readonly navContact: string;
    readonly faqContactLink: string;
    readonly contactMetaTitle: string;
    readonly contactMetaDesc: string;
    readonly contactEyebrow: string;
    readonly contactTitle: string;
    readonly contactLead: string;
    readonly contactTimesHeading: string;
    readonly contactTimesBody: string;
    readonly contactTimesCta: string;
    readonly contactSupportHeading: string;
    readonly contactSupportBody: string;
    readonly contactSupportPendingNote: string;
    readonly contactSupportEmailLabel: string;
    readonly contactSupportWhatsAppLabel: string;
    readonly contactVenueHeading: string;
    readonly contactVenueBody: string;
    readonly contactVenueCta: string;
    readonly contactVenueLearnMore: string;
    readonly contactBackAboutLink: string;
  };
}

export function formatMessage(
  template: string,
  values: Readonly<Record<string, string | number>>
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) => {
    const value = values[key];
    return value === undefined ? match : String(value);
  });
}
