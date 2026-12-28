import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

const baseSvgProps = {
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

export function WhistleMark(props: IconProps) {
  return (
    <svg
      width={24}
      height={24}
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="none"
      aria-hidden="true"
      {...props}
    >
      {/* Official bold geometric Suffara whistle silhouette (evenodd circular bowl cutout) */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M9.6 6.4H20.3C20.8 6.4 21.2 6.8 21.2 7.3V10.6C21.2 11.1 20.8 11.5 20.3 11.5H16.05C15.92 15.86 13.08 19.3 9.6 19.3C5.96 19.3 3 16.41 3 12.85C3 9.29 5.96 6.4 9.6 6.4ZM9.6 10.45A2.4 2.4 0 1 0 9.6 15.25A2.4 2.4 0 1 0 9.6 10.45Z"
      />
    </svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <svg {...baseSvgProps} {...props}>
      <path d="M5 12.5 9.5 17 19 7" />
    </svg>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <svg {...baseSvgProps} {...props}>
      <path d="M6 6 18 18M18 6 6 18" />
    </svg>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <svg {...baseSvgProps} {...props}>
      <rect x="9" y="9" width="11" height="11" rx="1" />
      <path d="M5 15V4h11" />
    </svg>
  );
}

export function PhoneIcon(props: IconProps) {
  return (
    <svg {...baseSvgProps} {...props}>
      <path d="M6.5 4h3l1.5 4.5-2 1.5a13 13 0 0 0 5 5l1.5-2L20 14.5v3a2.5 2.5 0 0 1-2.7 2.5A14.5 14.5 0 0 1 4 6.7 2.5 2.5 0 0 1 6.5 4Z" />
    </svg>
  );
}

export function CalendarIcon(props: IconProps) {
  return (
    <svg {...baseSvgProps} {...props}>
      <rect x="3" y="5" width="18" height="16" rx="1" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <svg {...baseSvgProps} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </svg>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <svg {...baseSvgProps} {...props}>
      <rect x="5" y="11" width="14" height="9" rx="1" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

export function AlertTriangleIcon(props: IconProps) {
  return (
    <svg {...baseSvgProps} {...props}>
      <path d="M12 4 3 19h18L12 4Z" />
      <path d="M12 10v4M12 16.5v.5" />
    </svg>
  );
}

export function InfoIcon(props: IconProps) {
  return (
    <svg {...baseSvgProps} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8v.5" />
    </svg>
  );
}

export function RepeatIcon(props: IconProps) {
  return (
    <svg {...baseSvgProps} {...props}>
      <path d="M17 3l3 3-3 3" />
      <path d="M4 11V8a2 2 0 0 1 2-2h14" />
      <path d="M7 21l-3-3 3-3" />
      <path d="M20 13v3a2 2 0 0 1-2 2H4" />
    </svg>
  );
}

export function ArrowForwardIcon(props: IconProps) {
  return (
    <svg
      {...baseSvgProps}
      {...props}
      className={`rtl:-scale-x-100 ${props.className ?? ""}`}
    >
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <svg {...baseSvgProps} {...props}>
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

export function SpinnerIcon(props: IconProps) {
  return (
    <svg
      width={18}
      height={18}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      aria-hidden="true"
      className={`animate-spin motion-reduce:animate-none ${props.className ?? ""}`}
      {...props}
    >
      <circle cx="12" cy="12" r="9" strokeOpacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" />
    </svg>
  );
}
