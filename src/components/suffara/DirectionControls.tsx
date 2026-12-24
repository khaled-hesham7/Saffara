"use client";

import type { Direction } from "@/i18n/config";
import { twMerge } from "tailwind-merge";

export interface PreviewToggleProps<T extends string> {
  legend: string;
  options: readonly { readonly value: T; readonly label: string }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

/**
 * Showcase-only toggle for inspecting isolated preview direction or token theme samples.
 * Does NOT establish a global dark-mode product setting (deferred until M04 prototype approval).
 */
export function PreviewSegmentedControl<T extends string>({
  legend,
  options,
  value,
  onChange,
  className,
}: PreviewToggleProps<T>) {
  return (
    <div
      role="group"
      aria-label={legend}
      className={twMerge(
        "inline-flex flex-wrap items-center gap-1 rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] p-1",
        className
      )}
    >
      <span className="px-2 text-xs font-semibold text-[var(--sf-text-secondary)]">
        {legend}
      </span>
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={twMerge(
              "min-h-[36px] rounded-[var(--sf-radius-xs)] px-3 text-xs font-semibold transition-colors duration-[var(--sf-duration-hover)]",
              active
                ? "bg-[var(--sf-action)] text-[var(--sf-on-action)]"
                : "text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function DirectionBadge({ dir }: { dir: Direction }) {
  return (
    <span className="sf-bidi-isolate inline-flex rounded-[var(--sf-radius-xs)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-2 py-0.5 text-xs font-semibold uppercase text-[var(--sf-text)]">
      {dir}
    </span>
  );
}
