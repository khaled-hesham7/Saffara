"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { twMerge } from "tailwind-merge";
import { CheckIcon, ChevronDownIcon } from "@/components/suffara";

export interface CustomSelectOption {
  readonly value: string;
  readonly label: string;
}

export interface CustomSelectProps {
  label: string;
  value: string;
  options: readonly CustomSelectOption[];
  onChange: (value: string) => void;
  id?: string;
  disabled?: boolean;
  className?: string;
}

interface MenuPosition {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  dir: "rtl" | "ltr";
}

/**
 * Accessible custom dropdown select rendered via document.body portal.
 * Never clips inside scrollable filter cards or mobile Sheet drawers,
 * auto-flips upward near the bottom of the viewport, and supports full
 * keyboard navigation (ArrowUp/Down, Home/End, Enter/Space, Escape, Tab).
 */
export function CustomSelect({
  label,
  value,
  options,
  onChange,
  id: providedId,
  disabled = false,
  className,
}: CustomSelectProps) {
  const autoId = useId();
  const id = providedId ?? autoId;
  const labelId = `${id}-label`;
  const listboxId = `${id}-listbox`;

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const listboxRef = useRef<HTMLUListElement | null>(null);

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.max(0, options.findIndex((o) => o.value === value))
  );
  const [pos, setPos] = useState<MenuPosition | null>(null);

  const selectedOption =
    options.find((o) => o.value === value) ?? options[0];

  const computePosition = useCallback((): MenuPosition | null => {
    const el = triggerRef.current;
    if (!el || typeof window === "undefined") return null;
    const rect = el.getBoundingClientRect();
    const gap = 6;
    const pad = 12;
    const spaceBelow = window.innerHeight - rect.bottom - gap - pad;
    const spaceAbove = rect.top - gap - pad;
    const estimated = Math.min(options.length * 42 + 12, 260);
    const openUp = spaceBelow < Math.min(estimated, 200) && spaceAbove > spaceBelow;
    const dir =
      getComputedStyle(el).direction === "rtl" ? "rtl" : "ltr";

    if (openUp) {
      return {
        bottom: window.innerHeight - rect.top + gap,
        left: Math.max(pad, Math.min(rect.left, window.innerWidth - rect.width - pad)),
        width: rect.width,
        maxHeight: Math.max(120, Math.min(260, spaceAbove)),
        dir,
      };
    }
    return {
      top: rect.bottom + gap,
      left: Math.max(pad, Math.min(rect.left, window.innerWidth - rect.width - pad)),
      width: rect.width,
      maxHeight: Math.max(120, Math.min(260, spaceBelow)),
      dir,
    };
  }, [options.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target;
      if (!(target instanceof Node)) return;
      if (triggerRef.current?.contains(target)) return;
      if (listboxRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onScroll = (e: Event) => {
      if (e.target instanceof Node && listboxRef.current?.contains(e.target)) {
        return;
      }
      setOpen(false);
    };
    const onResize = () => {
      setPos(computePosition());
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open, computePosition]);

  const commit = (opt: CustomSelectOption) => {
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const openMenu = () => {
    setActiveIndex(Math.max(0, options.findIndex((o) => o.value === value)));
    setPos(computePosition());
    setOpen(true);
  };

  const handleToggle = () => {
    if (disabled) return;
    if (open) {
      setOpen(false);
    } else {
      openMenu();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        openMenu();
      } else {
        setActiveIndex((idx) => (idx + 1) % options.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        openMenu();
      } else {
        setActiveIndex((idx) => (idx - 1 + options.length) % options.length);
      }
    } else if (e.key === "Home" && open) {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === "End" && open) {
      e.preventDefault();
      setActiveIndex(options.length - 1);
    } else if ((e.key === "Enter" || e.key === " ") && open) {
      e.preventDefault();
      const opt = options[activeIndex];
      if (opt) commit(opt);
    } else if (e.key === "Tab" && open) {
      setOpen(false);
    }
  };

  return (
    <div className={twMerge("space-y-1.5", className)}>
      <label
        id={labelId}
        htmlFor={id}
        className="block text-sm font-medium text-[var(--sf-text)]"
      >
        {label}
      </label>

      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        disabled={disabled}
        aria-labelledby={labelId}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={open ? `${listboxId}-opt-${activeIndex}` : undefined}
        onClick={handleToggle}
        onKeyDown={handleKeyDown}
        className={twMerge(
          "flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[var(--sf-radius-control)] border bg-[var(--sf-surface)] px-3.5 text-start text-sm font-semibold text-[var(--sf-text)] transition-colors",
          open
            ? "border-[var(--sf-action)] ring-2 ring-[var(--sf-action)]/15"
            : "border-[var(--sf-border-control)] hover:border-[var(--sf-action)]/70",
          disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"
        )}
      >
        <span className="min-w-0 truncate">{selectedOption?.label}</span>
        <ChevronDownIcon
          className={twMerge(
            "h-4 w-4 shrink-0 text-[var(--sf-text-secondary)] transition-transform duration-150",
            open ? "rotate-180 text-[var(--sf-action)]" : ""
          )}
        />
      </button>

      {open && pos && typeof document !== "undefined"
        ? createPortal(
            <ul
              ref={listboxRef}
              id={listboxId}
              role="listbox"
              dir={pos.dir}
              aria-labelledby={labelId}
              style={{
                position: "fixed",
                top: pos.top,
                bottom: pos.bottom,
                left: pos.left,
                width: pos.width,
                maxHeight: pos.maxHeight,
                boxShadow: "0 20px 50px rgba(6, 35, 32, 0.22)",
              }}
              className="z-[9999] overflow-y-auto overscroll-contain rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-white p-1.5 text-[var(--sf-text)] [scrollbar-width:thin]"
            >
              {options.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isActive = idx === activeIndex;
                return (
                  <li
                    key={opt.value || "__empty"}
                    id={`${listboxId}-opt-${idx}`}
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      commit(opt);
                    }}
                    className={twMerge(
                      "flex min-h-[40px] cursor-pointer items-center justify-between gap-2 rounded-[var(--sf-radius-control)] px-3 py-2 text-sm transition-colors",
                      isSelected
                        ? "bg-[var(--sf-surface-selected)] font-bold text-[var(--sf-action)]"
                        : isActive
                        ? "bg-[var(--sf-canvas)] font-semibold text-[var(--sf-text)]"
                        : "font-medium text-[var(--sf-text)]"
                    )}
                  >
                    <span className="truncate">{opt.label}</span>
                    {isSelected ? (
                      <CheckIcon className="h-4 w-4 shrink-0 text-[var(--sf-action)]" />
                    ) : null}
                  </li>
                );
              })}
            </ul>,
            document.body
          )
        : null}
    </div>
  );
}
