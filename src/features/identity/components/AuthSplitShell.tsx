import type { ReactNode } from "react";
import { WhistleMark } from "@/components/suffara";
import type { Locale } from "@/i18n/config";

export interface AuthSplitShellProps {
  locale: Locale;
  mode: "login" | "register";
  children: ReactNode;
}

/**
 * Full-bleed edge-to-edge split-screen shell for S07 (/login) and S08 (/register).
 * Desktop fills the full viewport width (vivid sports photograph on one half,
 * clean white form surface on the other) with zero boxed margins or heavy dark overlay.
 */
export function AuthSplitShell({ locale, mode, children }: AuthSplitShellProps) {
  const isArabic = locale === "ar";
  const isLogin = mode === "login";

  const imageSrc = isLogin
    ? "/images/suffara/hero-floodlights.jpg"
    : "/images/suffara/sport-padel.jpg";

  const imageAlt = isLogin
    ? isArabic
      ? "لاعبون يدخلون ملعب كرة قدم مضاء بالكشافات في القاهرة عند الغروب"
      : "Players walking onto a floodlit football pitch in Cairo at dusk"
    : isArabic
    ? "ملعب بادل زجاجي مضاء بالكشافات في المساء"
    : "Glass padel court illuminated under evening floodlights";

  const captionTitle = isLogin
    ? isArabic
      ? "ملعبك ومواعيدك في مكان واحد"
      : "Your pitches and times in one place"
    : isArabic
    ? "خلّي مكانك جاهز دايماً"
    : "Your next match starts here";

  const captionBody = isLogin
    ? isArabic
      ? "ملاعب كرة قدم وبادل في مصر · اتصال مباشر لتأكيد الميعاد والسعر."
      : "Football & padel courts in Egypt · Call directly to confirm time and price."
    : isArabic
    ? "حساب لاعب مجاني · والتصفح ومشاهدة المواعيد متاحان دائماً بدون حساب."
    : "Free player account · Browsing open times is always available as a guest.";

  return (
    <div className="grid w-full flex-1 grid-cols-1 bg-[var(--sf-surface)] lg:min-h-[calc(100svh-4.75rem)] lg:grid-cols-2">
      {/* Vivid full-bleed photographic panel — crisp compact banner on mobile, edge-to-edge half on desktop */}
      <aside className="sf-on-dark-band relative min-h-[11rem] w-full overflow-hidden bg-[#062320] sm:min-h-[13.5rem] lg:min-h-full">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageSrc}
          alt={imageAlt}
          className={
            isLogin
              ? "absolute inset-0 h-full w-full object-cover object-[28%_45%]"
              : "absolute inset-0 h-full w-full object-cover object-center"
          }
        />

        {/* Gentle top & bottom edge scrims so logo & caption read crisply WITHOUT dimming the photo */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#062320]/75 via-[#062320]/25 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#062320]/90 via-[#062320]/45 to-transparent lg:h-60"
        />

        {/* Top brand mark */}
        <div className="relative z-10 flex h-full flex-col justify-between p-5 sm:p-7 lg:p-10">
          <div className="inline-flex w-fit items-center gap-2.5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[28%] bg-[#CBFA53] text-[#062320] shadow-md">
              <WhistleMark className="h-6 w-6" />
            </span>
            <span className="flex flex-col items-start leading-none drop-shadow-sm">
              {isArabic ? (
                <>
                  <span className="text-[18px] font-extrabold leading-[1.08] text-white">
                    صفّارة
                  </span>
                  <span
                    lang="en"
                    className="sf-bidi-isolate mt-0.5 text-[11px] font-semibold text-white/90"
                  >
                    Suffara
                  </span>
                </>
              ) : (
                <>
                  <span
                    lang="en"
                    className="sf-bidi-isolate text-[19px] font-extrabold leading-[1.05] text-white"
                  >
                    Suffara
                  </span>
                  <span
                    lang="ar"
                    dir="rtl"
                    className="mt-0.5 text-[11px] font-semibold text-white/85"
                  >
                    صفّارة
                  </span>
                </>
              )}
            </span>
          </div>

          {/* Short minimal caption anchored cleanly at the bottom of the photograph */}
          <div className="mt-auto max-w-[30rem] space-y-1.5 pt-8">
            <h2
              className={
                isArabic
                  ? "text-xl font-extrabold leading-[1.3] text-white drop-shadow-sm sm:text-2xl lg:text-[2.125rem]"
                  : "font-[family-name:var(--font-barlow-condensed)] text-[1.75rem] font-bold leading-[1.02] tracking-[-0.01em] text-white drop-shadow-sm sm:text-[2.25rem] lg:text-[3rem]"
              }
            >
              {captionTitle}
            </h2>
            <p className="text-xs font-medium leading-relaxed text-white/90 drop-shadow-sm sm:text-sm lg:text-[15px]">
              {captionBody}
            </p>
          </div>
        </div>
      </aside>

      {/* Full-height pure white form panel */}
      <div className="flex w-full items-center justify-center bg-[var(--sf-surface)] px-5 py-7 sm:px-8 sm:py-10 lg:px-14 lg:py-10">
        <div className="w-full max-w-[29rem]">{children}</div>
      </div>
    </div>
  );
}
