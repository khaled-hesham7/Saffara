"use client";

import { forwardRef, useId, type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { SpinnerIcon } from "./Icons";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "outline"
  | "quiet"
  | "destructive"
  | "accent";

export type ButtonSize = "md" | "lg";

export interface ButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "disabled"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  isPending?: boolean;
  pendingLabel?: string;
  disabled?: boolean;
  disabledReason?: string;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--sf-action)] text-[var(--sf-on-action)] border border-transparent hover:bg-[var(--sf-action-hover)] active:bg-[var(--sf-action-pressed)]",
  secondary:
    "bg-[var(--sf-call)] text-[var(--sf-on-call)] border border-transparent hover:opacity-92 active:opacity-85",
  outline:
    "bg-[var(--sf-surface)] text-[var(--sf-text)] border border-[var(--sf-border-control)] hover:bg-[var(--sf-surface-selected)] active:bg-[var(--sf-surface-selected)]",
  quiet:
    "bg-transparent text-[var(--sf-text)] border border-transparent hover:bg-[var(--sf-surface-selected)] active:bg-[var(--sf-surface-selected)]",
  destructive:
    "bg-[var(--sf-danger)] text-[var(--sf-on-danger)] border border-transparent hover:opacity-92 active:opacity-85",
  accent:
    "bg-[var(--sf-accent)] text-[var(--sf-on-accent)] border border-transparent hover:underline underline-offset-4 active:outline-2 active:outline-[var(--sf-pitch-900)] active:-outline-offset-2",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: "min-h-[44px] px-4 py-2 text-sm sm:text-base",
  lg: "min-h-[48px] px-6 py-2.5 text-base",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    type = "button",
    variant = "primary",
    size = "md",
    leadingIcon,
    trailingIcon,
    isPending = false,
    pendingLabel,
    disabled = false,
    disabledReason,
    fullWidth = false,
    className,
    onClick,
    children,
    "aria-describedby": ariaDescribedBy,
    ...rest
  },
  ref
) {
  const reasonId = useId();
  const isDisabled = disabled || isPending;
  const describedBy = [ariaDescribedBy, disabledReason ? reasonId : undefined]
    .filter(Boolean)
    .join(" ");

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (isDisabled) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onClick?.(event);
  };

  return (
    <span className={twMerge("inline-flex flex-col gap-1", fullWidth && "w-full")}>
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={isPending || undefined}
        aria-describedby={describedBy || undefined}
        onClick={handleClick}
        className={twMerge(
          "relative inline-flex items-center justify-center gap-2 rounded-[var(--sf-radius-control)] font-semibold transition-colors duration-[var(--sf-duration-hover)]",
          SIZE_CLASSES[size],
          VARIANT_CLASSES[variant],
          disabled && !isPending && "cursor-not-allowed border-dashed border-[var(--sf-border-control)] bg-[var(--sf-canvas)] text-[var(--sf-text-secondary)] shadow-none hover:bg-[var(--sf-canvas)] hover:no-underline",
          isPending && "cursor-wait",
          fullWidth && "w-full",
          className
        )}
        {...rest}
      >
        {isPending ? (
          <>
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center">
              <SpinnerIcon className="h-4 w-4" />
            </span>
            <span>{pendingLabel ?? children}</span>
          </>
        ) : (
          <>
            {leadingIcon ? (
              <span className="inline-flex shrink-0 items-center" aria-hidden="true">
                {leadingIcon}
              </span>
            ) : null}
            <span>{children}</span>
            {trailingIcon ? (
              <span className="inline-flex shrink-0 items-center" aria-hidden="true">
                {trailingIcon}
              </span>
            ) : null}
          </>
        )}
      </button>
      {disabledReason && disabled && !isPending ? (
        <span
          id={reasonId}
          className="text-xs leading-[1.5] text-[var(--sf-text-secondary)]"
        >
          {disabledReason}
        </span>
      ) : null}
    </span>
  );
});

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "disabled"> {
  label: string;
  icon: ReactNode;
  variant?: Extract<ButtonVariant, "outline" | "quiet" | "primary" | "secondary">;
  isPending?: boolean;
  disabled?: boolean;
}

export function IconButton({
  type = "button",
  label,
  icon,
  variant = "outline",
  isPending = false,
  disabled = false,
  className,
  onClick,
  ...rest
}: IconButtonProps) {
  const isDisabled = disabled || isPending;

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (isDisabled) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onClick?.(event);
  };

  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      disabled={isDisabled}
      aria-busy={isPending || undefined}
      onClick={handleClick}
      className={twMerge(
        "sf-touch-target inline-flex shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] transition-colors duration-[var(--sf-duration-hover)]",
        VARIANT_CLASSES[variant],
        disabled && !isPending && "cursor-not-allowed border-dashed border-[var(--sf-border-control)] bg-[var(--sf-canvas)] text-[var(--sf-text-secondary)]",
        isPending && "cursor-wait",
        className
      )}
      {...rest}
    >
      {isPending ? <SpinnerIcon className="h-4 w-4" /> : icon}
    </button>
  );
}
