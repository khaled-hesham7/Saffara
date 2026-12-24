import type { ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import {
  AlertTriangleIcon,
  CalendarIcon,
  CheckIcon,
  CloseIcon,
  InfoIcon,
  LockIcon,
  RepeatIcon,
} from "./Icons";

export type StatusTone =
  | "available"
  | "selected"
  | "booked"
  | "deposit"
  | "recurring"
  | "locked"
  | "cancelled"
  | "unknown";

interface StatusBadgeProps {
  tone: StatusTone;
  label: string;
  compact?: boolean;
  className?: string;
}

const STATUS_STYLE: Record<
  StatusTone,
  { classes: string; icon: ReactNode }
> = {
  available: {
    classes:
      "border-[var(--sf-success)] bg-[var(--sf-surface)] text-[var(--sf-success)]",
    icon: <CheckIcon className="h-3.5 w-3.5 shrink-0" />,
  },
  selected: {
    classes:
      "border-[var(--sf-action)] bg-[var(--sf-surface-selected)] text-[var(--sf-action)]",
    icon: <CheckIcon className="h-3.5 w-3.5 shrink-0" />,
  },
  booked: {
    classes:
      "border-[var(--sf-border-control)] bg-[var(--sf-canvas)] text-[var(--sf-text)]",
    icon: <CalendarIcon className="h-3.5 w-3.5 shrink-0" />,
  },
  deposit: {
    classes:
      "border-[var(--sf-warning)] bg-[var(--sf-surface)] text-[var(--sf-warning)]",
    icon: <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0" />,
  },
  recurring: {
    classes:
      "border-[var(--sf-info)] bg-[var(--sf-surface)] text-[var(--sf-info)]",
    icon: <RepeatIcon className="h-3.5 w-3.5 shrink-0" />,
  },
  locked: {
    classes:
      "border-dashed border-[var(--sf-border-control)] bg-[var(--sf-canvas)] text-[var(--sf-text-secondary)]",
    icon: <LockIcon className="h-3.5 w-3.5 shrink-0" />,
  },
  cancelled: {
    classes:
      "border-[var(--sf-danger)] bg-[var(--sf-surface)] text-[var(--sf-danger)]",
    icon: <CloseIcon className="h-3.5 w-3.5 shrink-0" />,
  },
  unknown: {
    classes:
      "border-dashed border-[var(--sf-warning)] bg-[var(--sf-canvas)] text-[var(--sf-warning)]",
    icon: <InfoIcon className="h-3.5 w-3.5 shrink-0" />,
  },
};

export function StatusBadge({
  tone,
  label,
  compact = false,
  className,
}: StatusBadgeProps) {
  const style = STATUS_STYLE[tone];
  return (
    <span
      className={twMerge(
        "inline-flex items-center gap-1.5 rounded-[var(--sf-radius-xs)] border font-semibold whitespace-nowrap",
        compact ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-xs sm:text-sm",
        style.classes,
        className
      )}
    >
      {style.icon}
      <span>{label}</span>
    </span>
  );
}
