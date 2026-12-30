"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { clearGuestSelectionDraft } from "@/features/discovery/selection-draft";

/**
 * Keeps cross-tab sign-in / sign-out state synchronized on standalone auth screens
 * that intentionally render outside PublicSiteShell.
 */
export function AuthCrossTabSync() {
  const router = useRouter();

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

  return null;
}
