import Link from "next/link";
import { WhistleMark } from "@/components/suffara";
import type { PublicSocialLink, PublicSupportChannels } from "@/lib/public-support";
import type { PublicNavigationConfig } from "../../config/navigation";
import { FooterLinkGroup } from "./FooterLinkGroup";
import { SocialLinks } from "./SocialLinks";

export interface PublicFooterProps {
  nav: PublicNavigationConfig;
  socialLinks?: readonly PublicSocialLink[];
  supportChannels?: PublicSupportChannels | null;
}

/**
 * Signature Floodlights 5-group public footer:
 * - Rich dark emerald (#062320) surface with subtle custom SVG pitch markings.
 * - Top hairline lime accent rule.
 * - Balanced 5 logical groups on desktop; accessible native accordions on mobile.
 * - Dynamic copyright year; omits unapproved legal links and unconfigured social accounts.
 */
export function PublicFooter({
  nav,
  socialLinks = [],
  supportChannels = null,
}: PublicFooterProps) {
  const year = new Date().getFullYear();

  return (
    <footer className="relative overflow-hidden bg-[#062320] text-white">
      {/* Subtle lime top accent hairline */}
      <div
        aria-hidden="true"
        className="h-[2px] w-full bg-gradient-to-r from-transparent via-[#CBFA53]/55 to-transparent"
      />

      {/* Restrained custom football pitch markings artwork (pure geometric lines at low opacity) */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 420"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 h-full w-full text-white opacity-[0.045]"
      >
        <g fill="none" stroke="currentColor" strokeWidth="1.5">
          {/* Outer touchline frame */}
          <rect x="36" y="28" width="1368" height="364" rx="2" />
          {/* Halfway line & center circle */}
          <line x1="720" y1="28" x2="720" y2="392" />
          <circle cx="720" cy="210" r="76" />
          <circle cx="720" cy="210" r="4" fill="currentColor" stroke="none" />
          {/* Left penalty box */}
          <rect x="36" y="106" width="142" height="208" />
          <rect x="36" y="156" width="52" height="108" />
          <path d="M178 164a56 56 0 0 1 0 92" />
          {/* Right penalty box */}
          <rect x="1262" y="106" width="142" height="208" />
          <rect x="1352" y="156" width="52" height="108" />
          <path d="M1262 164a56 56 0 0 0 0 92" />
        </g>
      </svg>

      <div className="relative z-10 mx-auto max-w-[var(--sf-container-public)] px-4 pb-7 pt-12 sm:px-6 sm:pb-8 sm:pt-14 lg:px-8 lg:pt-16">
        <nav
          aria-label={nav.footerNavAria}
          className="grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-[minmax(0,1.45fr)_repeat(4,minmax(0,1fr))] lg:gap-8 xl:gap-10"
        >
          {/* GROUP 1 — Brand Identity */}
          <div className="space-y-4 md:col-span-2 lg:col-span-1">
            <Link
              href={nav.brandHref}
              className="inline-flex items-center gap-2.5 rounded-[10px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#CBFA53]"
            >
              <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[28%] bg-[#CBFA53] text-[#062320]">
                <WhistleMark className="h-6 w-6" />
              </span>
              <span className="flex flex-col items-start leading-none">
                <span className="text-[19px] font-extrabold leading-[1.08] text-white">
                  {nav.brandNamePrimary}
                </span>
                <span
                  lang={nav.isArabic ? "en" : "ar"}
                  dir={nav.isArabic ? "ltr" : "rtl"}
                  className="sf-bidi-isolate mt-0.5 text-[11px] font-semibold text-white/75"
                >
                  {nav.brandNameSecondary}
                </span>
              </span>
            </Link>

            <p className="max-w-[34ch] text-[13.5px] leading-relaxed text-[#CBE2D8]">
              {nav.brandFooterDescription}
            </p>

            <SocialLinks
              socialLinks={socialLinks}
              supportChannels={supportChannels}
              ariaLabel={nav.isArabic ? "قنوات التواصل الرسمية" : "Official channels"}
            />
          </div>

          {/* GROUPS 2–5 — Discover, About Suffara, For players, For venues */}
          <div className="flex flex-col border-t border-white/10 md:col-span-2 md:grid md:grid-cols-4 md:gap-6 md:border-t-0 lg:col-span-4 lg:gap-8">
            {nav.footerGroups.map((group, idx) => (
              <FooterLinkGroup
                key={group.id}
                group={group}
                defaultMobileOpen={idx === 0}
              />
            ))}
          </div>
        </nav>

        {/* Bottom bar — dynamic copyright year & clean athletic tagline (no unapproved legal links) */}
        <div className="mt-10 flex flex-col gap-2 border-t border-white/12 pt-5 text-xs text-[#BED2C9] sm:flex-row sm:items-center sm:justify-between">
          <p>{nav.footerCopyright(year)}</p>
          <p className="inline-flex items-center gap-2 font-semibold text-[#CBE2D8]">
            <span
              aria-hidden="true"
              className="inline-block h-1.5 w-1.5 rounded-full bg-[#CBFA53]"
            />
            <span>{nav.footerMotifNote}</span>
          </p>
        </div>
      </div>
    </footer>
  );
}
