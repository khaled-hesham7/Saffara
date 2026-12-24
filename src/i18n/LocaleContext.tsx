"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Locale } from "./config";

export interface NotFoundCopy {
  readonly title: string;
  readonly body: string;
  readonly backHome: string;
}

interface LocaleContextValue {
  readonly locale: Locale;
  readonly notFound: NotFoundCopy;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({
  locale,
  notFound,
  children,
}: {
  locale: Locale;
  notFound: NotFoundCopy;
  children: ReactNode;
}) {
  return (
    <LocaleContext.Provider value={{ locale, notFound }}>
      {children}
    </LocaleContext.Provider>
  );
}

export function useLocaleContext(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error("useLocaleContext must be used inside LocaleProvider");
  }
  return ctx;
}
