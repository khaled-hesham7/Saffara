"use client";

import { useEffect, useId, useRef, useState } from "react";
import { twMerge } from "tailwind-merge";
import { CheckIcon, ChevronDownIcon } from "@/components/suffara";

export interface HeroSelectOption {
  readonly value: string;
  readonly label: string;
  readonly hint?: string;
}

interface CustomHeroSelectProps {
  id: string;
  name: string;
  label: string;
  value: string;
  options: readonly HeroSelectOption[];
  onChange: (value: string) => void;
  /** Opens upward on desktop bottom-anchored hero bar so the menu stays in viewport. */
  popoverPlacement?: "up" | "down" | "responsive";
}

function CustomHeroSelect({
  id,
  name,
  label,
  value,
  options,
  onChange,
  popoverPlacement = "responsive",
}: CustomHeroSelectProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.max(0, options.findIndex((o) => o.value === value))
  );
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const listboxId = useId();
  const labelId = `${id}-label`;

  const selectedOption =
    options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        e.target instanceof Node &&
        !containerRef.current.contains(e.target)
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

  const handleToggle = () => {
    setOpen((prev) => {
      if (!prev) {
        setActiveIndex(Math.max(0, options.findIndex((o) => o.value === value)));
      }
      return !prev;
    });
  };

  const commit = (opt: HeroSelectOption) => {
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) {
        setActiveIndex(Math.max(0, options.findIndex((o) => o.value === value)));
        setOpen(true);
      } else {
        setActiveIndex((idx) => (idx + 1) % options.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        setActiveIndex(Math.max(0, options.findIndex((o) => o.value === value)));
        setOpen(true);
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
      const target = options[activeIndex];
      if (target) commit(target);
    } else if (e.key === "Tab" && open) {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative min-w-0 flex-1">
      {/* Native form field keeps GET /explore submission rock-solid with or without JS */}
      <input type="hidden" name={name} value={value} />

      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-labelledby={`${labelId} ${id}-value`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={open ? `${listboxId}-opt-${activeIndex}` : undefined}
        onClick={handleToggle}
        onKeyDown={handleKeyDown}
        className={twMerge(
          "group flex min-h-[56px] w-full items-center justify-between gap-3 rounded-[var(--sf-radius-control)] px-4 py-2 text-start transition-colors",
          "hover:bg-[var(--sf-canvas)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--sf-action)]",
          open ? "bg-[var(--sf-canvas)]" : "bg-transparent"
        )}
      >
        <span className="min-w-0 flex-1">
          <span
            id={labelId}
            className="block text-[11px] font-semibold tracking-wide text-[var(--sf-text-secondary)]"
          >
            {label}
          </span>
          <span
            id={`${id}-value`}
            className="mt-0.5 block truncate text-[15px] font-bold text-[var(--sf-text)]"
          >
            {selectedOption?.label}
          </span>
        </span>
        <ChevronDownIcon
          className={twMerge(
            "h-4 w-4 shrink-0 text-[var(--sf-text-secondary)] transition-transform duration-200",
            open ? "rotate-180 text-[var(--sf-action)]" : "group-hover:text-[var(--sf-text)]"
          )}
        />
      </button>

      {open ? (
        <ul
          id={listboxId}
          role="listbox"
          aria-labelledby={labelId}
          className={twMerge(
            "absolute inset-x-0 z-40 max-h-64 overflow-y-auto rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-white p-1.5 text-[var(--sf-text)]",
            popoverPlacement === "up"
              ? "bottom-[calc(100%+0.5rem)] lg:bottom-[calc(100%+0.75rem)]"
              : popoverPlacement === "responsive"
              ? "top-[calc(100%+0.5rem)] lg:top-auto lg:bottom-[calc(100%+0.75rem)]"
              : "top-[calc(100%+0.5rem)]"
          )}
          style={{ boxShadow: "0 20px 50px rgba(6, 35, 32, 0.24)" }}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isActive = idx === activeIndex;
            return (
              <li
                key={opt.value || "__all"}
                id={`${listboxId}-opt-${idx}`}
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setActiveIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  commit(opt);
                }}
                className={twMerge(
                  "flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-[var(--sf-radius-control)] px-3.5 py-2 text-sm transition-colors",
                  isSelected
                    ? "bg-[var(--sf-surface-selected)] font-bold text-[var(--sf-action)]"
                    : isActive
                    ? "bg-[var(--sf-canvas)] font-semibold text-[var(--sf-text)]"
                    : "font-medium text-[var(--sf-text)]"
                )}
              >
                <span className="min-w-0 truncate">
                  <span className="block">{opt.label}</span>
                  {opt.hint ? (
                    <span className="block text-[11px] font-normal text-[var(--sf-text-secondary)]">
                      {opt.hint}
                    </span>
                  ) : null}
                </span>
                {isSelected ? (
                  <CheckIcon className="h-4 w-4 shrink-0 text-[var(--sf-action)]" />
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

export interface HeroSearchBarProps {
  action: string;
  ariaLabel: string;
  cityLabel: string;
  sportLabel: string;
  submitLabel: string;
  cityOptions: readonly HeroSelectOption[];
  sportOptions: readonly HeroSelectOption[];
}

/**
 * Refined elevated search pill with custom accessible dropdown selects.
 * Matches the quiet, wide bottom-anchored Floodlights landing bar while
 * submitting standard GET parameters to Explore.
 */
export function HeroSearchBar({
  action,
  ariaLabel,
  cityLabel,
  sportLabel,
  submitLabel,
  cityOptions,
  sportOptions,
}: HeroSearchBarProps) {
  const [city, setCity] = useState("");
  const [sport, setSport] = useState("");

  return (
    <form
      action={action}
      method="get"
      aria-label={ariaLabel}
      className="mx-auto flex w-full max-w-[64rem] flex-col gap-2 rounded-[1.125rem] bg-white p-2 text-[var(--sf-text)] lg:flex-row lg:items-center lg:gap-0 lg:p-2"
      style={{ boxShadow: "0 24px 60px rgba(3, 18, 16, 0.42)" }}
    >
      <CustomHeroSelect
        id="home-city"
        name="city"
        label={cityLabel}
        value={city}
        options={cityOptions}
        onChange={setCity}
        popoverPlacement="responsive"
      />

      <span
        aria-hidden="true"
        className="mx-2 hidden h-9 w-px shrink-0 bg-[var(--sf-divider)] lg:block"
      />
      <span
        aria-hidden="true"
        className="mx-3 h-px bg-[var(--sf-divider)] lg:hidden"
      />

      <CustomHeroSelect
        id="home-sport"
        name="sport_type"
        label={sportLabel}
        value={sport}
        options={sportOptions}
        onChange={setSport}
        popoverPlacement="responsive"
      />

      <button
        type="submit"
        className="inline-flex min-h-[52px] w-full shrink-0 items-center justify-center rounded-[0.875rem] bg-[var(--sf-campaign-accent)] px-8 text-[15px] font-extrabold text-[var(--sf-campaign-on-accent)] transition-all duration-150 hover:brightness-95 active:scale-[0.99] lg:ms-2 lg:min-h-[56px] lg:w-auto lg:min-w-[11rem] lg:whitespace-nowrap"
      >
        {submitLabel}
      </button>
    </form>
  );
}
