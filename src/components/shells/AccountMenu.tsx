"use client";

import { useEffect, useId, useRef, useState } from "react";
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
  const menuId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }

    const focusFirst = window.setTimeout(() => {
      const items = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
      items?.[0]?.focus();
    }, 0);

    const handlePointerDown = (event: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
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

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusFirst);
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const initial = userName.trim().slice(0, 1) || "S";

  return (
    <div ref={wrapperRef} className={twMerge("relative", className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`${copy.accountMenuLabel}: ${userName}`}
        onClick={() => setOpen((prev) => !prev)}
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

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onAccount?.();
                triggerRef.current?.focus();
              }}
              className="flex min-h-[44px] w-full items-center gap-2.5 rounded-[var(--sf-radius-xs)] px-3 text-start text-sm font-medium text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
            >
              <UserIcon className="h-4 w-4 shrink-0 text-[var(--sf-text-secondary)]" />
              <span>{copy.myAccountLabel}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onSignOut?.();
                triggerRef.current?.focus();
              }}
              className="flex min-h-[44px] w-full items-center gap-2.5 rounded-[var(--sf-radius-xs)] px-3 text-start text-sm font-medium text-[var(--sf-danger)] hover:bg-[var(--sf-surface-selected)]"
            >
              <LogOutIcon className="h-4 w-4 shrink-0" />
              <span>{copy.signOutLabel}</span>
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
