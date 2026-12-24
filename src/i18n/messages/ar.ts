import type { Dictionary } from "../dictionaries";

export const arDictionary: Dictionary = {
  meta: {
    title: "صفارة · الهياكل والتنقل حسب الصلاحيات (مراجعة M03)",
    description:
      "مراجعة معزولة لهياكل الصفحات العامة ولوحة المنشأة وإدارة المنصة وسياسة الصلاحيات في العربي RTL والإنجليزي LTR.",
  },
  common: {
    brandName: "Suffara",
    skipToContent: "انتقل إلى المحتوى الرئيسي",
    unavailable: "غير متاح",
    switchLanguageLabel: "تغيير اللغة",
    currentLocaleLabel: "اللغة الحالية",
    directionLabel: "الاتجاه",
    notFoundTitle: "الصفحة غير موجودة",
    notFoundBody: "تأكد من صحة الرابط أو عد إلى الصفحة الرئيسية.",
    backHome: "العودة إلى الصفحة الرئيسية",
  },
  foundationReview: {
    badge: "مراجعة داخلية · M01 · غير مفهرسة",
    heading: "أساسيات المستند واللغة والتصميم",
    lead: "سطح تحقق بسيط لأساسيات اللغة العربية (RTL) والإنجليزية (LTR)، وألوان Floodlights، وخطوط Alexandria و Barlow Condensed قبل تنفيذ أي صفحات إنتاجية.",
    scopeNotice:
      "هذه الصفحة للتحقق التقني فقط — ليست الصفحة الرئيسية النهائية (S01) ولا تحتوي على بيانات حقيقية أو استدعاءات API.",
    campaignSectionTitle: "شريحة الحملة الداكنة (A · Floodlights)",
    campaignEyebrow: "تحت الكشّافات · تجربة أولية للهوية",
    campaignHeadline: "بتدور على ملعب فين الليلة؟",
    campaignSubcopy:
      "عينة نصية توضّح التباين المعتمد على خلفية Pitch 900 مع لمسة Lime 300 وبنفس الوزن للإجراءين الأساسيين.",
    primaryActionSample: "دوّر على ملعب",
    secondaryActionSample: "سجّل ملعبك",
    tokensSectionTitle: "الألوان الدلالية المعتمدة (Light)",
    tokensSectionLead:
      "يتم استهلاك الألوان عبر الأدوار الدلالية فقط. تم استبعاد ألوان القالب الافتراضية وألوان الاتجاهات المؤرشفة.",
    roleLabels: {
      canvas: "خلفية الصفحة",
      surface: "السطح الأساسي",
      surfaceSelected: "السطح المحدد",
      text: "النص الأساسي",
      textSecondary: "النص الثانوي",
      action: "الإجراء الأساسي",
      call: "إجراء الاتصال",
      accent: "إشارة الحملة",
      success: "متاح / مكتمل",
      warning: "يحتاج انتباه / عربون",
      danger: "فشل / إلغاء",
      info: "معلومة / حجز أسبوعي",
    },
    typeSectionTitle: "نظام الخطوط والمسافات",
    typeArabicLabel: "Alexandria · عربي بدون تباعد أحرف إضافي",
    typeEnglishLabel: "Barlow Condensed · عناوين الحملات الإنجليزية القصيرة فقط",
    typeBodySample:
      "المبالغ والأوقات والأرقام تبقى واضحة ومتحايدة داخل الجداول والملخصات دون كسر اتجاه القراءة.",
    formattingSectionTitle: "تنسيق التاريخ والوقت والعملة وعزل الاتجاه",
    formattingSectionLead:
      "قيم تجريبية توضّح استقلال التاريخ عن المنطقة الزمنية للجهاز وفصل تاريخ التشغيل عن التاريخ الفعلي بعد منتصف الليل (D29).",
    dateLabel: "تاريخ التشغيل",
    overnightOperatingLabel: "يوم التشغيل (موظفون)",
    overnightActualLabel: "التاريخ الفعلي (D29)",
    playerTimeLabel: "وقت اللاعب (12 ساعة)",
    staffTimeLabel: "وقت الموظفين (24 ساعة)",
    currencyPriceLabel: "سعر تجريبي",
    currencyZeroLabel: "قيمة صفرية فعلية",
    currencyMissingLabel: "قيمة مفقودة",
    phoneLabel: "رقم الهاتف (مع الصفر البادئ)",
    emailLabel: "البريد الإلكتروني",
    normalizedDigitsLabel: "تطبيع الأرقام (١٢٣٠)",
    routingSectionTitle: "التوجيه اللغوي وفصل تنسيقات القالب",
    routingSectionLead:
      "المسارات العربية الافتراضية تعمل بدون بادئة عبر rewrite داخلي، والمسارات الإنجليزية تحت /en، بينما تظل صفحات TailAdmin القديمة معزولة.",
    legacyTemplateLink: "فتح لوحة TailAdmin المحفوظة",
  },
};
