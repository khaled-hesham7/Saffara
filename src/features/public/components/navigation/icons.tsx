import type { SVGProps } from "react";
import type { NavIconKey } from "../../config/navigation";

type IconProps = SVGProps<SVGSVGElement>;

const base = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.85,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
};

export function FootballNavIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5 15 10l-1.2 3.8H10.2L9 10l3-2.5Z" />
      <path d="M12 7.5V3.5M15 10l3.7-1.4M13.8 13.8 17 17.5M10.2 13.8 7 17.5M9 10 5.3 8.6" />
    </svg>
  );
}

export function PadelNavIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <ellipse cx="10.5" cy="9.5" rx="6" ry="6.8" transform="rotate(-35 10.5 9.5)" />
      <path d="m14.8 14.8 4.7 4.7" strokeWidth={2.4} />
      <circle cx="9.2" cy="8.2" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="11.8" cy="10.8" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function PinNavIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11Z" />
      <circle cx="12" cy="10" r="2.2" />
    </svg>
  );
}

export function InfoNavIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </svg>
  );
}

export function WorkflowNavIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="6" r="2.5" />
      <circle cx="18" cy="18" r="2.5" />
      <path d="M8.5 11 15.6 7.1M8.5 13l7.1 3.9" />
    </svg>
  );
}

export function HelpNavIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.6 9.5a2.4 2.4 0 1 1 3.9 1.9c-.8.6-1.5 1-1.5 2.1" />
      <path d="M12 16.8h.01" />
    </svg>
  );
}

export function MailNavIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="3" y="5.5" width="18" height="13" rx="2" />
      <path d="m3.5 7 8.5 6 8.5-6" />
    </svg>
  );
}

export function VenueNavIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="3" y="6" width="18" height="12" rx="1.5" />
      <path d="M12 6v12" />
      <circle cx="12" cy="12" r="2.5" />
    </svg>
  );
}

export function UserNavIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 19.5c1.5-3.4 4.1-5 7-5s5.5 1.6 7 5" />
    </svg>
  );
}

export function CalendarCheckNavIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path d="M8 3v4M16 3v4M3.5 9.5h17" />
      <path d="m9 14.5 2 2 4-4" />
    </svg>
  );
}

export function LogOutNavIcon(props: IconProps) {
  return (
    <svg {...base} {...props}>
      <path d="M9 20H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5M21 12H9" />
    </svg>
  );
}

export function renderNavIcon(key: NavIconKey | undefined, className = "h-4 w-4") {
  switch (key) {
    case "football":
      return <FootballNavIcon className={className} />;
    case "padel":
      return <PadelNavIcon className={className} />;
    case "pin":
      return <PinNavIcon className={className} />;
    case "info":
      return <InfoNavIcon className={className} />;
    case "workflow":
      return <WorkflowNavIcon className={className} />;
    case "help":
      return <HelpNavIcon className={className} />;
    case "mail":
      return <MailNavIcon className={className} />;
    case "venue":
      return <VenueNavIcon className={className} />;
    case "bookings":
      return <CalendarCheckNavIcon className={className} />;
    default:
      return null;
  }
}

export function WhatsAppMark(props: IconProps) {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M3.5 20.5 5 16a8.5 8.5 0 1 1 3 3l-4.5 1.5Z" />
      <path d="M9.5 9.2c.2-.4.5-.5.8-.5h.5c.2 0 .4.1.5.4l.6 1.5c.1.2 0 .5-.1.6l-.5.6c.5.9 1.2 1.6 2.1 2.1l.6-.5c.2-.1.4-.2.6-.1l1.5.6c.3.1.4.3.4.5v.5c0 .3-.1.6-.5.8-.6.3-1.6.4-3-.3a8 8 0 0 1-3.8-3.8c-.7-1.4-.6-2.4-.2-3Z" />
    </svg>
  );
}

export function FacebookMark(props: IconProps) {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M13.6 21v-8.1h2.7l.4-3.2h-3.1V7.7c0-.9.3-1.6 1.6-1.6h1.7V3.3c-.3 0-1.3-.1-2.4-.1-2.4 0-4.1 1.5-4.1 4.2v2.3H7.7v3.2h2.7V21h3.2Z" />
    </svg>
  );
}

export function InstagramMark(props: IconProps) {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.3" cy="6.7" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function TikTokMark(props: IconProps) {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M15.8 3c.3 1.9 1.6 3.6 3.7 3.9v2.8a7.4 7.4 0 0 1-3.6-1.1v5.9a5.4 5.4 0 1 1-5.4-5.4c.3 0 .6 0 .9.1v2.9a2.6 2.6 0 1 0 1.8 2.5V3h2.6Z" />
    </svg>
  );
}

export function XMark(props: IconProps) {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M17.8 3.5h2.9l-6.3 7.2 7.4 9.8h-5.8l-4.5-6-5.2 6H3.4l6.7-7.7L3 3.5h5.9l4.1 5.4 4.8-5.4Zm-1 15.3h1.6L8 5.1H6.3l10.5 13.7Z" />
    </svg>
  );
}
