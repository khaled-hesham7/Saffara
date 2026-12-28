import type { ReactNode } from "react";
import { CheckIcon, WhistleMark } from "@/components/suffara";
import type { Locale } from "@/i18n/config";

export interface AuthSplitShellProps {
  locale: Locale;
  mode: "login" | "register";
  children: ReactNode;
}

/**
 * Shared Floodlights split-screen layout for S07 (/login) and S08 (/register).
 * Keeps the form front-and-center on mobile while giving desktop a balanced
 * dark-emerald brand panel alongside the form card.
 * Contains zero fabricated stats, fake testimonials, or unapproved claims.
 */
export function AuthSplitShell({ locale, mode, children }: AuthSplitShellProps) {
  const isArabic = locale === "ar";
  const isLogin = mode === "login";

  const headline = isLogin
    ? isArabic
      ? "ملعبك ومواعيدك في مكان واحد"
      : "Your pitches and times in one place"
    : isArabic
    ? "خلّي مكانك جاهز دايماً"
    : "Your next match starts here";

  const lead = isLogin
    ? isArabic
      ? "راجع حسابك، وتابع مواعيد كرة القدم والبادل المتاحة في مصر واتصل بالملعب مباشرة."
      : "Check your account, browse open football and padel times across Egypt, and call the venue directly."
    : isArabic
    ? "اعمل حساب لاعب مجاني في ثواني — والتصفح ومشاهدة المواعيد متاحين للجميع بدون حساب."
    : "Create a free player account in seconds — browsing pitches and open times is always open to guests.";

  const points = isArabic
    ? [
        "شوف مواعيد كرة القدم والبادل المتاحة بوضوح",
        "تواريخ فعلية دقيقة لمواعيد ما بعد منتصف الليل",
        "اتصال مباشر بالملعب لتأكيد الميعاد والسعر النهائي",
      ]
    : [
        "Clear football and padel availability across Egypt",
        "Accurate actual calendar dates past midnight",
        "Call the venue directly to confirm time and price",
      ];

  const badgeText = isLogin
    ? isArabic
      ? "تسجيل الدخول"
      : "Sign in"
    : isArabic
    ? "حساب لاعب مجاني"
    : "Free player account";

  return (
    <div className="mx-auto flex w-full max-w-[var(--sf-container-public)] items-center justify-center px-4 py-6 sm:px-6 sm:py-10 lg:px-8 lg:py-12">
      <div
        className="grid w-full max-w-[66rem] grid-cols-1 overflow-hidden rounded-[1.5rem] border border-[var(--sf-divider)] bg-[var(--sf-surface)] lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]"
        style={{ boxShadow: "0 24px 64px rgba(6, 35, 32, 0.09)" }}
      >
        {/* Dark Floodlights brand column — compact header on mobile, full panel on desktop */}
        <aside className="sf-on-dark-band relative flex flex-col justify-between overflow-hidden bg-[#062320] p-6 text-white sm:p-8 lg:p-10">
          {/* Subtle atmospheric Cairo dusk photograph */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/suffara/hero-floodlights.jpg"
              alt=""
              aria-hidden="true"
              className="h-full w-full scale-105 object-cover object-center opacity-[0.22]"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-b from-[#062320]/85 via-[#062320]/80 to-[#062320]/96"
            />
            <div
              aria-hidden="true"
              className="absolute -bottom-24 end-[-4rem] h-72 w-72 rounded-full bg-[#CBFA53]/[0.09] blur-3xl"
            />
          </div>

          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="inline-flex items-center gap-2.5">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[28%] bg-[#CBFA53] text-[#062320]">
                <WhistleMark className="h-6 w-6" />
              </span>
              <span className="flex flex-col items-start leading-none">
                {isArabic ? (
                  <>
                    <span className="text-[17px] font-extrabold leading-[1.08] text-white">
                      صفّارة
                    </span>
                    <span
                      lang="en"
                      className="sf-bidi-isolate mt-0.5 text-[11px] font-semibold text-white/80"
                    >
                      Suffara
                    </span>
                  </>
                ) : (
                  <>
                    <span
                      lang="en"
                      className="sf-bidi-isolate text-[18px] font-extrabold leading-[1.05] text-white"
                    >
                      Suffara
                    </span>
                    <span
                      lang="ar"
                      dir="rtl"
                      className="mt-0.5 text-[11px] font-semibold text-white/75"
                    >
                      صفّارة
                    </span>
                  </>
                )}
              </span>
            </div>

            <span className="inline-flex items-center rounded-full border border-[#CBFA53]/30 bg-[#CBFA53]/10 px-3 py-1 text-[11px] font-bold text-[#CBFA53]">
              {badgeText}
            </span>
          </div>

          <div className="relative z-10 mt-6 space-y-5 lg:mt-0 lg:py-8">
            <div className="space-y-2.5">
              <h2
                className={
                  isArabic
                    ? "text-2xl font-extrabold leading-[1.32] text-white lg:text-[2rem]"
                    : "font-[family-name:var(--font-barlow-condensed)] text-[2rem] font-bold leading-[1.02] tracking-[-0.01em] text-white lg:text-[2.625rem]"
                }
              >
                {headline}
              </h2>
              <p className="max-w-[38ch] text-sm leading-relaxed text-[#D4E6DF] lg:text-[15px]">
                {lead}
              </p>
            </div>

            <ul className="hidden space-y-3 border-t border-white/10 pt-5 text-sm font-medium text-[#E6F2EC] lg:block">
              {points.map((pt) => (
                <li key={pt} className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#CBFA53]/15 text-[#CBFA53]">
                    <CheckIcon className="h-3.5 w-3.5" />
                  </span>
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>

          <p className="relative z-10 hidden border-t border-white/10 pt-4 text-xs leading-relaxed text-[#A8C4B9] lg:block">
            {isArabic
              ? "ملاعب كرة قدم وبادل في مصر · تأكيد الميعاد والسعر النهائي يتم مباشرة مع الملعب."
              : "Football & padel courts in Egypt · Final time and price are confirmed directly with the venue."}
          </p>
        </aside>

        {/* Form column */}
        <div className="flex flex-col justify-center bg-[var(--sf-surface)] p-6 sm:p-8 lg:p-10">
          {children}
        </div>
      </div>
    </div>
  );
}
