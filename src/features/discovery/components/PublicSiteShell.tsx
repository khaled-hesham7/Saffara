"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, type ReactNode } from "react";
import { PublicFooter } from "@/features/public/components/footer/PublicFooter";
import { PublicNavbar } from "@/features/public/components/navigation/PublicNavbar";
import {
  buildPublicNavigation,
  type PublicRouteKey,
} from "@/features/public/config/navigation";
import type { Locale } from "@/i18n/config";
import type { PublicSocialLink, PublicSupportChannels } from "@/lib/public-support";
import { getDiscoveryCopy } from "../copy";

export interface PublicSiteShellProps {
  locale: Locale;
  activeRoute: PublicRouteKey;
  switchLabel: string;
  showReviewBanner?: boolean;
  /** Minimal boolean auth state (never passes email, phone, permissions, or billing to shell!). */
  isAuthenticated?: boolean;
  /** Optional safe player display name for the account dropdown trigger only. */
  userName?: string | null;
  /** Optional officially configured social & support destinations from server env. */
  socialLinks?: readonly PublicSocialLink[];
  supportChannels?: PublicSupportChannels | null;
  /** Renders the header transparently over a dark full-bleed hero band (defaults to true on Home). */
  transparentHeroHeader?: boolean;
  children: ReactNode;
}

/**
 * Shared Floodlights public shell (S01–S08):
 * Integrates centralized navigation config, PublicNavbar, #main-content, and PublicFooter.
 * Standalone auth pages (/login, /register) intentionally render outside this shell.
 */
export function PublicSiteShell({
  locale,
  activeRoute,
  switchLabel,
  showReviewBanner = false,
  isAuthenticated = false,
  userName = null,
  socialLinks,
  supportChannels,
  transparentHeroHeader,
  children,
}: PublicSiteShellProps) {
  const copy = getDiscoveryCopy(locale);
  const router = useRouter();
  const isHeroHeader = transparentHeroHeader ?? activeRoute === "home";

  const nav = useMemo(
    () => buildPublicNavigation(locale, isAuthenticated),
    [locale, isAuthenticated]
  );

  // Sync cross-tab sign-in / sign-out cleanly without transmitting any account data
  useEffect(() => {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
      return;
    }
    const ch = new BroadcastChannel("suffara_auth_events");
    ch.onmessage = (evt) => {
      if (evt?.data?.type === "signed_in" || evt?.data?.type === "signed_out") {
        router.refresh();
      }
    };
    return () => {
      ch.close();
    };
  }, [router]);

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-clip bg-[var(--sf-canvas)] text-[var(--sf-text)]">
      {showReviewBanner ? (
        <div
          role="note"
          className="relative z-30 border-b border-[var(--sf-warning)]/30 bg-[#FEF7E8] px-3 py-1.5 text-center text-[11px] leading-snug text-[#6E3B00]"
        >
          <span className="font-bold">{copy.reviewBannerTitle} · </span>
          <span>{copy.reviewBannerBody}</span>
        </div>
      ) : null}

      <div className="relative flex flex-1 flex-col">
        <PublicNavbar
          nav={nav}
          activeRoute={activeRoute}
          switchLabel={switchLabel}
          isAuthenticated={isAuthenticated}
          userName={userName}
          transparentHeroHeader={isHeroHeader}
          showReviewBanner={showReviewBanner}
        />

        <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
          {children}
        </main>
      </div>

      <PublicFooter
        nav={nav}
        socialLinks={socialLinks}
        supportChannels={supportChannels}
      />
    </div>
  );
}
