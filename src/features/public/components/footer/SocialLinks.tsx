import type { PublicSocialLink, PublicSupportChannels } from "@/lib/public-support";
import {
  FacebookMark,
  InstagramMark,
  MailNavIcon,
  TikTokMark,
  WhatsAppMark,
  XMark,
} from "../navigation/icons";

export interface SocialLinksProps {
  socialLinks?: readonly PublicSocialLink[];
  supportChannels?: PublicSupportChannels | null;
  ariaLabel: string;
}

/**
 * Renders ONLY officially configured contact & social destinations.
 * Hides unconfigured channels completely — never invents handles or links.
 */
export function SocialLinks({
  socialLinks = [],
  supportChannels = null,
  ariaLabel,
}: SocialLinksProps) {
  const hasEmail = Boolean(supportChannels?.emailHref);
  const hasWa = Boolean(supportChannels?.whatsappHref);
  const hasSocial = socialLinks.length > 0;

  if (!hasEmail && !hasWa && !hasSocial) {
    return null;
  }

  const iconBtnClass =
    "inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-white/14 bg-white/[0.04] text-[#CBE2D8] transition-colors duration-150 hover:border-[#CBFA53]/60 hover:bg-[#CBFA53]/12 hover:text-[#CBFA53] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#CBFA53]";

  return (
    <div aria-label={ariaLabel} className="flex flex-wrap items-center gap-2 pt-2">
      {hasEmail && supportChannels?.emailHref ? (
        <a
          href={supportChannels.emailHref}
          aria-label="Email"
          className={iconBtnClass}
        >
          <MailNavIcon className="h-4 w-4" />
        </a>
      ) : null}

      {hasWa && supportChannels?.whatsappHref ? (
        <a
          href={supportChannels.whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="WhatsApp"
          className={iconBtnClass}
        >
          <WhatsAppMark className="h-4 w-4" />
        </a>
      ) : null}

      {socialLinks.map((item) => {
        const icon =
          item.platform === "facebook" ? (
            <FacebookMark className="h-4 w-4" />
          ) : item.platform === "instagram" ? (
            <InstagramMark className="h-4 w-4" />
          ) : item.platform === "tiktok" ? (
            <TikTokMark className="h-4 w-4" />
          ) : (
            <XMark className="h-4 w-4" />
          );
        return (
          <a
            key={item.platform}
            href={item.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={item.label}
            className={iconBtnClass}
          >
            {icon}
          </a>
        );
      })}
    </div>
  );
}
