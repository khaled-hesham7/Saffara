"use client";

import type { ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { Button } from "./Button";
import {
  AlertTriangleIcon,
  CheckIcon,
  CloseIcon,
  InfoIcon,
  SpinnerIcon,
} from "./Icons";

export type AlertTone = "info" | "success" | "warning" | "danger";

const ALERT_TONE_STYLES: Record<
  AlertTone,
  { border: string; iconColor: string; icon: ReactNode; role: "status" | "alert" }
> = {
  info: {
    border: "border-s-[var(--sf-info)]",
    iconColor: "text-[var(--sf-info)]",
    icon: <InfoIcon className="h-5 w-5 shrink-0" />,
    role: "status",
  },
  success: {
    border: "border-s-[var(--sf-success)]",
    iconColor: "text-[var(--sf-success)]",
    icon: <CheckIcon className="h-5 w-5 shrink-0" />,
    role: "status",
  },
  warning: {
    border: "border-s-[var(--sf-warning)]",
    iconColor: "text-[var(--sf-warning)]",
    icon: <AlertTriangleIcon className="h-5 w-5 shrink-0" />,
    role: "status",
  },
  danger: {
    border: "border-s-[var(--sf-danger)]",
    iconColor: "text-[var(--sf-danger)]",
    icon: <AlertTriangleIcon className="h-5 w-5 shrink-0" />,
    role: "alert",
  },
};

export interface InlineAlertProps {
  tone: AlertTone;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function InlineAlert({
  tone,
  title,
  description,
  action,
  className,
}: InlineAlertProps) {
  const style = ALERT_TONE_STYLES[tone];

  return (
    <div
      role={style.role}
      className={twMerge(
        "flex items-start gap-3 rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] border-s-4 bg-[var(--sf-surface)] p-4",
        style.border,
        className
      )}
    >
      <span className={twMerge("mt-0.5", style.iconColor)} aria-hidden="true">
        {style.icon}
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm font-semibold text-[var(--sf-text)]">{title}</p>
        {description ? (
          <p className="text-sm leading-[1.6] text-[var(--sf-text-secondary)]">
            {description}
          </p>
        ) : null}
        {action ? <div className="pt-2">{action}</div> : null}
      </div>
    </div>
  );
}

export interface ToastNoticeProps {
  tone: AlertTone;
  message: string;
  dismissLabel: string;
  onDismiss: () => void;
  className?: string;
}

/**
 * Nonblocking polite live-region notice. Never place the only recovery action
 * inside a disappearing toast — keep a persistent inline equivalent.
 */
export function ToastNotice({
  tone,
  message,
  dismissLabel,
  onDismiss,
  className,
}: ToastNoticeProps) {
  const style = ALERT_TONE_STYLES[tone];

  return (
    <div
      role="status"
      aria-live="polite"
      className={twMerge(
        "flex items-center justify-between gap-3 rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] border-s-4 bg-[var(--sf-surface)] px-4 py-3 text-[var(--sf-text)]",
        style.border,
        className
      )}
      style={{ boxShadow: "var(--sf-shadow-menu)" }}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <span className={style.iconColor} aria-hidden="true">
          {style.icon}
        </span>
        <span className="text-sm font-medium">{message}</span>
      </span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={dismissLabel}
        className="sf-touch-target inline-flex shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] text-[var(--sf-text-secondary)] hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-text)]"
      >
        <CloseIcon className="h-4 w-4" />
      </button>
    </div>
  );
}

export function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={twMerge(
        "animate-pulse motion-reduce:animate-none rounded-[var(--sf-radius-xs)] bg-[var(--sf-neutral-200)]",
        className
      )}
    />
  );
}

export function LoadingRegion({
  label,
  children,
  className,
}: {
  label: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      aria-busy="true"
      role="status"
      className={twMerge(
        "flex flex-col gap-3 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-5",
        className
      )}
    >
      <span className="inline-flex items-center gap-2 text-sm font-medium text-[var(--sf-text-secondary)]">
        <SpinnerIcon className="h-4 w-4 text-[var(--sf-action)]" />
        <span>{label}</span>
      </span>
      {children ?? (
        <div className="space-y-2.5">
          <SkeletonBlock className="h-5 w-2/5" />
          <SkeletonBlock className="h-10 w-full" />
          <SkeletonBlock className="h-10 w-4/5" />
        </div>
      )}
    </div>
  );
}

export interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: ReactNode;
  className?: string;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={twMerge(
        "flex flex-col items-start gap-3 rounded-[var(--sf-radius-panel)] border border-dashed border-[var(--sf-border-control)] bg-[var(--sf-surface)] p-6",
        className
      )}
    >
      {icon ? (
        <span className="text-[var(--sf-text-secondary)]" aria-hidden="true">
          {icon}
        </span>
      ) : null}
      <div className="space-y-1">
        <h3 className="text-base font-semibold text-[var(--sf-text)]">{title}</h3>
        <p className="max-w-[56ch] text-sm leading-[1.6] text-[var(--sf-text-secondary)]">
          {description}
        </p>
      </div>
      {actionLabel && onAction ? (
        <Button variant="outline" onClick={onAction}>
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}

export interface ErrorStateProps {
  title: string;
  description: string;
  retryLabel: string;
  onRetry: () => void;
  className?: string;
}

export function ErrorState({
  title,
  description,
  retryLabel,
  onRetry,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={twMerge(
        "flex flex-col items-start gap-3 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] border-s-4 border-s-[var(--sf-danger)] bg-[var(--sf-surface)] p-6",
        className
      )}
    >
      <span className="inline-flex items-center gap-2 text-base font-semibold text-[var(--sf-danger)]">
        <AlertTriangleIcon className="h-5 w-5 shrink-0" />
        <span>{title}</span>
      </span>
      <p className="max-w-[56ch] text-sm leading-[1.6] text-[var(--sf-text-secondary)]">
        {description}
      </p>
      <Button variant="outline" onClick={onRetry}>
        {retryLabel}
      </Button>
    </div>
  );
}
