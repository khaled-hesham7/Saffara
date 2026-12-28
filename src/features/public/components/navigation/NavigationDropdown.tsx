"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { twMerge } from "tailwind-merge";
import { ChevronDownIcon } from "@/components/suffara";
import type { NavItemConfig, PublicRouteKey } from "../../config/navigation";
import { renderNavIcon } from "./icons";

export interface NavigationDropdownProps {
  label: string;
  items: readonly NavItemConfig[];
  footerLink?: NavItemConfig;
  activeRoute: PublicRouteKey;
  onDarkSurface: boolean;
  align?: "start" | "end";
}

/**
 * Accessible Floodlights dropdown menu for desktop navigation:
 * - Crisp SVG icons & optional short descriptions.
 * - Full keyboard navigation (ArrowDown/Up, Home, End, Escape with focus return).
 * - Outside click & focus-leave dismissal.
 * - Respects prefers-reduced-motion.
 */
export function NavigationDropdown({
  label,
  items,
  footerLink,
  activeRoute,
  onDarkSurface,
  align = "start",
}: NavigationDropdownProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuId = useId();

  const hasActiveChild = items.some(
    (item) => item.activeMatch && item.activeMatch === activeRoute
  );

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        rootRef.current &&
        e.target instanceof Node &&
        !rootRef.current.contains(e.target)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const links = Array.from(
      rootRef.current?.querySelectorAll<HTMLAnchorElement>(`#${CSS.escape(menuId)} a[href]`) ?? []
    );
    if (links.length === 0) return;
    const idx = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      links[(idx + 1 + links.length) % links.length].focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      links[(idx - 1 + links.length) % links.length].focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      links[0].focus();
    } else if (e.key === "End") {
      e.preventDefault();
      links[links.length - 1].focus();
    }
  };

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(e) => {
        if (!rootRef.current?.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        aria-haspopup="true"
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
            requestAnimationFrame(() => {
              const first = rootRef.current?.querySelector<HTMLAnchorElement>(
                `#${CSS.escape(menuId)} a[href]`
              );
              first?.focus();
            });
          }
        }}
        className={twMerge(
          "relative inline-flex min-h-[40px] items-center gap-1 whitespace-nowrap rounded-[10px] px-2.5 text-[13px] font-semibold transition-colors duration-150 xl:px-3 xl:text-[13.5px]",
          onDarkSurface
            ? open || hasActiveChild
              ? "bg-white/12 text-white focus-visible:outline-white"
              : "text-white/90 hover:bg-white/10 hover:text-white focus-visible:outline-white"
            : open || hasActiveChild
            ? "bg-[var(--sf-surface-selected)] font-bold text-[var(--sf-action)]"
            : "text-[var(--sf-text-secondary)] hover:bg-[var(--sf-surface-selected)] hover:text-[var(--sf-text)]"
        )}
      >
        <span>{label}</span>
        <ChevronDownIcon
          className={twMerge(
            "h-3.5 w-3.5 shrink-0 transition-transform duration-150 motion-reduce:transition-none",
            open ? "rotate-180" : ""
          )}
        />
        {hasActiveChild ? (
          <span
            aria-hidden="true"
            className={twMerge(
              "pointer-events-none absolute inset-x-2.5 bottom-1 h-[2px] rounded-full",
              onDarkSurface ? "bg-[#CBFA53]" : "bg-[var(--sf-action)]"
            )}
          />
        ) : null}
      </button>

      {open ? (
        <div
          id={menuId}
          onKeyDown={handleMenuKeyDown}
          className={twMerge(
            "absolute top-[calc(100%+0.625rem)] z-50 w-[16.5rem] overflow-hidden rounded-[14px] border border-[var(--sf-divider)] bg-white p-1.5 text-[var(--sf-text)] transition-opacity duration-150 motion-reduce:transition-none",
            align === "end" ? "end-0" : "start-0"
          )}
          style={{ boxShadow: "0 20px 48px rgba(6, 35, 32, 0.16)" }}
        >
          <ul className="space-y-0.5">
            {items.map((item) => {
              const isActive = Boolean(item.activeMatch && item.activeMatch === activeRoute);
              return (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => setOpen(false)}
                    className={twMerge(
                      "group flex items-center gap-3 rounded-[10px] px-3 py-2.5 transition-colors",
                      isActive
                        ? "bg-[var(--sf-surface-selected)] text-[var(--sf-action)]"
                        : "text-[var(--sf-text)] hover:bg-[var(--sf-canvas)]"
                    )}
                  >
                    {item.icon ? (
                      <span
                        className={twMerge(
                          "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] transition-colors",
                          isActive
                            ? "bg-[#062320] text-[#CBFA53]"
                            : "bg-[var(--sf-surface-selected)] text-[var(--sf-action)] group-hover:bg-[#062320] group-hover:text-[#CBFA53]"
                        )}
                      >
                        {renderNavIcon(item.icon, "h-4 w-4")}
                      </span>
                    ) : null}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-bold">
                        {item.label}
                      </span>
                      {item.description ? (
                        <span className="mt-0.5 block text-[11.5px] leading-snug text-[var(--sf-text-secondary)]">
                          {item.description}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>

          {footerLink ? (
            <>
              <div className="my-1.5 border-t border-[var(--sf-divider)]" />
              <Link
                href={footerLink.href}
                onClick={() => setOpen(false)}
                className="flex min-h-[38px] items-center justify-between rounded-[10px] px-3 py-1.5 text-xs font-bold text-[var(--sf-action)] transition-colors hover:bg-[var(--sf-surface-selected)]"
              >
                <span>{footerLink.label}</span>
                <span aria-hidden="true" className="rtl:rotate-180">
                  →
                </span>
              </Link>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
