import type { Locale } from "@/i18n/config";
import { buildExploreHref, localizePath } from "@/features/discovery/utils";
import { buildAuthHref } from "@/features/identity/routing";

export type PublicRouteKey =
  | "home"
  | "explore"
  | "pitch"
  | "bookings"
  | "for-venues"
  | "about"
  | "contact"
  | "login"
  | "register";

export type NavIconKey =
  | "football"
  | "padel"
  | "pin"
  | "info"
  | "workflow"
  | "help"
  | "mail"
  | "venue"
  | "bookings";

export interface NavItemConfig {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly href: string;
  readonly icon?: NavIconKey;
  readonly activeMatch?: PublicRouteKey;
}

export interface FooterGroupConfig {
  readonly id: "discover" | "about" | "players" | "owners";
  readonly heading: string;
  readonly items: readonly NavItemConfig[];
}

export interface PublicNavigationConfig {
  readonly locale: Locale;
  readonly isArabic: boolean;
  readonly brandNamePrimary: string;
  readonly brandNameSecondary: string;
  readonly brandHref: string;
  readonly brandFooterDescription: string;
  readonly mainNavAria: string;
  readonly footerNavAria: string;
  readonly moreLabel: string;
  readonly sportsLabel: string;
  readonly citiesLabel: string;
  readonly aboutLabel: string;
  readonly contactLabel: string;
  readonly homeItem: NavItemConfig;
  readonly exploreItem: NavItemConfig;
  readonly contactItem: NavItemConfig;
  readonly sportsItems: readonly NavItemConfig[];
  readonly citiesItems: readonly NavItemConfig[];
  readonly aboutItems: readonly NavItemConfig[];
  readonly browseAllPitchesItem: NavItemConfig;
  readonly venueEntryItem: NavItemConfig;
  readonly signInItem: NavItemConfig;
  readonly registerItem: NavItemConfig;
  readonly accountItem: NavItemConfig;
  readonly myBookingsItem?: NavItemConfig;
  readonly signOutLabel: string;
  readonly signingOutLabel: string;
  readonly footerGroups: readonly FooterGroupConfig[];
  readonly footerCopyright: (year: number) => string;
  readonly footerMotifNote: string;
}

/**
 * Single centralized, locale-aware navigation configuration shared across
 * PublicNavbar, MobileNavigation, and PublicFooter.
 *
 * STRICT RULE:
 * - Every href points to an actual verified existing route.
 * - Unimplemented routes (My bookings, legal pages) and dead href="#" links are excluded.
 */
export function buildPublicNavigation(
  locale: Locale,
  isAuthenticated: boolean,
  authReturnTo?: string | null,
  showMyBookings: boolean = false
): PublicNavigationConfig {
  const isArabic = locale === "ar";
  const homeHref = localizePath(locale, "/");
  const exploreHref = localizePath(locale, "/explore");
  const footballHref = buildExploreHref(locale, { sportType: "football" });
  const padelHref = buildExploreHref(locale, { sportType: "padel" });
  const cairoHref = buildExploreHref(locale, { city: "Cairo" });
  const gizaHref = buildExploreHref(locale, { city: "Giza" });
  const alexHref = buildExploreHref(locale, { city: "Alexandria" });
  const aboutHref = localizePath(locale, "/about");
  const howHref = `${homeHref}#how-it-works`;
  const faqHref = `${homeHref}#faq`;
  const contactHref = localizePath(locale, "/contact");
  const venuesHref = localizePath(locale, "/for-venues");
  const applyHref = localizePath(locale, "/for-venues/apply");
  const loginHref = localizePath(locale, "/login");

  const homeItem: NavItemConfig = {
    id: "home",
    label: isArabic ? "الرئيسية" : "Home",
    href: homeHref,
    activeMatch: "home",
  };

  const exploreItem: NavItemConfig = {
    id: "explore",
    label: isArabic ? "الملاعب" : "Pitches",
    href: exploreHref,
    activeMatch: "explore",
  };

  const contactItem: NavItemConfig = {
    id: "contact",
    label: isArabic ? "تواصل معنا" : "Contact",
    href: contactHref,
    icon: "mail",
    activeMatch: "contact",
  };

  const sportsItems: readonly NavItemConfig[] = [
    {
      id: "sport-football",
      label: isArabic ? "كرة القدم" : "Football",
      description: isArabic ? "ملاعب خماسي وسباعي" : "5-a-side & 7-a-side pitches",
      href: footballHref,
      icon: "football",
    },
    {
      id: "sport-padel",
      label: isArabic ? "البادل" : "Padel",
      description: isArabic ? "ملاعب زجاجية داخلية وخارجية" : "Indoor & outdoor courts",
      href: padelHref,
      icon: "padel",
    },
  ];

  const citiesItems: readonly NavItemConfig[] = [
    {
      id: "city-cairo",
      label: isArabic ? "القاهرة" : "Cairo",
      href: cairoHref,
      icon: "pin",
    },
    {
      id: "city-giza",
      label: isArabic ? "الجيزة" : "Giza",
      href: gizaHref,
      icon: "pin",
    },
    {
      id: "city-alexandria",
      label: isArabic ? "الإسكندرية" : "Alexandria",
      href: alexHref,
      icon: "pin",
    },
  ];

  const aboutItems: readonly NavItemConfig[] = [
    {
      id: "about",
      label: isArabic ? "من نحن" : "About us",
      description: isArabic ? "فكرة صفّارة وكيف تخدمك" : "Who Suffara serves",
      href: aboutHref,
      icon: "info",
      activeMatch: "about",
    },
    {
      id: "how-it-works",
      label: isArabic ? "إزاي صفّارة بتشتغل؟" : "How it works",
      description: isArabic ? "ثلاث خطوات واضحة للعب" : "Three simple steps to play",
      href: howHref,
      icon: "workflow",
    },
    {
      id: "faq",
      label: isArabic ? "الأسئلة الشائعة" : "Player FAQ",
      description: isArabic ? "إجابات سريعة للاعبين" : "Quick answers for players",
      href: faqHref,
      icon: "help",
    },
  ];

  const browseAllPitchesItem: NavItemConfig = {
    id: "browse-all",
    label: isArabic ? "تصفّح كل الملاعب" : "Browse all pitches",
    href: exploreHref,
  };

  const venueEntryItem: NavItemConfig = {
    id: "for-venues",
    label: isArabic ? "سجّل ملعبك" : "List venue",
    href: venuesHref,
    icon: "venue",
    activeMatch: "for-venues",
  };

  const signInItem: NavItemConfig = {
    id: "login",
    label: isArabic ? "تسجيل الدخول" : "Sign in",
    href: buildAuthHref(locale, "login", authReturnTo),
    activeMatch: "login",
  };

  const registerItem: NavItemConfig = {
    id: "register",
    label: isArabic ? "إنشاء حساب" : "Create account",
    href: buildAuthHref(locale, "register", authReturnTo),
    activeMatch: "register",
  };

  const accountItem: NavItemConfig = {
    id: "account",
    label: isArabic ? "حسابي" : "My account",
    href: loginHref,
  };

  const myBookingsItem: NavItemConfig | undefined = showMyBookings
    ? {
        id: "my-bookings",
        label: isArabic ? "حجوزاتي" : "My bookings",
        href: localizePath(locale, "/bookings"),
        icon: "bookings",
        activeMatch: "bookings",
      }
    : undefined;

  const playerFooterItems: readonly NavItemConfig[] = isAuthenticated
    ? myBookingsItem
      ? [myBookingsItem, accountItem]
      : [accountItem]
    : [registerItem, signInItem];

  const footerGroups: readonly FooterGroupConfig[] = [
    {
      id: "discover",
      heading: isArabic ? "اكتشف" : "Discover",
      items: [
        homeItem,
        {
          id: "footer-all-pitches",
          label: isArabic ? "كل الملاعب" : "All pitches",
          href: exploreHref,
        },
        {
          id: "footer-football",
          label: isArabic ? "ملاعب كرة القدم" : "Football pitches",
          href: footballHref,
        },
        {
          id: "footer-padel",
          label: isArabic ? "ملاعب البادل" : "Padel courts",
          href: padelHref,
        },
        {
          id: "footer-cairo",
          label: isArabic ? "ملاعب القاهرة" : "Cairo pitches",
          href: cairoHref,
        },
        {
          id: "footer-giza",
          label: isArabic ? "ملاعب الجيزة" : "Giza pitches",
          href: gizaHref,
        },
        {
          id: "footer-alex",
          label: isArabic ? "ملاعب الإسكندرية" : "Alexandria pitches",
          href: alexHref,
        },
      ],
    },
    {
      id: "about",
      heading: isArabic ? "عن صفّارة" : "About Suffara",
      items: [...aboutItems, contactItem],
    },
    {
      id: "players",
      heading: isArabic ? "للاعبين" : "For players",
      items: playerFooterItems,
    },
    {
      id: "owners",
      heading: isArabic ? "لأصحاب الملاعب" : "For venues",
      items: [
        venueEntryItem,
        {
          id: "apply-venue",
          label: isArabic ? "تقديم طلب تسجيل ملعب" : "Apply to list a venue",
          href: applyHref,
        },
        {
          id: "owner-login",
          label: isArabic ? "دخول إدارة الملعب" : "Venue desk sign in",
          href: loginHref,
        },
      ],
    },
  ];

  return {
    locale,
    isArabic,
    brandNamePrimary: isArabic ? "صفّارة" : "Suffara",
    brandNameSecondary: isArabic ? "Suffara" : "صفّارة",
    brandHref: homeHref,
    brandFooterDescription: isArabic
      ? "صفّارة بتسهّل عليك تلاقي ملعبك، تختار الميعاد المناسب، وتجمع أصحابك على اللعبة اللي بتحبها."
      : "Suffara makes it effortless to find your pitch, pick the right time, and get the team together for the game you love.",
    mainNavAria: isArabic ? "التنقل الرئيسي" : "Main navigation",
    footerNavAria: isArabic ? "روابط تذييل الصفحة" : "Footer navigation",
    moreLabel: isArabic ? "المزيد" : "More",
    sportsLabel: isArabic ? "الرياضات" : "Sports",
    citiesLabel: isArabic ? "المدن" : "Cities",
    aboutLabel: isArabic ? "عن صفّارة" : "About",
    contactLabel: isArabic ? "تواصل معنا" : "Contact",
    homeItem,
    exploreItem,
    contactItem,
    sportsItems,
    citiesItems,
    aboutItems,
    browseAllPitchesItem,
    venueEntryItem,
    signInItem,
    registerItem,
    accountItem,
    myBookingsItem,
    signOutLabel: isArabic ? "تسجيل الخروج" : "Sign out",
    signingOutLabel: isArabic ? "جاري الخروج..." : "Signing out...",
    footerGroups,
    footerCopyright: (year) =>
      isArabic
        ? `© ${year} صفّارة — جميع الحقوق محفوظة لصفّارة.`
        : `© ${year} Suffara — All rights reserved.`,
    footerMotifNote: isArabic
      ? "كرة قدم · بادل · مصر"
      : "Football · Padel · Egypt",
  };
}
