"use client";

import Link from "next/link";
import { ChevronDownIcon } from "@/components/suffara";
import { persistActiveGuestSelection } from "@/features/discovery/selection-draft";
import type { FooterGroupConfig } from "../../config/navigation";

export interface FooterLinkGroupProps {
  group: FooterGroupConfig;
  defaultMobileOpen?: boolean;
}

/**
 * Dual-mode footer link column:
 * - Desktop (md+): crisp open vertical column with lime heading hierarchy.
 * - Mobile (< md): accessible native <details> accordion to keep footer compact and scannable.
 */
export function FooterLinkGroup({
  group,
  defaultMobileOpen = false,
}: FooterLinkGroupProps) {
  return (
    <>
      {/* Desktop column */}
      <div className="hidden space-y-3.5 md:block">
        <h2 className="text-[12.5px] font-bold tracking-normal text-[#CBFA53]">
          {group.heading}
        </h2>
        <ul className="space-y-2.5 text-[13.5px]">
          {group.items.map((item) => (
            <li key={item.id}>
              <Link
                href={item.href}
                onClick={
                  item.id === "login" || item.id === "register"
                    ? () => persistActiveGuestSelection()
                    : undefined
                }
                className="group inline-flex items-center gap-1.5 text-[#DFECE6] transition-colors duration-150 hover:text-[#CBFA53] focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#CBFA53]"
              >
                <span className="transition-transform duration-150 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 motion-reduce:transition-none">
                  {item.label}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>

      {/* Mobile accordion */}
      <details
        open={defaultMobileOpen}
        className="group border-b border-white/10 md:hidden"
      >
        <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-3 py-2 text-sm font-bold text-white marker:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#CBFA53] [&::-webkit-details-marker]:hidden">
          <span className="text-[#CBFA53]">{group.heading}</span>
          <ChevronDownIcon className="h-4 w-4 shrink-0 text-[#CBE2D8] transition-transform duration-150 group-open:rotate-180 group-open:text-[#CBFA53] motion-reduce:transition-none" />
        </summary>
        <ul className="space-y-1 pb-4 pt-1 text-sm">
          {group.items.map((item) => (
            <li key={item.id}>
              <Link
                href={item.href}
                onClick={
                  item.id === "login" || item.id === "register"
                    ? () => persistActiveGuestSelection()
                    : undefined
                }
                className="flex min-h-[40px] items-center text-[#DFECE6] transition-colors hover:text-[#CBFA53] focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#CBFA53]"
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}
