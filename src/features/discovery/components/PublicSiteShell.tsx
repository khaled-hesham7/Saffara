"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { InlineAlert } from "@/components/suffara";
import { PublicFooter } from "@/features/public/components/footer/PublicFooter";
import { PublicNavbar } from "@/features/public/components/navigation/PublicNavbar";
import {
  buildPublicNavigation,
  type PublicRouteKey,
} from "@/features/public/config/navigation";
import type { Locale } from "@/i18n/config";
import type { PublicSocialLink, PublicSupportChannels } from "@/lib/public-support";
import { getDiscoveryCopy } from "../copy";
import { clearGuestSelectionDraft } from "../selection-draft";

export interface ShellLogoutFeedback {
  readonly tone: "warning" | "danger";
  readonly title: string;
  readonly body: string;
  readonly canRetry?: boolean;
}

function AuthReturnObserver({
  onChange,
}: {
  onChange: (pathWithQuery: string) => void;
}) {
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();
  const qs = searchParams.toString();

  useEffect(() => {
    const compute = () => {
      if (typeof window !== "undefined") {
        onChange(`${window.location.pathname}${window.location.search}`);
        return;
      }
      onChange(qs ? `${pathname}?${qs}` : pathname);
    };
    compute();
    window.addEventListener("popstate", compute);
    window.addEventListener("suffara:url-change", compute);
    return () => {
      window.removeEventListener("popstate", compute);
      window.removeEventListener("suffara:url-change", compute);
    };
  }, [pathname, qs, onChange]);

  return null;
}

export interface PublicSiteShellProps {
  locale: Locale;
  activeRoute: PublicRouteKey;
  switchLabel: string;
  showReviewBanner?: boolean;
  /** Minimal boolean auth state (never passes email, phone, permissions, or billing to shell!). */
  isAuthenticated?: boolean;
  /** True only for verified active player accounts (controls "My bookings" visibility). */
  isActivePlayer?: boolean;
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
  isActivePlayer = false,
  userName = null,
  socialLinks,
  supportChannels,
  transparentHeroHeader,
  children,
}: PublicSiteShellProps) {
  const copy = getDiscoveryCopy(locale);
  const router = useRouter();
  const isHeroHeader = transparentHeroHeader ?? activeRoute === "home";
  const [authReturnTo, setAuthReturnTo] = useState<string | null>(null);
  const [logoutFeedback, setLogoutFeedback] = useState<ShellLogoutFeedback | null>(null);

  const nav = useMemo(
    () => buildPublicNavigation(locale, isAuthenticated, authReturnTo, isActivePlayer),
    [locale, isAuthenticated, authReturnTo, isActivePlayer]
  );

  // Sync cross-tab sign-in / sign-out cleanly without transmitting any account data
  useEffect(() => {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
      return;
    }
    const ch = new BroadcastChannel("suffara_auth_events");
    ch.onmessage = (evt) => {
      if (evt?.data?.type === "signed_out") {
        clearGuestSelectionDraft();
        router.refresh();
      } else if (evt?.data?.type === "signed_in") {
        router.refresh();
      }
    };
    return () => {
      ch.close();
    };
  }, [router]);

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-clip bg-[var(--sf-canvas)] text-[var(--sf-text)]">
      <Suspense fallback={null}>
        <AuthReturnObserver onChange={setAuthReturnTo} />
      </Suspense>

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
          onLogoutFeedback={setLogoutFeedback}
        />

        <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
          {logoutFeedback ? (
            <div className="mx-auto max-w-[var(--sf-container-public)] px-4 pt-4 sm:px-6 lg:px-8">
              <InlineAlert
                tone={logoutFeedback.tone}
                title={logoutFeedback.title}
                description={logoutFeedback.body}
                action={
                  <button
                    type="button"
                    onClick={() => setLogoutFeedback(null)}
                    className="inline-flex min-h-[32px] items-center rounded-[8px] border border-[var(--sf-border-control)] bg-white px-3 text-xs font-bold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
                  >
                    {locale === "ar" ? "إغلاق" : "Dismiss"}
                  </button>
                }
              />
            </div>
          ) : null}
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
