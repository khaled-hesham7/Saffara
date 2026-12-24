"use client";

import Link from "next/link";
import { useState, type ComponentProps, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { CheckIcon, CopyIcon } from "./Icons";

export interface TextLinkProps extends ComponentProps<typeof Link> {
  children: ReactNode;
  className?: string;
}

export function TextLink({ children, className, ...rest }: TextLinkProps) {
  return (
    <Link
      className={twMerge(
        "inline-flex min-h-[24px] items-center gap-1.5 font-semibold text-[var(--sf-action)] underline decoration-1 underline-offset-4 transition-colors duration-[var(--sf-duration-hover)] hover:text-[var(--sf-action-hover)] hover:decoration-2",
        className
      )}
      {...rest}
    >
      {children}
    </Link>
  );
}

export interface CopyControlProps {
  value: string;
  label: string;
  copiedLabel: string;
  failedLabel: string;
  displayValue?: string;
  isolateValue?: boolean;
  className?: string;
}

export function CopyControl({
  value,
  label,
  copiedLabel,
  failedLabel,
  displayValue,
  isolateValue = true,
  className,
}: CopyControlProps) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  const handleCopy = async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        setStatus("copied");
        return;
      }
      setStatus("failed");
    } catch {
      setStatus("failed");
    }
  };

  const buttonText =
    status === "copied" ? copiedLabel : status === "failed" ? failedLabel : label;

  return (
    <span className={twMerge("inline-flex flex-wrap items-center gap-2", className)}>
      {displayValue ? (
        <span
          className={twMerge(
            "font-semibold text-[var(--sf-text)] sf-tabular",
            isolateValue && "sf-bidi-isolate"
          )}
        >
          {displayValue}
        </span>
      ) : null}
      <button
        type="button"
        onClick={handleCopy}
        className="sf-touch-target inline-flex items-center justify-center gap-1.5 rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-3 text-sm font-semibold text-[var(--sf-text)] transition-colors duration-[var(--sf-duration-hover)] hover:bg-[var(--sf-surface-selected)]"
      >
        {status === "copied" ? (
          <CheckIcon className="h-4 w-4 text-[var(--sf-success)]" />
        ) : (
          <CopyIcon className="h-4 w-4" />
        )}
        <span>{buttonText}</span>
      </button>
      <span className="sr-only" aria-live="polite" role="status">
        {status === "copied"
          ? copiedLabel
          : status === "failed"
          ? failedLabel
          : ""}
      </span>
    </span>
  );
}
