import type { SVGProps } from "react";
import type { NavItemDescriptor } from "@/features/identity/access";

type IconProps = SVGProps<SVGSVGElement>;

const base = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "square" as const,
  strokeLinejoin: "miter" as const,
  "aria-hidden": true as const,
};

export function MenuIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

export function PanelToggleIcon(props: IconProps) {
  return (
    <svg
      {...base}
      {...props}
      className={`rtl:-scale-x-100 ${props.className ?? ""}`}
    >
      <rect x="3" y="4" width="18" height="16" rx="1" />
      <path d="M9 4v16" />
    </svg>
  );
}

export function UserIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-4 3.5-6 8-6s8 2 8 6" />
    </svg>
  );
}

export function LogOutIcon(props: IconProps) {
  return (
    <svg
      {...base}
      {...props}
      className={`rtl:-scale-x-100 ${props.className ?? ""}`}
    >
      <path d="M9 4H5v16h4" />
      <path d="M16 8l4 4-4 4" />
      <path d="M20 12H9" />
    </svg>
  );
}

export function ChevronEndIcon(props: IconProps) {
  return (
    <svg
      {...base}
      {...props}
      className={`rtl:-scale-x-100 ${props.className ?? ""}`}
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

export function NavGlyph({
  kind,
  className,
}: {
  kind: NavItemDescriptor["icon"];
  className?: string;
}) {
  switch (kind) {
    case "explore":
      return (
        <svg {...base} className={className}>
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20l-4-4" />
        </svg>
      );
    case "venue":
      return (
        <svg {...base} className={className}>
          <rect x="3" y="5" width="18" height="14" rx="1" />
          <path d="M12 5v14" />
          <circle cx="12" cy="12" r="2.5" />
        </svg>
      );
    case "schedule":
      return (
        <svg {...base} className={className}>
          <rect x="3" y="5" width="18" height="16" rx="1" />
          <path d="M3 10h18M8 3v4M16 3v4" />
        </svg>
      );
    case "pitches":
      return (
        <svg {...base} className={className}>
          <rect x="3" y="3" width="7" height="7" />
          <rect x="14" y="3" width="7" height="7" />
          <rect x="3" y="14" width="7" height="7" />
          <rect x="14" y="14" width="7" height="7" />
        </svg>
      );
    case "recurring":
      return (
        <svg {...base} className={className}>
          <path d="M17 3l3 3-3 3" />
          <path d="M4 11V8a2 2 0 0 1 2-2h14" />
          <path d="M7 21l-3-3 3-3" />
          <path d="M20 13v3a2 2 0 0 1-2 2H4" />
        </svg>
      );
    case "staff":
      return (
        <svg {...base} className={className}>
          <circle cx="9" cy="8" r="3" />
          <path d="M3 19c0-3 2.7-5 6-5s6 2 6 5" />
          <path d="M16 11a3 3 0 1 0 0-6" />
          <path d="M17 14c2.5.4 4 2.1 4 5" />
        </svg>
      );
    case "subscription":
      return (
        <svg {...base} className={className}>
          <rect x="3" y="5" width="18" height="14" rx="1" />
          <path d="M3 10h18M7 15h4" />
        </svg>
      );
    case "applications":
      return (
        <svg {...base} className={className}>
          <path d="M5 4h14v16H5z" />
          <path d="M9 9h6M9 13h6M9 17h4" />
        </svg>
      );
    case "status_pending":
      return (
        <svg {...base} className={className}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );
    case "status_active":
      return (
        <svg {...base} className={className}>
          <circle cx="12" cy="12" r="9" />
          <path d="M8.5 12.5l2.5 2.5 4.5-5" />
        </svg>
      );
    case "status_awaiting_payment":
      return (
        <svg {...base} className={className}>
          <rect x="3" y="6" width="18" height="12" rx="1" />
          <path d="M3 10h18M7 15h4" />
        </svg>
      );
    case "status_suspended":
      return (
        <svg {...base} className={className}>
          <circle cx="12" cy="12" r="9" />
          <path d="M10 9v6M14 9v6" />
        </svg>
      );
    case "status_rejected":
      return (
        <svg {...base} className={className}>
          <circle cx="12" cy="12" r="9" />
          <path d="M9 9l6 6M15 9l-6 6" />
        </svg>
      );
    case "account":
      return <UserIcon className={className} />;
  }
}
