import type { Locale } from "@/i18n/config";

export interface DiscoveryCopy {
  readonly brandTagline: string;
  readonly navHome: string;
  readonly navExplore: string;
  readonly navForVenues: string;
  readonly navMenuOpen: string;
  readonly navClose: string;
  readonly navMainAria: string;
  readonly skipToContent: string;
  readonly reviewBannerTitle: string;
  readonly reviewBannerBody: string;
  readonly footerDescription: string;
  readonly footerDiscoverHeading: string;
  readonly footerOwnersHeading: string;
  readonly footerCitiesHeading: string;
  readonly footerBottomNote: string;
  // S01 Homepage
  readonly s01MetaTitle: string;
  readonly s01MetaDesc: string;
  readonly s01HeroEyebrow: string;
  readonly s01HeroTitle: string;
  readonly s01HeroSubtitle: string;
  readonly s01CtaFindPitch: string;
  readonly s01CtaListVenue: string;
  readonly s01QuickSearchLabel: string;
  readonly s01QuickCityLabel: string;
  readonly s01QuickSportLabel: string;
  readonly s01QuickAllSports: string;
  readonly s01QuickAllCities: string;
  readonly s01QuickSubmit: string;
  readonly s01SportsHeading: string;
  readonly s01SportsSubheading: string;
  readonly s01FootballTitle: string;
  readonly s01FootballDesc: string;
  readonly s01PadelTitle: string;
  readonly s01PadelDesc: string;
  readonly s01CitiesHeading: string;
  readonly s01CitiesSubheading: string;
  readonly s01HowHeading: string;
  readonly s01HowSubheading: string;
  readonly s01Step1Title: string;
  readonly s01Step1Body: string;
  readonly s01Step2Title: string;
  readonly s01Step2Body: string;
  readonly s01Step3Title: string;
  readonly s01Step3Body: string;
  readonly s01OwnerBandEyebrow: string;
  readonly s01OwnerBandTitle: string;
  readonly s01OwnerBandBody: string;
  readonly s01OwnerBandCta: string;
  // S02 Explore
  readonly s02MetaTitle: string;
  readonly s02MetaDesc: string;
  readonly s02Title: string;
  readonly s02Subtitle: string;
  readonly s02SearchLabel: string;
  readonly s02SearchPlaceholder: string;
  readonly s02CityLabel: string;
  readonly s02SportLabel: string;
  readonly s02SurfaceLabel: string;
  readonly s02SizeLabel: string;
  readonly s02IndoorLabel: string;
  readonly s02IndoorAny: string;
  readonly s02IndoorYes: string;
  readonly s02IndoorNo: string;
  readonly s02MaxPriceLabel: string;
  readonly s02DateLabel: string;
  readonly s02TimeLabel: string;
  readonly s02TimeFromLabel: string;
  readonly s02TimeToLabel: string;
  readonly s02SortLabel: string;
  readonly s02SortNewest: string;
  readonly s02SortName: string;
  readonly s02SortCity: string;
  readonly s02SortDistance: string;
  readonly s02ApplyFilters: string;
  readonly s02ResetFilters: string;
  readonly s02OpenFilters: string;
  readonly s02FiltersHeading: string;
  readonly s02UseLocation: string;
  readonly s02ClearLocation: string;
  readonly s02LocationNote: string;
  readonly s02LocationDenied: string;
  readonly s02LocationUnsupported: string;
  readonly s02LocationActive: string;
  readonly s02OvernightNote: string;
  readonly s02IndicativePriceNote: string;
  readonly s02ResultCountPrefix: string;
  readonly s02ResultCountUnit: string;
  readonly s02UpdatingLabel: string;
  readonly s02StartingFrom: string;
  readonly s02PitchesCountUnit: string;
  readonly s02DistanceKmUnit: string;
  readonly s02DayRate: string;
  readonly s02NightRate: string;
  readonly s02ViewPitchAndTimes: string;
  readonly s02EmptyTitle: string;
  readonly s02EmptyBody: string;
  readonly s02ErrorTitle: string;
  readonly s02ErrorBody: string;
  readonly s02UnconfiguredTitle: string;
  readonly s02UnconfiguredBody: string;
  readonly s02Retry: string;
  readonly s02PrevPage: string;
  readonly s02NextPage: string;
  readonly s02PageIndicator: string;
  readonly s02PartialCoverageNote: string;
  readonly s02RemoveFilterPrefix: string;
  // S04 Pitch detail
  readonly s04MetaSuffix: string;
  readonly s04BackToExplore: string;
  readonly s04GalleryLabel: string;
  readonly s04PrevImage: string;
  readonly s04NextImage: string;
  readonly s04NoMediaLabel: string;
  readonly s04DetailsHeading: string;
  readonly s04AmenitiesHeading: string;
  readonly s04VenueHeading: string;
  readonly s04OperatingHours: string;
  readonly s04SlotDuration: string;
  readonly s04MinutesUnit: string;
  readonly s04DayRateLabel: string;
  readonly s04NightRateLabel: string;
  readonly s04NightStartsAt: string;
  readonly s04IndoorLabel: string;
  readonly s04OutdoorLabel: string;
  readonly s04AvailabilityHeading: string;
  readonly s04DateSelectLabel: string;
  readonly s04PrevDay: string;
  readonly s04NextDay: string;
  readonly s04RefreshTimes: string;
  readonly s04SimulateChangeLabel: string;
  readonly s04SimulateChangeHint: string;
  readonly s04LoadingTimes: string;
  readonly s04TimesErrorTitle: string;
  readonly s04TimesErrorBody: string;
  readonly s04TimesEmptyTitle: string;
  readonly s04TimesEmptyBody: string;
  readonly s04SelectionChangedTitle: string;
  readonly s04SelectionChangedPrice: string;
  readonly s04SelectionChangedGone: string;
  readonly s04SelectionDetailsChanged: string;
  readonly s04SelectSlotPrompt: string;
  readonly s04SelectedBadge: string;
  readonly s04ClearSelection: string;
  readonly s04OnlinePriceLabel: string;
  readonly s04ActualDateLabel: string;
  readonly s04OperatingDateLabel: string;
  readonly s04OvernightBadge: string;
  readonly s04EndsNextDayPrefix: string;
  readonly s04PartialCoverageTitle: string;
  readonly s04PartialPriorOutOfRange: string;
  readonly s04PartialPriorFailed: string;
  readonly s04PartialCurrentFailed: string;
  readonly s04PartialUnresolvedDates: string;
  readonly s04PartialAmbiguousHours: string;
  readonly s04PartialUnverifiedTz: string;
  readonly s04SlotDisabledElapsed: string;
  readonly s04SlotDisabledUnresolved: string;
  readonly s04SlotDisabledUnverifiedTz: string;
  readonly s04SlotDisabledOutOfRange: string;
  readonly s04UnverifiedTitle: string;
  readonly s04UnverifiedPendingBody: string;
  readonly s04UnverifiedFailedBody: string;
  readonly s04UnverifiedSnapshotLabel: string;
  readonly s04InvalidDateTitle: string;
  readonly s04InvalidDateBody: string;
  readonly s04SimulatePriorFailLabel: string;
  readonly s04SimulateCurrentFailLabel: string;
  readonly s04CallCta: string;
  readonly s04CallGeneralCta: string;
  readonly s04CallDisclaimer: string;
  readonly s04CopyPhone: string;
  readonly s04CopiedPhone: string;
  readonly s04CopyFailed: string;
  readonly s04MissingPhoneTitle: string;
  readonly s04MissingPhoneBody: string;
  readonly s04MissingPitchTitle: string;
  readonly s04MissingPitchBody: string;
  readonly s04ReturnHint: string;
  readonly s04JumpToTimes: string;
  readonly s04JumpToContact: string;
  readonly s04DurationLabel: string;
  readonly s04TestDialNotice: string;
  readonly s04RangeCountLabel: string;
  readonly s04RangeEstimatedTotalLabel: string;
  readonly s04RangeTotalUnavailable: string;
  readonly s04RangeTotalMixedCurrency: string;
  readonly s04RangeRejectGap: string;
  readonly s04RangeRejectOverlap: string;
  readonly s04RangeRejectMiddleSplit: string;
  readonly s04RangeRejectUnavailable: string;
  readonly s04RangeHint: string;
  readonly s04SlotStartBadge: string;
  readonly s04SlotEndBadge: string;
  readonly s04SlotIncludedBadge: string;
  readonly s04LoadAfterMidnight: string;
  readonly s04LoadingAfterMidnight: string;
  readonly s04AfterMidnightHeading: string;
  readonly s04AfterMidnightEmpty: string;
  readonly s04AfterMidnightError: string;
  readonly s04ConfirmUpdatedPrice: string;
  readonly s04ReviewRequiredTitle: string;
  readonly s04SlotPriceChangedItem: string;
  readonly s04SlotGoneItem: string;
  readonly s04SlotDetailsChangedItem: string;
  readonly s04SlotUnverifiedItem: string;
  readonly s04LiveRangeSelected: string;
  readonly s04LiveRangeCleared: string;
  readonly s04LiveRangeTrimmed: string;
  readonly s04SignInToKeepSelection: string;
  readonly s04SelectionRestoredTitle: string;
  readonly s04SelectionRecoveryFailed: string;
  readonly s04SelectionRecoveryChanged: string;
  // S05 For venues
  readonly s05MetaTitle: string;
  readonly s05MetaDesc: string;
  readonly s05HeroEyebrow: string;
  readonly s05HeroTitle: string;
  readonly s05HeroSubtitle: string;
  readonly s05HeroPrimaryNote: string;
  readonly s05HeroSecondaryCta: string;
  readonly s05TrialBadge: string;
  readonly s05TrialTitle: string;
  readonly s05TrialBody: string;
  readonly s05TermsTitle: string;
  readonly s05TermsBody: string;
  readonly s05BenefitsHeading: string;
  readonly s05Benefit1Title: string;
  readonly s05Benefit1Body: string;
  readonly s05Benefit2Title: string;
  readonly s05Benefit2Body: string;
  readonly s05Benefit3Title: string;
  readonly s05Benefit3Body: string;
  readonly s05Benefit4Title: string;
  readonly s05Benefit4Body: string;
  readonly s05StepsHeading: string;
  readonly s05Step1Title: string;
  readonly s05Step1Body: string;
  readonly s05Step2Title: string;
  readonly s05Step2Body: string;
  readonly s05Step3Title: string;
  readonly s05Step3Body: string;
  readonly s05FaqHeading: string;
  readonly s05Faq1Q: string;
  readonly s05Faq1A: string;
  readonly s05Faq2Q: string;
  readonly s05Faq2A: string;
  readonly s05Faq3Q: string;
  readonly s05Faq3A: string;
  readonly s05AvailabilityNoticeTitle: string;
  readonly s05AvailabilityNoticeBody: string;
  // Shared
  readonly unavailableValue: string;
  readonly freePriceLabel: string;
  readonly currencyUnit: string;
}

const AR: DiscoveryCopy = {
  brandTagline: "ملاعبك ومواعيدك تحت الكشّافات",
  navHome: "الرئيسية",
  navExplore: "الملاعب",
  navForVenues: "سجّل ملعبك",
  navMenuOpen: "فتح القائمة",
  navClose: "إغلاق",
  navMainAria: "التنقل الرئيسي",
  skipToContent: "انتقل إلى المحتوى الرئيسي",
  reviewBannerTitle: "وضع المعاينة",
  reviewBannerBody:
    "بيانات وأسعار وهواتف تجريبية معزولة — غير متصلة بخادم فعلي.",
  footerDescription:
    "اكتشف ملاعب الكرة والبادل في مصر واتصل بالملعب مباشرة لتأكيد الميعاد والسعر.",
  footerDiscoverHeading: "للاعبين",
  footerOwnersHeading: "لأصحاب الملاعب",
  footerCitiesHeading: "المدن",
  footerBottomNote: "صفّارة · تأكيد الميعاد والسعر النهائي يتم مباشرة بالاتصال بالملعب.",
  // S01
  s01MetaTitle: "صفّارة | لمّ الشلة واختار ملعبك",
  s01MetaDesc:
    "دوّر على ملعب كرة قدم أو بادل قريب منك، شوف المواعيد المتاحة والأسعار، واتصل بالملعب مباشرة.",
  s01HeroEyebrow: "كرة قدم · بادل · مصر",
  s01HeroTitle: "لمّ الشلة\nواختار ملعبك",
  s01HeroSubtitle: "شوف المواعيد واتصل بالملعب مباشرة.",
  s01CtaFindPitch: "دوّر على ملعب",
  s01CtaListVenue: "سجّل ملعبك",
  s01QuickSearchLabel: "ابحث عن ملعب",
  s01QuickCityLabel: "المدينة",
  s01QuickSportLabel: "الرياضة",
  s01QuickAllSports: "كل الرياضات",
  s01QuickAllCities: "كل المدن",
  s01QuickSubmit: "دوّر على ملعب",
  s01SportsHeading: "اختار رياضتك",
  s01SportsSubheading: "ملاعب كرة قدم وبادل بمواعيد مسائية واضحة.",
  s01FootballTitle: "كرة القدم (خماسي وسباعي)",
  s01FootballDesc: "ملاعب نجيل صناعي وهجين بمواعيد مسائية وبعد منتصف الليل.",
  s01PadelTitle: "البادل",
  s01PadelDesc: "ملاعب زجاجية خارجية وداخلية مع تفاصيل الإضاءة والأرضية.",
  s01CitiesHeading: "تصفّح حسب المدينة",
  s01CitiesSubheading: "روابط سريعة لفتح صفحة الاستكشاف مفلترة بالمدينة.",
  s01HowHeading: "إزاي صفّارة بتشتغل للاعب؟",
  s01HowSubheading: "ثلاث خطوات سريعة وواضحة بدون تسجيل حساب أو دفع إلكتروني.",
  s01Step1Title: "اختار المدينة والرياضة",
  s01Step1Body: "صفّي النتائج حسب المنطقة والملعب والوقت اللي يناسب مجموعتك.",
  s01Step2Title: "راجع الموعد الفعلي والسعر",
  s01Step2Body: "المواعيد بعد منتصف الليل تظهر بتاريخها الفعلي الواضح لتجنّب أي التباس.",
  s01Step3Title: "اتصل وأكّد مع الملعب",
  s01Step3Body: "الاختيار هنا لا ينشئ حجزاً — اتصل بالرقم الظاهر لتأكيد الميعاد والسعر النهائي.",
  s01OwnerBandEyebrow: "لأصحاب الملاعب والإدارات",
  s01OwnerBandTitle: "عندك ملعب أو مجمع رياضي؟ نظّم جدولك بسهولة.",
  s01OwnerBandBody:
    "جرّب صفّارة مجاناً لمدة 30 يوماً تبدأ من تفعيل ملعبك، وبعدها باشتراك شهري أو سنوي متفق عليه حسب احتياجك.",
  s01OwnerBandCta: "اكتشف مزايا الملاعب",
  // S02
  s02MetaTitle: "استكشاف الملاعب | صفّارة",
  s02MetaDesc: "ابحث وصفّي ملاعب كرة القدم والبادل حسب المدينة والرياضة والموعد.",
  s02Title: "دوّر على ملعب",
  s02Subtitle: "قارن بين المجمّعات والملاعب الفردية، ثم افتح صفحة الملعب لمراجعة المواعيد ورقم التواصل.",
  s02SearchLabel: "بحث بالاسم أو المنطقة",
  s02SearchPlaceholder: "مثال: خماسي أو مدينة نصر...",
  s02CityLabel: "المدينة",
  s02SportLabel: "الرياضة",
  s02SurfaceLabel: "نوع الأرضية",
  s02SizeLabel: "المقاس",
  s02IndoorLabel: "مغطى / مفتوح",
  s02IndoorAny: "الكل",
  s02IndoorYes: "مغطى",
  s02IndoorNo: "مفتوح",
  s02MaxPriceLabel: "أقصى سعر (ج.م)",
  s02DateLabel: "تاريخ اليوم",
  s02TimeLabel: "وقت محدد",
  s02TimeFromLabel: "من الساعة",
  s02TimeToLabel: "إلى الساعة",
  s02SortLabel: "الترتيب",
  s02SortNewest: "الأحدث",
  s02SortName: "الاسم (أ–ي)",
  s02SortCity: "المدينة",
  s02SortDistance: "الأقرب لموقعك",
  s02ApplyFilters: "تطبيق الفلاتر",
  s02ResetFilters: "مسح الفلاتر",
  s02OpenFilters: "تصفية النتائج",
  s02FiltersHeading: "معايير البحث",
  s02UseLocation: "استخدم موقعي الحالي",
  s02ClearLocation: "إلغاء الموقع",
  s02LocationNote: "اختياري تماماً — لا يُحفظ موقعك في رابط المشاركة أو المتصفح.",
  s02LocationDenied: "تم رفض إذن الموقع. يمكنك متابعة البحث بالمدينة والاسم بشكل طبيعي.",
  s02LocationUnsupported: "المتصفح لا يدعم تحديد الموقع. استخدم حقل المدينة للبحث.",
  s02LocationActive: "يتم الترتيب وحساب المسافة حسب موقعك الحالي فقط.",
  s02OvernightNote:
    "المواعيد بعد منتصف الليل قد تتبع وردية اليوم السابق في نظام الملعب — تحقّق من التاريخين عند البحث الليلي.",
  s02IndicativePriceNote:
    "الأسعار المعروضة هي أسعار أونلاين استرشادية تبدأ من أقل فئة، وقد يختلف سعر الحجز بالهاتف.",
  s02ResultCountPrefix: "تم العثور على",
  s02ResultCountUnit: "مجمّع رياضي",
  s02UpdatingLabel: "جاري تحديث النتائج...",
  s02StartingFrom: "يبدأ من",
  s02PitchesCountUnit: "ملاعب",
  s02DistanceKmUnit: "كم",
  s02DayRate: "نهاري",
  s02NightRate: "ليلي",
  s02ViewPitchAndTimes: "عرض المواعيد والتفاصيل",
  s02EmptyTitle: "لا توجد ملاعب مطابقة لبحثك",
  s02EmptyBody: "جرّب تقليل الفلاتر أو اختيار مدينة أخرى أو مسح البحث لعرض جميع الملاعب المتاحة.",
  s02ErrorTitle: "تعذّر تحميل الملاعب حالياً",
  s02ErrorBody: "حدث خطأ أثناء جلب النتائج. احتفظنا بمعايير بحثك لتتمكن من المحاولة مجدداً.",
  s02UnconfiguredTitle: "خدمة استكشاف الملاعب غير مفعّلة في هذه البيئة",
  s02UnconfiguredBody:
    "لم يتم ربط خادم الملاعب بعد في نسخة الإنتاج هذه. لا نعرض أي ملاعب أو أسعار وهمية.",
  s02Retry: "إعادة المحاولة",
  s02PrevPage: "السابق",
  s02NextPage: "التالي",
  s02PageIndicator: "صفحة {current} من {last}",
  s02PartialCoverageNote:
    "ملاحظة: عند اختيار أكثر من فلتر داخل نفس المجمّع، قد تستوفي ملاعب مختلفة داخل المجمّع المعايير معاً.",
  s02RemoveFilterPrefix: "إزالة فلتر",
  // S04
  s04MetaSuffix: "تفاصيل الملعب والمواعيد | صفّارة",
  s04BackToExplore: "العودة لنتائج البحث",
  s04GalleryLabel: "صور الملعب",
  s04PrevImage: "الصورة السابقة",
  s04NextImage: "الصورة التالية",
  s04NoMediaLabel: "لم يرفع الملعب صوراً بعد",
  s04DetailsHeading: "مواصفات الملعب",
  s04AmenitiesHeading: "المرافق والخدمات",
  s04VenueHeading: "المجمّع الرياضي والعنوان",
  s04OperatingHours: "ساعات العمل",
  s04SlotDuration: "مدة الفترة",
  s04MinutesUnit: "دقيقة",
  s04DayRateLabel: "السعر النهاري (أونلاين)",
  s04NightRateLabel: "السعر الليلي (أونلاين)",
  s04NightStartsAt: "يبدأ الليلي",
  s04IndoorLabel: "مغطى",
  s04OutdoorLabel: "خارجي",
  s04AvailabilityHeading: "اختيار الميعاد والاتصال بالملعب",
  s04DateSelectLabel: "تاريخ اللعب الفعلي",
  s04PrevDay: "اليوم السابق",
  s04NextDay: "اليوم التالي",
  s04RefreshTimes: "تحديث المواعيد",
  s04SimulateChangeLabel: "محاكاة تغيّر عند العودة من المكالمة",
  s04SimulateChangeHint: "أداة معاينة فقط: تعيد تحميل المواعيد مع تعديل أحد المواعيد وسعره.",
  s04LoadingTimes: "جاري جلب المواعيد المتاحة...",
  s04TimesErrorTitle: "تعذّر تحديث المواعيد لهذا اليوم",
  s04TimesErrorBody:
    "يمكنك إعادة المحاولة أو الاتصال مباشرة برقم الملعب الظاهر أدناه للاستفسار عن التوفر.",
  s04TimesEmptyTitle: "لا توجد مواعيد منشورة أونلاين لهذا اليوم",
  s04TimesEmptyBody:
    "قد تكون هناك مواعيد متاحة بالهاتف رغم فراغ القائمة الأونلاين — جرّب يوماً آخر أو اتصل بالملعب مباشرة.",
  s04SelectionChangedTitle: "تم تحديث المواعيد منذ آخر اختيار",
  s04SelectionChangedPrice:
    "تغيّر السعر الأونلاين للميعاد المختار من {oldPrice} إلى {newPrice}. يُرجى مراجعة السعر قبل الاتصال.",
  s04SelectionChangedGone:
    "الميعاد الذي اخترته لم يعد ظاهراً في قائمة الأونلاين. اختر ميعاداً آخر أو اتصل للاستفسار عن البدائل.",
  s04SelectionDetailsChanged:
    "تغيّر توقيت أو تاريخ الميعاد المختار منذ آخر تحديث. يُرجى اختيار الميعاد من جديد قبل الاتصال.",
  s04SelectSlotPrompt: "اختار ميعاداً من القائمة لتظهر تفاصيله، أو اتصل بالملعب مباشرة.",
  s04SelectedBadge: "مختار",
  s04ClearSelection: "إلغاء الاختيار",
  s04OnlinePriceLabel: "السعر الأونلاين",
  s04ActualDateLabel: "التاريخ الفعلي للعب",
  s04OperatingDateLabel: "تاريخ وردية الملعب",
  s04OvernightBadge: "بعد منتصف الليل",
  s04EndsNextDayPrefix: "ينتهي",
  s04PartialCoverageTitle: "تغطية جزئية للمواعيد المعروضة",
  s04PartialPriorOutOfRange:
    "قد توجد مواعيد فجر اليوم ضمن وردية الأمس غير المتاحة عبر البحث العام حالياً — تواصل مع الملعب للاستفسار عنها.",
  s04PartialPriorFailed:
    "تعذّر قراءة مواعيد ما بعد منتصف الليل من وردية اليوم السابق. المواعيد الظاهرة مؤكدة، ويمكنك إعادة المحاولة أو الاتصال مباشرة.",
  s04PartialCurrentFailed:
    "تعذّر قراءة مواعيد وردية اليوم المختار. المواعيد المؤكدة من الوردية السابقة ما زالت معروضة؛ يمكنك إعادة المحاولة أو الاتصال مباشرة.",
  s04PartialUnresolvedDates:
    "تم استبعاد مواعيد غير محسومة التاريخ لتجنب عرض تاريخ غير دقيق — تواصل مع الملعب للتأكد.",
  s04PartialAmbiguousHours:
    "ساعات العمل غير كافية لتأكيد مواعيد ما بعد منتصف الليل بدقة — تواصل مع الملعب للتأكد.",
  s04PartialUnverifiedTz:
    "المنطقة الزمنية للملعب غير موثّقة بعد — تأكّد من الميعاد هاتفياً قبل التوجّه للملعب.",
  s04SlotDisabledElapsed: "انتهى وقت البدء",
  s04SlotDisabledUnresolved: "تاريخ غير محسوم",
  s04SlotDisabledUnverifiedTz: "وقت غير موثّق",
  s04SlotDisabledOutOfRange: "خارج النطاق المتاح",
  s04UnverifiedTitle: "تعذّر تأكيد الميعاد المختار حالياً",
  s04UnverifiedPendingBody:
    "جاري إعادة التحقق من الميعاد والسعر. يمكنك الاتصال بالملعب للاستفسار العام حتى يكتمل التحديث.",
  s04UnverifiedFailedBody:
    "فشل تحديث الوردية المصدر لهذا الميعاد، لذلك لا يمكن تأكيده حالياً. أعد المحاولة أو استخدم الاتصال العام بالملعب.",
  s04UnverifiedSnapshotLabel: "آخر ميعاد مختار (غير مؤكد حالياً)",
  s04InvalidDateTitle: "التاريخ المطلوب غير صالح أو خارج النطاق المتاح",
  s04InvalidDateBody:
    "اختر تاريخاً صالحاً خلال 60 يوماً شاملة اليوم (حتى 59 يوماً قادماً)، أو اتصل بالملعب مباشرة للاستفسار.",
  s04SimulatePriorFailLabel: "محاكاة فشل وردية اليوم السابق",
  s04SimulateCurrentFailLabel: "محاكاة فشل وردية اليوم المختار",
  s04CallCta: "اتصل لتأكيد الميعاد والسعر",
  s04CallGeneralCta: "اتصل للاستفسار العام عن التوفر",
  s04CallDisclaimer:
    "اختيار الميعاد أو الضغط على اتصال لا ينشئ حجزاً داخل صفّارة — يتم التأكيد والسعر النهائي مباشرة مع الملعب.",
  s04CopyPhone: "نسخ الرقم",
  s04CopiedPhone: "تم النسخ",
  s04CopyFailed: "لم يتم النسخ تلقائياً — يمكنك تحديد الرقم يدوياً.",
  s04MissingPhoneTitle: "رقم التواصل غير متاح حالياً",
  s04MissingPhoneBody: "لم يسجّل هذا الملعب رقماً صالحاً للاتصال بعد. يمكنك استكشاف ملاعب أخرى قريبة.",
  s04MissingPitchTitle: "هذا الملعب غير متاح حالياً",
  s04MissingPitchBody: "ربما تم إيقافه أو أن الرابط غير صحيح. عد لنتائج البحث لاستعراض الملاعب المتاحة.",
  s04ReturnHint: "عند عودتك من المكالمة يُحدّث جدول المواعيد تلقائياً للتأكد من أي تغيّر.",
  s04JumpToTimes: "المواعيد",
  s04JumpToContact: "الاتصال",
  s04DurationLabel: "المدة",
  s04TestDialNotice: "معاينة آمنة: تم اعتراض رابط الاتصال {tel} بدون إجراء مكالمة فعلية.",
  s04RangeCountLabel: "{count} فترات متتالية",
  s04RangeEstimatedTotalLabel: "الإجمالي التقديري (أونلاين)",
  s04RangeTotalUnavailable: "الإجمالي غير متاح — أكّد السعر مع الملعب",
  s04RangeTotalMixedCurrency: "تتضمن عملات مختلفة — أكّد الإجمالي مع الملعب",
  s04RangeRejectGap:
    "يمكن جمع الفترات المتتالية فقط بدون فاصل زمني. احتفظنا باختيارك الحالي — امسح الاختيار لبدء فترة جديدة.",
  s04RangeRejectOverlap:
    "هذه الفترة تتداخل مع اختيارك الحالي. احتفظنا باختيارك — امسح الاختيار لبدء فترة جديدة.",
  s04RangeRejectMiddleSplit:
    "لا يمكن إزالة فترة من المنتصف حتى لا ينقسم الوقت. اضغط على البداية أو النهاية للتقصير، أو امسح الاختيار.",
  s04RangeRejectUnavailable:
    "هذه الفترة غير متاحة للجمع حالياً. احتفظنا باختيارك الحالي.",
  s04RangeHint: "يمكنك اختيار أكثر من فترة متتالية بالضغط عليها بالترتيب أو بالعكس.",
  s04SlotStartBadge: "بداية",
  s04SlotEndBadge: "نهاية",
  s04SlotIncludedBadge: "ضمن الفترة",
  s04LoadAfterMidnight: "عرض مواعيد بعد منتصف الليل",
  s04LoadingAfterMidnight: "جاري جلب مواعيد بعد منتصف الليل...",
  s04AfterMidnightHeading: "تكملة بعد منتصف الليل ({date})",
  s04AfterMidnightEmpty: "لا يوجد ميعاد متاح يبدأ منتصف الليل مباشرة في اليوم التالي.",
  s04AfterMidnightError: "تعذّر جلب مواعيد اليوم التالي — احتفظنا باختيارك الحالي.",
  s04ConfirmUpdatedPrice: "تأكيد مراجعة السعر المحدّث",
  s04ReviewRequiredTitle: "يُرجى مراجعة التغيير قبل الاتصال بالملعب",
  s04SlotPriceChangedItem: "الفترة {time}: تغيّر السعر الأونلاين من {oldPrice} إلى {newPrice}.",
  s04SlotGoneItem: "الفترة {time}: لم تعد متاحة في قائمة الأونلاين.",
  s04SlotDetailsChangedItem: "الفترة {time}: تغيّر موعدها أو تاريخها منذ آخر تحديث.",
  s04SlotUnverifiedItem: "الفترة {time}: تعذّر التحقق منها حالياً — يُرجى إعادة التحديث.",
  s04LiveRangeSelected: "تم اختيار {range} بإجمالي {duration} دقيقة.",
  s04LiveRangeCleared: "تم مسح اختيار المواعيد.",
  s04LiveRangeTrimmed: "تم تعديل الاختيار إلى {range} بإجمالي {duration} دقيقة.",
  s04SignInToKeepSelection: "سجّل دخولك للرجوع لنفس الميعاد",
  s04SelectionRestoredTitle: "تم استرجاع اختيارك والتحقق من أحدث توفر وسعر.",
  s04SelectionRecoveryFailed:
    "تعذّر إعادة التحقق من كامل الميعاد الذي اخترته. أعد المحاولة أو اختر الفترات من جديد.",
  s04SelectionRecoveryChanged:
    "تغيّر التوفر أو التفاصيل منذ آخر اختيار — لم نختصر الفترة تلقائياً. راجع المواعيد أو اختر من جديد.",
  // S05
  s05MetaTitle: "لأصحاب الملاعب | صفّارة",
  s05MetaDesc:
    "نظّم جدول ملعبك وحجوزات التليفون والأسبوعيات وصلاحيات فريقك على صفّارة — تجربة مجانية 30 يوماً تبدأ من التفعيل.",
  s05HeroEyebrow: "لأصحاب الملاعب والمجمّعات الرياضية",
  s05HeroTitle: "خلّي جدول كل ملعب دايماً واضح ومنظّم.",
  s05HeroSubtitle:
    "استقبل حجوزات التليفون، فرّق بين المدفوع والعربون والحجز الأسبوعي، وامنح كل موظف صلاحياته الدقيقة في واجهة عربية سريعة ومصممة للعمل اليومي.",
  s05HeroPrimaryNote: "بوابة التقديم الإلكتروني للملاعب الجديدة ستُتاح قريباً.",
  s05HeroSecondaryCta: "شاهد كيف يظهر للاعب",
  s05TrialBadge: "30 يوماً مجاناً من تاريخ التفعيل",
  s05TrialTitle: "مدة المراجعة لا تُحسب من فترتك المجانية",
  s05TrialBody:
    "بعد مراجعة طلب ملعبك وتفعيله رسمياً، تبدأ تجربتك المجانية لمدة 30 يوماً كاملة لتنظيم الملاعب والتشغيل اليومي قبل أي التزام مالي.",
  s05TermsTitle: "اشتراك مناسب لحجم ملعبك",
  s05TermsBody:
    "لا ننشر باقات سعرية جامدة أو عمولات غير متفق عليها. بعد انتهاء الفترة التجريبية يتم الاتفاق مباشرة مع إدارة المنشأة على شروط الاشتراك المناسبة لعدد الملاعب وطبيعة التشغيل.",
  s05BenefitsHeading: "ما الذي تحصل عليه في لوحة ملعبك؟",
  s05Benefit1Title: "جدول ورديات واضح بعد منتصف الليل",
  s05Benefit1Body: "ترتيب زمني دقيق يفصل بين تاريخ الوردية والتاريخ الفعلي لبدء اللعب بدون تداخل.",
  s05Benefit2Title: "متابعة العربون والمتبقي بدقة",
  s05Benefit2Body: "فصل صريح بين حالة الحجز وحالة الدفع (غير مدفوع، عربون، مدفوع بالكامل) دون افتراضات.",
  s05Benefit3Title: "الحجوزات الأسبوعية الثابتة",
  s05Benefit3Body: "عرض المجموعات المتكررة بوضوح داخل الجدول اليومي دون خلطها بالحجوزات الفردية.",
  s05Benefit4Title: "صلاحيات واضحة للموظفين",
  s05Benefit4Body: "إدارة الفريق والاشتراك للمالك فقط، مع تحديد صلاحيات العرض والتسجيل لكل موظف.",
  s05StepsHeading: "كيف ينضم ملعبك إلى صفّارة؟",
  s05Step1Title: "تقديم بيانات الملعب",
  s05Step1Body: "تُسجّل بيانات المسؤول والملعب وموقعه وصور القاعات أو الملاعب.",
  s05Step2Title: "مراجعة وتفعيل",
  s05Step2Body: "يراجع فريق صفّارة البيانات ويتواصل معك لتأكيد شروط التشغيل والتفعيل.",
  s05Step3Title: "بداية الـ 30 يوماً المجانية",
  s05Step3Body: "يظهر ملعبك للاعبين وتبدأ إدارة جدولك اليومي مباشرة من يوم التفعيل.",
  s05FaqHeading: "أسئلة شائعة",
  s05Faq1Q: "هل يوجد خصم تلقائي أو بطاقة مطلوبة في البداية؟",
  s05Faq1A: "لا. لا توجد مدفوعات إلكترونية إجبارية عند البداية، وتبدأ التجربة المجانية 30 يوماً من لحظة تفعيل الملعب.",
  s05Faq2Q: "هل يتاح الحجز الإلكتروني والدفع أونلاين حالياً؟",
  s05Faq2A: "في مرحلة الإطلاق الحالية يصل اللاعب لملعبك ويتصل بك مباشرة لتأكيد الميعاد والسعر النهائي، وتسجّل أنت الحجز في جدولك.",
  s05Faq3Q: "كم تكلفة الاشتراك بعد التجربة؟",
  s05Faq3A: "تُحدَّد الشروط والباقة بالتواصل المباشر مع كل منشأة حسب عدد الملاعب وطريقة العمل.",
  s05AvailabilityNoticeTitle: "بوابة تقديم الطلبات قريباً",
  s05AvailabilityNoticeBody:
    "هذه الصفحة تعرّفك بمزايا صفّارة وشروط الانضمام لأصحاب الملاعب. نموذج تقديم الطلب الإلكتروني سيُتاح قريباً.",
  // Shared
  unavailableValue: "غير متاح",
  freePriceLabel: "مجاني (0)",
  currencyUnit: "ج.م",
};

const EN: DiscoveryCopy = {
  brandTagline: "Your courts and times under the floodlights",
  navHome: "Home",
  navExplore: "Pitches",
  navForVenues: "List venue",
  navMenuOpen: "Open menu",
  navClose: "Close",
  navMainAria: "Main navigation",
  skipToContent: "Skip to main content",
  reviewBannerTitle: "Preview mode",
  reviewBannerBody:
    "Isolated sample venues, prices, and phones — not connected to a live server.",
  footerDescription:
    "Discover football and padel pitches across Egypt and call the venue directly to confirm.",
  footerDiscoverHeading: "Players",
  footerOwnersHeading: "Venue owners",
  footerCitiesHeading: "Cities",
  footerBottomNote: "Suffara · Final availability and pricing are confirmed by phone with the venue.",
  // S01
  s01MetaTitle: "Suffara | Get the team together.",
  s01MetaDesc:
    "Find a football or padel pitch across Egypt, check times, and call the venue directly.",
  s01HeroEyebrow: "Football · Padel · Egypt",
  s01HeroTitle: "Get the team\ntogether.",
  s01HeroSubtitle: "Find a pitch, check times and call the venue.",
  s01CtaFindPitch: "Find a pitch",
  s01CtaListVenue: "List your venue",
  s01QuickSearchLabel: "Search for a pitch",
  s01QuickCityLabel: "City",
  s01QuickSportLabel: "Sport",
  s01QuickAllSports: "All sports",
  s01QuickAllCities: "All cities",
  s01QuickSubmit: "Find a pitch",
  s01SportsHeading: "Choose your sport",
  s01SportsSubheading: "Floodlit football and padel courts with clear evening times.",
  s01FootballTitle: "Football (5-a-side & 7-a-side)",
  s01FootballDesc: "Artificial and hybrid turf courts with evening and after-midnight times.",
  s01PadelTitle: "Padel",
  s01PadelDesc: "Outdoor glass and indoor courts with clear lighting and surface details.",
  s01CitiesHeading: "Browse by city",
  s01CitiesSubheading: "Quick shortcuts that open Explore filtered by city.",
  s01HowHeading: "How Suffara works for players",
  s01HowSubheading: "Three direct steps — no account or online payment required.",
  s01Step1Title: "Pick city and sport",
  s01Step1Body: "Filter grouped venues by area, pitch type, and preferred playing time.",
  s01Step2Title: "Check actual date and rate",
  s01Step2Body: "After-midnight starts display their exact calendar date to eliminate mix-ups.",
  s01Step3Title: "Call to confirm with the venue",
  s01Step3Body: "Selecting a slot never creates a booking — call the visible number to confirm.",
  s01OwnerBandEyebrow: "For venue owners & operators",
  s01OwnerBandTitle: "Run a pitch or sports complex? Bring clarity to your daily shift.",
  s01OwnerBandBody:
    "Try Suffara free for 30 days starting from venue activation, followed by agreed subscription terms tailored to your complex.",
  s01OwnerBandCta: "Explore venue benefits",
  // S02
  s02MetaTitle: "Explore pitches | Suffara",
  s02MetaDesc: "Search and filter football and padel pitches by city, sport, date, and time.",
  s02Title: "Find a pitch",
  s02Subtitle: "Compare grouped venues and individual courts, then open a pitch to review available times and contact info.",
  s02SearchLabel: "Search by name or area",
  s02SearchPlaceholder: "e.g. 5-a-side or Nasr City...",
  s02CityLabel: "City",
  s02SportLabel: "Sport",
  s02SurfaceLabel: "Surface",
  s02SizeLabel: "Court size",
  s02IndoorLabel: "Indoor / Outdoor",
  s02IndoorAny: "Any",
  s02IndoorYes: "Indoor",
  s02IndoorNo: "Outdoor",
  s02MaxPriceLabel: "Max price (EGP)",
  s02DateLabel: "Date",
  s02TimeLabel: "Exact time",
  s02TimeFromLabel: "From time",
  s02TimeToLabel: "To time",
  s02SortLabel: "Sort by",
  s02SortNewest: "Newest",
  s02SortName: "Name (A–Z)",
  s02SortCity: "City",
  s02SortDistance: "Nearest",
  s02ApplyFilters: "Apply filters",
  s02ResetFilters: "Reset filters",
  s02OpenFilters: "Filter results",
  s02FiltersHeading: "Search filters",
  s02UseLocation: "Use my location",
  s02ClearLocation: "Clear location",
  s02LocationNote: "Completely optional — coordinates are never written to shareable URLs or storage.",
  s02LocationDenied: "Location permission was denied. You can continue searching by city and keyword.",
  s02LocationUnsupported: "Geolocation is unavailable in this browser. Use the city filter instead.",
  s02LocationActive: "Sorting and distance use your current session location only.",
  s02OvernightNote:
    "After-midnight slots may belong to the previous evening's operating date — check both dates when searching late.",
  s02IndicativePriceNote:
    "Listed prices are indicative starting online rates — telephone rates are confirmed with the venue.",
  s02ResultCountPrefix: "Found",
  s02ResultCountUnit: "venues",
  s02UpdatingLabel: "Updating results...",
  s02StartingFrom: "From",
  s02PitchesCountUnit: "pitches",
  s02DistanceKmUnit: "km",
  s02DayRate: "Day",
  s02NightRate: "Night",
  s02ViewPitchAndTimes: "View times & details",
  s02EmptyTitle: "No pitches match your filters",
  s02EmptyBody: "Try removing a filter, picking another city, or resetting search to see available venues.",
  s02ErrorTitle: "Could not load pitches right now",
  s02ErrorBody: "We kept your active filters intact so you can retry the exact same search.",
  s02UnconfiguredTitle: "Live discovery is not connected in this environment",
  s02UnconfiguredBody:
    "No backend API origin is configured for this production build. No fictional venues or prices are displayed.",
  s02Retry: "Retry",
  s02PrevPage: "Previous",
  s02NextPage: "Next",
  s02PageIndicator: "Page {current} of {last}",
  s02PartialCoverageNote:
    "Note: When combining multiple filters on a venue group, separate courts inside the same venue may satisfy different criteria.",
  s02RemoveFilterPrefix: "Remove filter",
  // S04
  s04MetaSuffix: "Pitch details & times | Suffara",
  s04BackToExplore: "Back to results",
  s04GalleryLabel: "Pitch gallery",
  s04PrevImage: "Previous image",
  s04NextImage: "Next image",
  s04NoMediaLabel: "No photos uploaded yet",
  s04DetailsHeading: "Court specifications",
  s04AmenitiesHeading: "Amenities",
  s04VenueHeading: "Venue & address",
  s04OperatingHours: "Operating hours",
  s04SlotDuration: "Slot duration",
  s04MinutesUnit: "min",
  s04DayRateLabel: "Day rate (online)",
  s04NightRateLabel: "Night rate (online)",
  s04NightStartsAt: "Night starts",
  s04IndoorLabel: "Indoor",
  s04OutdoorLabel: "Outdoor",
  s04AvailabilityHeading: "Choose a time & call the venue",
  s04DateSelectLabel: "Actual playing date",
  s04PrevDay: "Previous day",
  s04NextDay: "Next day",
  s04RefreshTimes: "Refresh times",
  s04SimulateChangeLabel: "Simulate post-call update",
  s04SimulateChangeHint: "Review helper: refreshes times simulating a changed price and removed slot.",
  s04LoadingTimes: "Loading available times...",
  s04TimesErrorTitle: "Could not load times for this day",
  s04TimesErrorBody:
    "Retry loading this day or call the visible venue phone number directly to ask about availability.",
  s04TimesEmptyTitle: "No online times published for this day",
  s04TimesEmptyBody:
    "Telephone slots may still be open even when the online list is empty — pick another day or call the venue.",
  s04SelectionChangedTitle: "Times updated since your selection",
  s04SelectionChangedPrice:
    "The online rate for your selected slot changed from {oldPrice} to {newPrice}. Review before calling.",
  s04SelectionChangedGone:
    "Your selected time is no longer in the online list. Choose another slot or call to ask about alternatives.",
  s04SelectionDetailsChanged:
    "The time or date changed since your last check. Please select the slot again before calling.",
  s04SelectSlotPrompt: "Pick a time slot to review its details, or call the venue directly.",
  s04SelectedBadge: "Selected",
  s04ClearSelection: "Clear selection",
  s04OnlinePriceLabel: "Online price",
  s04ActualDateLabel: "Actual playing date",
  s04OperatingDateLabel: "Venue operating date",
  s04OvernightBadge: "After midnight",
  s04EndsNextDayPrefix: "Ends",
  s04PartialCoverageTitle: "Partial availability coverage",
  s04PartialPriorOutOfRange:
    "Early-morning starts from yesterday's shift are outside the public lookup window — call the venue to ask about them.",
  s04PartialPriorFailed:
    "Could not load after-midnight starts from the previous operating day. Confirmed times remain shown; retry or call directly.",
  s04PartialCurrentFailed:
    "Could not load starts from the selected day shift. Confirmed starts from the prior shift remain shown; retry or call directly.",
  s04PartialUnresolvedDates:
    "Starts with unresolved dates were withheld to avoid displaying inaccurate dates — confirm directly with the venue.",
  s04PartialAmbiguousHours:
    "Operating hours are insufficient to confirm after-midnight dates reliably — confirm directly with the venue.",
  s04PartialUnverifiedTz:
    "This venue's timezone is not verified yet — confirm the exact start time by phone before visiting.",
  s04SlotDisabledElapsed: "Start time passed",
  s04SlotDisabledUnresolved: "Unresolved date",
  s04SlotDisabledUnverifiedTz: "Unverified time",
  s04SlotDisabledOutOfRange: "Out of range",
  s04UnverifiedTitle: "Selected time is currently unverified",
  s04UnverifiedPendingBody:
    "Re-checking availability and pricing. General venue contact remains available while updating.",
  s04UnverifiedFailedBody:
    "Could not refresh this slot's source shift, so the selected time cannot be verified right now. Retry or call for general availability.",
  s04UnverifiedSnapshotLabel: "Retained selection (currently unverified)",
  s04InvalidDateTitle: "Requested date is invalid or out of range",
  s04InvalidDateBody:
    "Choose a valid date within 60 days including today (up to 59 days ahead), or call the venue directly for availability.",
  s04SimulatePriorFailLabel: "Simulate prior-day read failure",
  s04SimulateCurrentFailLabel: "Simulate selected-day read failure",
  s04CallCta: "Call to confirm time and price",
  s04CallGeneralCta: "Call for general availability",
  s04CallDisclaimer:
    "Selecting a time or pressing call never creates a reservation inside Suffara — final availability and price are confirmed with the venue.",
  s04CopyPhone: "Copy number",
  s04CopiedPhone: "Copied",
  s04CopyFailed: "Could not copy automatically — select the number manually.",
  s04MissingPhoneTitle: "Phone number unavailable",
  s04MissingPhoneBody: "This venue has not provided a valid dialable number yet. Browse nearby pitches instead.",
  s04MissingPitchTitle: "This pitch is unavailable",
  s04MissingPitchBody: "It may be paused or the link may be invalid. Return to Explore to browse active pitches.",
  s04ReturnHint: "Times refresh when you return from a call so you always see the latest state.",
  s04JumpToTimes: "View times",
  s04JumpToContact: "Contact",
  s04DurationLabel: "Duration",
  s04TestDialNotice: "Safe preview handler: intercepted {tel} without placing a real call.",
  s04RangeCountLabel: "{count} consecutive slots",
  s04RangeEstimatedTotalLabel: "Estimated total (online)",
  s04RangeTotalUnavailable: "Total unavailable — confirm final price with the venue",
  s04RangeTotalMixedCurrency: "Mixed currencies — confirm final total with the venue",
  s04RangeRejectGap:
    "Only back-to-back consecutive slots can be combined. Your current selection was kept — clear selection to start over.",
  s04RangeRejectOverlap:
    "This slot overlaps your current selection. Your current selection was kept — clear selection to start over.",
  s04RangeRejectMiddleSplit:
    "Cannot remove a middle slot and split the range. Trim from the start or end, or clear selection.",
  s04RangeRejectUnavailable:
    "This slot cannot be added right now. Your current selection was kept.",
  s04RangeHint: "Tap consecutive slots in either order to combine them.",
  s04SlotStartBadge: "Start",
  s04SlotEndBadge: "End",
  s04SlotIncludedBadge: "Selected",
  s04LoadAfterMidnight: "Load times after midnight",
  s04LoadingAfterMidnight: "Loading times after midnight...",
  s04AfterMidnightHeading: "After-midnight continuation ({date})",
  s04AfterMidnightEmpty: "No slot starts right at midnight on the next day.",
  s04AfterMidnightError: "Could not load the next day — your current selection was kept.",
  s04ConfirmUpdatedPrice: "Confirm updated price",
  s04ReviewRequiredTitle: "Review required before calling",
  s04SlotPriceChangedItem: "Slot {time}: online price changed from {oldPrice} to {newPrice}.",
  s04SlotGoneItem: "Slot {time}: is no longer in the online list.",
  s04SlotDetailsChangedItem: "Slot {time}: time or date changed since your last check.",
  s04SlotUnverifiedItem: "Slot {time}: could not be verified right now — please refresh.",
  s04LiveRangeSelected: "Selected {range}, {duration} minutes total.",
  s04LiveRangeCleared: "Slot selection cleared.",
  s04LiveRangeTrimmed: "Updated selection to {range}, {duration} minutes total.",
  s04SignInToKeepSelection: "Sign in to return to this time",
  s04SelectionRestoredTitle: "Your selection was restored and re-verified with the latest availability and prices.",
  s04SelectionRecoveryFailed:
    "We couldn't re-verify your full selected range right now. Retry or select times again.",
  s04SelectionRecoveryChanged:
    "Availability or details changed since you last checked — we did not shorten your range automatically. Review or reselect.",
  // S05
  s05MetaTitle: "For venues | Suffara",
  s05MetaDesc:
    "Organize your pitch schedule, phone bookings, weekly groups, and staff access on Suffara — 30-day free trial from activation.",
  s05HeroEyebrow: "For venue owners & sports complexes",
  s05HeroTitle: "Keep every pitch on schedule.",
  s05HeroSubtitle:
    "Track phone bookings, separate unpaid, deposit, and weekly groups cleanly, and delegate exact capabilities to every staff member in a fast Arabic-first workspace.",
  s05HeroPrimaryNote: "Online venue applications are opening soon.",
  s05HeroSecondaryCta: "See the player experience",
  s05TrialBadge: "30 days free from activation",
  s05TrialTitle: "Review time never counts against your trial",
  s05TrialBody:
    "Once your venue application is reviewed and officially activated, your full 30-day free trial begins so your team can run real daily shifts before any paid agreement.",
  s05TermsTitle: "Pricing tailored to your venue",
  s05TermsBody:
    "Suffara does not publish rigid public pricing tiers. After the trial, subscription terms are agreed directly with your venue based on court count and operational needs.",
  s05BenefitsHeading: "What your venue desk gets",
  s05Benefit1Title: "Overnight-safe daily schedules",
  s05Benefit1Body: "Clear separation between shift operating date and actual calendar start past midnight.",
  s05Benefit2Title: "Exact deposit & remaining tracking",
  s05Benefit2Body: "Explicit separation between booking state and payment state (unpaid, deposit, full).",
  s05Benefit3Title: "Weekly recurring groups",
  s05Benefit3Body: "See recurring crews alongside open slots without confusing them with one-off bookings.",
  s05Benefit4Title: "Scoped staff delegation",
  s05Benefit4Body: "Staff and subscription controls stay strictly owner-only, with tailored operator rights.",
  s05StepsHeading: "How onboarding works",
  s05Step1Title: "Submit venue details",
  s05Step1Body: "Provide owner details, public contact info, address, and court specifications.",
  s05Step2Title: "Review & activation",
  s05Step2Body: "The Suffara team verifies your request and agrees on operational terms before activation.",
  s05Step3Title: "Start your 30-day free trial",
  s05Step3Body: "Your venue goes live for players and your free trial starts from activation day.",
  s05FaqHeading: "Frequently asked questions",
  s05Faq1Q: "Is an automatic card charge required up front?",
  s05Faq1A: "No. Your 30-day free trial starts on activation with no automatic online billing.",
  s05Faq2Q: "Are online checkout bookings live right now?",
  s05Faq2A: "At launch, players discover your pitch and call directly to confirm time and final price, while your desk records bookings in the schedule.",
  s05Faq3Q: "How much does a subscription cost after the trial?",
  s05Faq3A: "Terms are agreed individually with each venue based on courts and workflow.",
  s05AvailabilityNoticeTitle: "Venue applications opening soon",
  s05AvailabilityNoticeBody:
    "Learn how Suffara works for sports venues and our onboarding terms. The online venue application form will open soon.",
  // Shared
  unavailableValue: "Unavailable",
  freePriceLabel: "Free (0)",
  currencyUnit: "EGP",
};

export function getDiscoveryCopy(locale: Locale): DiscoveryCopy {
  return locale === "ar" ? AR : EN;
}
