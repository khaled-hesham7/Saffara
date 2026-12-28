"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useSyncExternalStore } from "react";
import { twMerge } from "tailwind-merge";
import {
  LOCALE_METADATA,
  getAlternateLocale,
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
  const targetLocale = getAlternateLocale(currentLocale);
  const targetMeta = LOCALE_METADATA[targetLocale];
  const href = switchLocaleHref(pathname, targetLocale, queryString, hash);

  return (
    <Link
      href={href}
      hrefLang={targetMeta.code}
      lang={targetMeta.code}
      dir={targetMeta.dir}
      aria-label={`${label}: ${targetMeta.nativeName}`}
      className={twMerge(
        "sf-touch-target inline-flex items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-4 text-sm font-semibold text-[var(--sf-text)] transition-colors duration-[var(--sf-duration-hover)] hover:bg-[var(--sf-surface-selected)]",
        className
      )}
    >
      {targetMeta.nativeName}
    </Link>
  );
}
