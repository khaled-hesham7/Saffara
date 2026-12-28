"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { twMerge } from "tailwind-merge";
import { CheckIcon, ChevronDownIcon } from "@/components/suffara";
import {
  LOCALES,
  LOCALE_METADATA,
  type Locale,
} from "@/i18n/config";
import { switchLocaleHref } from "@/i18n/routing";

interface LocaleSwitcherProps {
  currentLocale: Locale;
  label: string;
  className?: string;
}

function subscribeHash(onStoreChange: () => void) {
  window.addEventListener("hashchange", onStoreChange);
  return () => {
    window.removeEventListener("hashchange", onStoreChange);
  };
}

function getHashSnapshot(): string {
  return window.location.hash;
}

function getServerHashSnapshot(): string {
  return "";
}

/** Crisp inline SVG flags so they render identically on Windows, macOS, Android, and iOS. */
export function LocaleFlag({
  locale,
  className,
}: {
  locale: Locale;
  className?: string;
}) {
  if (locale === "ar") {
    return (
      <svg
        viewBox="0 0 24 16"
        aria-hidden="true"
        className={twMerge(
          "h-[15px] w-[22px] shrink-0 rounded-[3px] ring-1 ring-black/15",
          className
        )}
      >
        <rect width="24" height="5.34" y="0" fill="#CE1126" />
        <rect width="24" height="5.34" y="5.33" fill="#FFFFFF" />
        <rect width="24" height="5.34" y="10.67" fill="#000000" />
        {/* Simplified Eagle of Saladin mark */}
        <path
          d="M12 6.05l.55 1.1.95-.2-.45 1.05.65.55-.85.35.15.95-1-.45-1 .45.15-.95-.85-.35.65-.55-.45-1.05.95.2z"
          fill="#C09300"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 16"
      aria-hidden="true"
      className={twMerge(
        "h-[15px] w-[22px] shrink-0 rounded-[3px] ring-1 ring-black/15",
        className
      )}
    >
      <rect width="24" height="16" fill="#012169" />
      <path d="M0 0l24 16M24 0L0 16" stroke="#FFFFFF" strokeWidth="3.2" />
      <path d="M0 0l24 16M24 0L0 16" stroke="#C8102E" strokeWidth="1.6" />
      <path d="M12 0v16M0 8h24" stroke="#FFFFFF" strokeWidth="5.2" />
      <path d="M12 0v16M0 8h24" stroke="#C8102E" strokeWidth="3" />
    </svg>
  );
}

export function LocaleSwitcher({
  currentLocale,
  label,
  className,
}: LocaleSwitcherProps) {
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();
  const hash = useSyncExternalStore(
    subscribeHash,
    getHashSnapshot,
    getServerHashSnapshot
  );
  const queryString = searchParams.toString();

  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuId = useId();

  const currentMeta = LOCALE_METADATA[currentLocale];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        e.target instanceof Node &&
        !containerRef.current.contains(e.target)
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

  return (
    <div
      ref={containerRef}
      className="relative inline-flex shrink-0"
      onBlur={(e) => {
        if (!containerRef.current?.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-label={`${label}: ${currentMeta.nativeName}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((prev) => !prev)}
        className={twMerge(
          "sf-touch-target inline-flex items-center justify-center gap-1.5 rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-2.5 text-sm font-semibold text-[var(--sf-text)] whitespace-nowrap transition-colors duration-[var(--sf-duration-hover)] hover:bg-[var(--sf-surface-selected)]",
          className
        )}
      >
        <LocaleFlag locale={currentLocale} />
        <span className="hidden sm:inline">{currentMeta.nativeName}</span>
        <span className="inline sm:hidden">{currentLocale === "ar" ? "AR" : "EN"}</span>
        <ChevronDownIcon
          className={twMerge(
            "h-3.5 w-3.5 shrink-0 opacity-80 transition-transform duration-150",
            open ? "rotate-180" : ""
          )}
        />
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className="absolute end-0 top-[calc(100%+0.5rem)] z-50 min-w-[11rem] overflow-hidden rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-white p-1.5 text-[var(--sf-text)]"
          style={{ boxShadow: "0 20px 50px rgba(6, 35, 32, 0.22)" }}
        >
          {LOCALES.map((loc) => {
            const meta = LOCALE_METADATA[loc];
            const isSelected = loc === currentLocale;
            const href = switchLocaleHref(pathname, loc, queryString, hash);

            return (
              <Link
                key={loc}
                href={href}
                role="menuitemradio"
                aria-checked={isSelected}
                hrefLang={meta.code}
                lang={meta.code}
                dir={meta.dir}
                onClick={() => setOpen(false)}
                className={twMerge(
                  "flex min-h-[42px] w-full items-center justify-between gap-3 rounded-[var(--sf-radius-control)] px-3 py-2 text-sm transition-colors",
                  isSelected
                    ? "bg-[var(--sf-surface-selected)] font-bold text-[var(--sf-action)]"
                    : "font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-canvas)]"
                )}
              >
                <span className="inline-flex items-center gap-2.5">
                  <LocaleFlag locale={loc} />
                  <span>{meta.nativeName}</span>
                </span>
                {isSelected ? (
                  <CheckIcon className="h-4 w-4 shrink-0 text-[var(--sf-action)]" />
                ) : null}
              </Link>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
