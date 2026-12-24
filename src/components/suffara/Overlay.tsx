"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { twMerge } from "tailwind-merge";
import { Button } from "./Button";
import { CloseIcon } from "./Icons";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  ).filter(
    (el) =>
      !el.hasAttribute("hidden") &&
      el.getAttribute("aria-hidden") !== "true" &&
      !el.closest("[hidden], [inert]")
  );
}

function useModalBehavior({
  isOpen,
  onClose,
  containerRef,
  initialFocusRef,
  closeOnEscape = true,
}: {
  isOpen: boolean;
  onClose: () => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  closeOnEscape?: boolean;
}) {
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = window.setTimeout(() => {
      if (initialFocusRef?.current) {
        initialFocusRef.current.focus();
        return;
      }
      const container = containerRef.current;
      if (!container) {
        return;
      }
      const focusables = getFocusableElements(container);
      if (focusables.length > 0) {
        focusables[0].focus();
      } else {
        container.focus();
      }
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && closeOnEscape) {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const container = containerRef.current;
      if (!container) {
        return;
      }
      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || !container.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !container.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
      if (
        previousFocusRef.current &&
        document.contains(previousFocusRef.current)
      ) {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen, onClose, containerRef, initialFocusRef, closeOnEscape]);
}

export interface SheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  description?: string;
  footer?: ReactNode;
  children: ReactNode;
  side?: "end" | "center";
  className?: string;
}

export function Sheet({
  isOpen,
  onClose,
  title,
  closeLabel,
  description,
  footer,
  children,
  side = "end",
  className,
}: SheetProps) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);

  useModalBehavior({ isOpen, onClose, containerRef: dialogRef });

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className={twMerge(
        "fixed inset-0 z-[var(--sf-z-scrim)] flex",
        side === "center"
          ? "items-center justify-center p-4"
          : "items-stretch justify-end"
      )}
    >
      {/* Flat Pitch-950 scrim (44%), zero blur per Floodlights spec */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-[var(--sf-scrim)]"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={twMerge(
          "relative z-[var(--sf-z-modal)] flex max-h-full flex-col border border-[var(--sf-divider)] bg-[var(--sf-surface)] text-[var(--sf-text)]",
          side === "center"
            ? "w-full max-w-[30rem] rounded-[var(--sf-radius-panel)]"
            : "w-full max-w-[26rem] border-s",
          className
        )}
        style={{ boxShadow: "var(--sf-shadow-modal)" }}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--sf-divider)] px-5 py-4">
          <div className="min-w-0 space-y-1">
            <h2 id={titleId} className="text-lg font-semibold text-[var(--sf-text)]">
              {title}
            </h2>
            {description ? (
              <p id={descId} className="text-xs leading-[1.6] text-[var(--sf-text-secondary)]">
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="sf-touch-target inline-flex shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {children}
        </div>

        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-5 py-3.5">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export interface ConfirmDialogProps {
  isOpen: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  title: string;
  itemName: string;
  effectDescription: string;
  cancelLabel: string;
  confirmLabel: string;
  destructive?: boolean;
  isPending?: boolean;
  pendingLabel?: string;
}

/**
 * Confirmation dialog that starts focus on the safe Cancel choice when destructive,
 * prevents duplicate commitments while pending, and restores focus on close.
 */
export function ConfirmDialog({
  isOpen,
  onCancel,
  onConfirm,
  title,
  itemName,
  effectDescription,
  cancelLabel,
  confirmLabel,
  destructive = false,
  isPending = false,
  pendingLabel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);

  useModalBehavior({
    isOpen,
    onClose: onCancel,
    containerRef: dialogRef,
    initialFocusRef: cancelBtnRef,
    closeOnEscape: !isPending,
  });

  if (!isOpen) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-[var(--sf-z-scrim)] flex items-center justify-center p-4">
      <div
        aria-hidden="true"
        onClick={isPending ? undefined : onCancel}
        className="fixed inset-0 bg-[var(--sf-scrim)]"
      />
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        className="relative z-[var(--sf-z-modal)] w-full max-w-[28rem] rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-5 text-[var(--sf-text)]"
        style={{ boxShadow: "var(--sf-shadow-modal)" }}
      >
        <div className="space-y-3">
          <h2 id={titleId} className="text-lg font-semibold text-[var(--sf-text)]">
            {title}
          </h2>
          <p className="rounded-[var(--sf-radius-xs)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-3 py-2 text-sm font-semibold text-[var(--sf-text)]">
            {itemName}
          </p>
          <p
            id={descId}
            className="text-sm leading-[1.6] text-[var(--sf-text-secondary)]"
          >
            {effectDescription}
          </p>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <button
            ref={cancelBtnRef}
            type="button"
            disabled={isPending}
            onClick={onCancel}
            className="sf-touch-target inline-flex items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-4 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {cancelLabel}
          </button>
          <Button
            variant={destructive ? "destructive" : "primary"}
            isPending={isPending}
            pendingLabel={pendingLabel}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
