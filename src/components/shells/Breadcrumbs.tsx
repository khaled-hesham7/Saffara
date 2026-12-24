import Link from "next/link";
import { twMerge } from "tailwind-merge";
import { ChevronEndIcon } from "./ShellIcons";
import type { BreadcrumbItem } from "./shell-types";

export function Breadcrumbs({
  label,
  items,
  className,
}: {
  label: string;
  items: readonly BreadcrumbItem[];
  className?: string;
}) {
  if (items.length === 0) {
    return null;
  }

  return (
    <nav aria-label={label} className={twMerge("min-w-0", className)}>
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs sm:text-[13px] lg:text-sm">
        {items.map((item, idx) => {
          const isLast = idx === items.length - 1;
          return (
            <li key={`${item.label}-${idx}`} className="inline-flex min-w-0 items-center gap-1.5">
              {idx > 0 ? (
                <ChevronEndIcon className="h-3.5 w-3.5 shrink-0 text-[var(--sf-text-secondary)]" />
              ) : null}
              {isLast ? (
                <span
                  aria-current="page"
                  className="truncate font-semibold text-[var(--sf-text)]"
                >
                  {item.label}
                </span>
              ) : item.onClick ? (
                <button
                  type="button"
                  onClick={item.onClick}
                  className="truncate rounded-[var(--sf-radius-xs)] text-[var(--sf-text-secondary)] underline-offset-4 hover:text-[var(--sf-action)] hover:underline"
                >
                  {item.label}
                </button>
              ) : item.href ? (
                <Link
                  href={item.href}
                  className="truncate text-[var(--sf-text-secondary)] underline-offset-4 hover:text-[var(--sf-action)] hover:underline"
                >
                  {item.label}
                </Link>
              ) : (
                <span className="truncate text-[var(--sf-text-secondary)]">
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
