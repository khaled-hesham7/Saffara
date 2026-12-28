"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { twMerge } from "tailwind-merge";
import { logoutAction } from "@/actions/auth/logout-action";
import { ChevronDownIcon } from "@/components/suffara";
import type { PublicNavigationConfig } from "../../config/navigation";
import { LogOutNavIcon, UserNavIcon } from "./icons";

export interface PlayerAccountMenuProps {
  nav: PublicNavigationConfig;
  userName?: string | null;
  onDarkSurface: boolean;
}

function getInitials(name: string | null | undefined): string {
  const cleaned = name?.trim() ?? "";
  if (!cleaned) return "";
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 1).toUpperCase();
  }
  return `${parts[0].slice(0, 1)}${parts[1].slice(0, 1)}`.toUpperCase();
}

/**
 * Authenticated player account dropdown (replaces Sign in / Create account).
 * Wired directly to the real `logoutAction` Server Action + BroadcastChannel sync.
 * Shows zero fake notifications or unimplemented destinations.
 */
export function PlayerAccountMenu({
  nav,
  userName,
  onDarkSurface,
}: PlayerAccountMenuProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuId = useId();
  const initials = getInitials(userName);
  const displayName = userName?.trim() || nav.accountItem.label;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        rootRef.current &&
        e.target instanceof Node &&
        !rootRef.current.contains(e.target)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      const result = await logoutAction();
      if (result.localCleared && typeof BroadcastChannel !== "undefined") {
        const ch = new BroadcastChannel("suffara_auth_events");
        ch.postMessage({ type: "signed_out" });
        ch.close();
      }
      setOpen(false);
      router.refresh();
    } finally {
      setIsLoggingOut(false);
    }
  };

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(e) => {
        if (!rootRef.current?.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        aria-haspopup="true"
        onClick={() => setOpen((prev) => !prev)}
        className={twMerge(
          "inline-flex min-h-[40px] max-w-[11rem] items-center gap-2 rounded-full border px-1.5 pe-2.5 text-[13px] font-bold transition-colors",
          onDarkSurface
            ? "border-white/25 bg-white/10 text-white hover:bg-white/18 focus-visible:outline-white"
            : "border-[var(--sf-divider)] bg-[var(--sf-surface-selected)]/70 text-[var(--sf-text)] hover:border-[var(--sf-action)]/40 hover:bg-[var(--sf-surface-selected)]"
        )}
      >
        <span
          aria-hidden="true"
          className={twMerge(
            "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold",
            onDarkSurface
              ? "bg-[#CBFA53] text-[#062320]"
              : "bg-[#062320] text-[#CBFA53]"
          )}
        >
          {initials || <UserNavIcon className="h-3.5 w-3.5" />}
        </span>
        <span className="truncate">{displayName}</span>
        <ChevronDownIcon
          className={twMerge(
            "h-3.5 w-3.5 shrink-0 transition-transform duration-150 motion-reduce:transition-none",
            open ? "rotate-180" : ""
          )}
        />
      </button>

      {open ? (
        <div
          id={menuId}
          className="absolute end-0 top-[calc(100%+0.625rem)] z-50 w-[13.5rem] overflow-hidden rounded-[14px] border border-[var(--sf-divider)] bg-white p-1.5 text-[var(--sf-text)]"
          style={{ boxShadow: "0 20px 48px rgba(6, 35, 32, 0.16)" }}
        >
          {userName?.trim() ? (
            <div className="border-b border-[var(--sf-divider)] px-3 py-2">
              <p className="truncate text-xs font-extrabold text-[var(--sf-text)]">
                <bdi dir="auto">{userName.trim()}</bdi>
              </p>
            </div>
          ) : null}

          <div className="space-y-0.5 pt-1">
            <Link
              href={nav.accountItem.href}
              onClick={() => setOpen(false)}
              className="flex min-h-[40px] items-center gap-2.5 rounded-[10px] px-3 text-[13px] font-semibold text-[var(--sf-text)] transition-colors hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-action)]"
            >
              <UserNavIcon className="h-4 w-4 shrink-0 text-[var(--sf-action)]" />
              <span>{nav.accountItem.label}</span>
            </Link>

            <button
              type="button"
              disabled={isLoggingOut}
              onClick={() => void handleLogout()}
              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-[10px] px-3 text-start text-[13px] font-semibold text-[var(--sf-danger)] transition-colors hover:bg-[#FEF2F4] disabled:opacity-60"
            >
              <LogOutNavIcon className="h-4 w-4 shrink-0" />
              <span>{isLoggingOut ? nav.signingOutLabel : nav.signOutLabel}</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
