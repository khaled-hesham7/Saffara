"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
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
  ).filter((el) => {
    if (
      el.hasAttribute("hidden") ||
      el.getAttribute("aria-hidden") === "true" ||
      el.hasAttribute("inert") ||
      el.closest("[hidden], [aria-hidden='true'], [inert]")
    ) {
      return false;
    }
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") {
      return false;
    }
    return true;
  });
}

function useModalBehavior({
  isOpen,
  portalRoot,
  onClose,
  containerRef,
  initialFocusRef,
  closeOnEscape = true,
}: {
  isOpen: boolean;
  portalRoot: HTMLElement | null;
  onClose: () => void;
  containerRef: React.RefObject<HTMLDivElement | null>;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  closeOnEscape?: boolean;
}) {
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const closeOnEscapeRef = useRef(closeOnEscape);

  useEffect(() => {
    onCloseRef.current = onClose;
    closeOnEscapeRef.current = closeOnEscape;
  });

  useEffect(() => {
    if (!isOpen || !portalRoot) {
      return;
    }

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    // Move focus into the dialog synchronously BEFORE marking background
    // siblings aria-hidden/inert so browsers never warn about hiding focus.
    const moveFocusIntoDialog = () => {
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
    };
    moveFocusIntoDialog();

    // Mark all sibling elements of document.body inert so background content
    // cannot be focused, clicked, or announced while the modal is open.
    const savedInertStates: Array<{
      element: HTMLElement;
      hadInert: boolean;
      ariaHidden: string | null;
    }> = [];

    for (const child of Array.from(document.body.children)) {
      if (child === portalRoot || !(child instanceof HTMLElement)) {
        continue;
      }
      savedInertStates.push({
        element: child,
        hadInert: child.hasAttribute("inert"),
        ariaHidden: child.getAttribute("aria-hidden"),
      });
      child.setAttribute("inert", "");
      child.setAttribute("aria-hidden", "true");
    }

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = window.setTimeout(() => {
      const container = containerRef.current;
      if (container && !container.contains(document.activeElement)) {
        moveFocusIntoDialog();
      }
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (closeOnEscapeRef.current) {
          event.preventDefault();
          onCloseRef.current();
        }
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

      // Restore background inert/aria-hidden states exactly as they were.
      for (const saved of savedInertStates) {
        if (!saved.hadInert) {
          saved.element.removeAttribute("inert");
        }
        if (saved.ariaHidden === null) {
          saved.element.removeAttribute("aria-hidden");
        } else {
          saved.element.setAttribute("aria-hidden", saved.ariaHidden);
        }
      }

      if (
        previousFocusRef.current &&
        document.contains(previousFocusRef.current)
      ) {
        previousFocusRef.current.focus();
      }
    };
    // Intentionally excludes onClose & closeOnEscape (read via refs) so parent
    // re-renders never reset or steal focus while the dialog is open.
  }, [isOpen, portalRoot, containerRef, initialFocusRef]);
}

function usePortalHost(isOpen: boolean): HTMLElement | null {
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const el = document.createElement("div");
    el.setAttribute("data-sf-portal", "overlay");
    document.body.appendChild(el);
    // Defer state update via microtask? Actually useRef + direct creation avoids effect setState lint.
    queueMicrotask(() => setHost(el));
    return () => {
      setHost(null);
      if (el.parentNode) {
        el.parentNode.removeChild(el);
      }
    };
  }, [isOpen]);

  return isOpen ? host : null;
}

export interface SheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  description?: string;
  footer?: ReactNode;
  children: ReactNode;
  side?: "start" | "end" | "center";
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
  const portalHost = usePortalHost(isOpen);

  useModalBehavior({
    isOpen,
    portalRoot: portalHost,
    onClose,
    containerRef: dialogRef,
  });

  if (!isOpen || !portalHost) {
    return null;
  }

  return createPortal(
    <div
      className={twMerge(
        "fixed inset-0 z-[var(--sf-z-scrim)] flex",
        side === "center"
          ? "items-center justify-center p-4"
          : side === "start"
          ? "items-stretch justify-start"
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
            : side === "start"
            ? "w-full max-w-[20rem] border-e"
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
    </div>,
    portalHost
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
  children?: ReactNode;
}

/**
 * Confirmation dialog that marks background inert, starts focus on the safe Cancel
 * choice when destructive, blocks Escape/Cancel/duplicate Confirm while pending,
 * and restores focus + background state on dismissal.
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
  children,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const portalHost = usePortalHost(isOpen);

  useModalBehavior({
    isOpen,
    portalRoot: portalHost,
    onClose: onCancel,
    containerRef: dialogRef,
    initialFocusRef: cancelBtnRef,
    closeOnEscape: !isPending,
  });

  if (!isOpen || !portalHost) {
    return null;
  }

  return createPortal(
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
          {children}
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
            onClick={() => {
              if (!isPending) {
                onConfirm();
              }
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    portalHost
  );
}
