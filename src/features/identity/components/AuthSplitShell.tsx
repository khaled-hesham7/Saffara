import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { LocaleFlag, LocaleSwitcher } from "@/components/foundation/LocaleSwitcher";
import { WhistleMark } from "@/components/suffara";
import { localizePath } from "@/features/discovery/utils";
import type { Locale } from "@/i18n/config";
import { AuthCrossTabSync } from "./AuthCrossTabSync";

export interface AuthSplitShellProps {
  locale: Locale;
  mode: "login" | "register";
  switchLanguageLabel: string;
  showReviewBanner?: boolean;
  reviewBannerTitle?: string;
  reviewBannerBody?: string;
  children: ReactNode;
}

/**
 * Standalone full-viewport (`100svh`) split-screen shell for S07 (/login) and S08 (/register).
 * - Desktop (`lg+`) locks the layout to the exact viewport height:
 *   - Reading-start side (RIGHT in RTL Arabic, LEFT in LTR English): independently scrollable form panel.
 *   - Opposite side (LEFT in RTL Arabic, RIGHT in LTR English): permanently pinned full-height photo.
 * - Mobile (`< lg`): compact photographic header banner above the form.
 */
export function AuthSplitShell({
  locale,
  mode,
  switchLanguageLabel,
  showReviewBanner = false,
  reviewBannerTitle,
  reviewBannerBody,
  children,
}: AuthSplitShellProps) {
  const isArabic = locale === "ar";
  const isLogin = mode === "login";
  const homeHref = localizePath(locale, "/");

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
    <div className="flex min-h-[100svh] w-full flex-col bg-[var(--sf-surface)] text-[var(--sf-text)] lg:h-[100svh] lg:overflow-hidden">
      <AuthCrossTabSync />

      {showReviewBanner && reviewBannerTitle ? (
        <div
          role="note"
          className="relative z-30 shrink-0 border-b border-[var(--sf-warning)]/30 bg-[#FEF7E8] px-3 py-1.5 text-center text-[11px] leading-snug text-[#6E3B00]"
        >
          <span className="font-bold">{reviewBannerTitle} · </span>
          <span>{reviewBannerBody}</span>
        </div>
      ) : null}

      <div className="grid w-full min-h-0 flex-1 grid-cols-1 lg:grid-cols-2">
        {/* Form column: BELOW banner on mobile; FIRST (RIGHT in RTL Arabic, LEFT in LTR English) and ONLY scrollable pane on desktop */}
        <main
          id="main-content"
          tabIndex={-1}
          className="order-2 flex w-full flex-col bg-[var(--sf-surface)] px-5 py-5 outline-none sm:px-8 sm:py-6 lg:order-1 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:px-14 lg:py-8 [scrollbar-width:thin] [scrollbar-color:rgba(12,74,66,0.22)_transparent]"
        >
          <div className="mx-auto flex w-full max-w-[29rem] shrink-0 items-center justify-between gap-3 pb-4 lg:pb-6">
            <Link
              href={homeHref}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--sf-radius-control)] px-2 text-xs font-bold text-[var(--sf-text-secondary)] transition-colors hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-action)] sm:text-sm"
            >
              <span aria-hidden="true" className="rtl:rotate-180">
                ←
              </span>
              <span>{isArabic ? "الرئيسية" : "Home"}</span>
            </Link>

            <Suspense
              fallback={
                <Link
                  href={isArabic ? "/en" : "/"}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[var(--sf-radius-control)] px-2 text-xs font-bold text-[var(--sf-text)]"
                >
                  <LocaleFlag locale={locale} />
                  <span>{isArabic ? "العربية" : "English"}</span>
                </Link>
              }
            >
              <LocaleSwitcher
                currentLocale={locale}
                label={switchLanguageLabel}
                className="min-h-[40px] border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-2.5 text-xs font-bold shadow-none"
              />
            </Suspense>
          </div>

          {/* my-auto centers safely on tall screens without clipping the top on short laptop viewports */}
          <div className="mx-auto my-auto w-full max-w-[29rem] pb-4">
            {children}
          </div>
        </main>

        {/* Pinned full-viewport photograph: TOP banner on mobile; SECOND (LEFT in RTL Arabic, RIGHT in LTR English) locked at 100% viewport height on desktop */}
        <aside className="sf-on-dark-band relative order-1 min-h-[11rem] w-full overflow-hidden bg-[#062320] sm:min-h-[13rem] lg:order-2 lg:h-full lg:min-h-0">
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

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#062320]/75 via-[#062320]/25 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#062320]/90 via-[#062320]/45 to-transparent lg:h-60"
          />

          <div className="relative z-10 flex h-full flex-col justify-between p-5 sm:p-7 lg:p-10">
            <Link
              href={homeHref}
              className="inline-flex w-fit items-center gap-2.5 rounded-[var(--sf-radius-control)] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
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
            </Link>

            <div className="mt-auto max-w-[30rem] space-y-1.5 pt-6">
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
      </div>
    </div>
  );
}
