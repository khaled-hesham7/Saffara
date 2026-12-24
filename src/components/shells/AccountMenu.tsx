"use client";

import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { twMerge } from "tailwind-merge";
import { ChevronDownIcon } from "@/components/suffara";
import { LogOutIcon, NavGlyph, UserIcon } from "./ShellIcons";
import type { ShellCopy } from "./shell-copy";

export interface AccountMenuProps {
  userName: string;
  roleLabel?: string;
  workspaceLabel?: string;
  copy: ShellCopy;
  onAccount?: () => void;
  onWorkspace?: () => void;
  onSignOut?: () => void;
  className?: string;
}

export function AccountMenu({
  userName,
  roleLabel,
  workspaceLabel,
  copy,
  onAccount,
  onWorkspace,
  onSignOut,
  className,
}: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const openedByClickRef = useRef(false);
  const menuId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }

    const focusFirst = window.setTimeout(() => {
      if (openedByClickRef.current) {
        const items = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
        items?.[0]?.focus();
      }
      openedByClickRef.current = false;
    }, 0);

    const handlePointerDown = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleFocusIn = (event: globalThis.FocusEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("focusin", handleFocusIn);
    return () => {
      window.clearTimeout(focusFirst);
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("focusin", handleFocusIn);
    };
  }, [open]);

  const handleWrapperBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!open) {
      return;
    }
    const nextTarget = event.relatedTarget as Node | null;
    if (nextTarget) {
      if (!wrapperRef.current?.contains(nextTarget)) {
        setOpen(false);
      }
      return;
    }
    // Handles Tab/Shift+Tab to document.body where relatedTarget is null
    window.setTimeout(() => {
      if (wrapperRef.current && !wrapperRef.current.contains(document.activeElement)) {
        setOpen(false);
      }
    }, 0);
  };

  const handleWrapperKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!open) {
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const items = Array.from(
        menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []
      );
      if (items.length === 0) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const currentIndex = items.indexOf(document.activeElement as HTMLButtonElement);
      const delta = event.key === "ArrowDown" ? 1 : -1;
      const nextIndex =
        currentIndex === -1
          ? delta === 1
            ? 0
            : items.length - 1
          : (currentIndex + delta + items.length) % items.length;
      items[nextIndex].focus();
    }
  };

  const initial = userName.trim().slice(0, 1) || "S";

  return (
    <div
      ref={wrapperRef}
      onBlur={handleWrapperBlur}
      onKeyDown={handleWrapperKeyDown}
      className={twMerge("relative", className)}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`${copy.accountMenuLabel}: ${userName}`}
        onClick={() => {
          setOpen((prev) => {
            const next = !prev;
            openedByClickRef.current = next;
            return next;
          });
        }}
        className="sf-touch-target inline-flex max-w-[18rem] items-center gap-2 rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-2.5 text-sm font-semibold text-[var(--sf-text)] transition-colors duration-[var(--sf-duration-hover)] hover:bg-[var(--sf-surface-selected)]"
      >
        <span
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--sf-action)] text-xs font-bold text-[var(--sf-on-action)]"
          aria-hidden="true"
        >
          {initial}
        </span>
        <span className="hidden truncate sm:inline">{userName}</span>
        <ChevronDownIcon className="h-4 w-4 shrink-0 text-[var(--sf-text-secondary)]" />
      </button>

      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={copy.accountMenuLabel}
          className="absolute end-0 top-[calc(100%+6px)] z-[var(--sf-z-popover)] min-w-[14rem] rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-1.5"
          style={{ boxShadow: "var(--sf-shadow-menu)" }}
        >
          <div className="border-b border-[var(--sf-divider)] px-3 py-2">
            <p className="truncate text-sm font-semibold text-[var(--sf-text)]">
              {userName}
            </p>
            {roleLabel ? (
              <p className="text-xs text-[var(--sf-text-secondary)]">{roleLabel}</p>
            ) : null}
          </div>

          <div className="flex flex-col gap-0.5 pt-1">
            {onWorkspace ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onWorkspace();
                  triggerRef.current?.focus();
                }}
                className="flex min-h-[44px] w-full items-center gap-2.5 rounded-[var(--sf-radius-xs)] px-3 text-start text-sm font-medium text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
              >
                <NavGlyph kind="schedule" className="h-4 w-4 shrink-0 text-[var(--sf-text-secondary)]" />
                <span>{workspaceLabel ?? copy.workspaceShortcutLabel}</span>
              </button>
            ) : null}

            {onAccount ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onAccount();
                  triggerRef.current?.focus();
                }}
                className="flex min-h-[44px] w-full items-center gap-2.5 rounded-[var(--sf-radius-xs)] px-3 text-start text-sm font-medium text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
              >
                <UserIcon className="h-4 w-4 shrink-0 text-[var(--sf-text-secondary)]" />
                <span>{copy.myAccountLabel}</span>
              </button>
            ) : null}

            {onSignOut ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onSignOut();
                  triggerRef.current?.focus();
                }}
                className="flex min-h-[44px] w-full items-center gap-2.5 rounded-[var(--sf-radius-xs)] px-3 text-start text-sm font-medium text-[var(--sf-danger)] hover:bg-[var(--sf-surface-selected)]"
              >
                <LogOutIcon className="h-4 w-4 shrink-0" />
                <span>{copy.signOutLabel}</span>
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
