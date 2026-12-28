/**
 * Reads ONLY explicitly configured, owner-approved platform support & social destinations.
 * Never falls back to seeded venue phone numbers, invented addresses, or placeholder accounts.
 */
export interface PublicSupportChannels {
  readonly email: string | null;
  readonly emailHref: string | null;
  readonly whatsappLabel: string | null;
  readonly whatsappHref: string | null;
}

export type SocialPlatform = "facebook" | "instagram" | "tiktok" | "x";

export interface PublicSocialLink {
  readonly platform: SocialPlatform;
  readonly label: string;
  readonly href: string;
}

const BASIC_EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
/** Pre-normalization guard: optional leading +, digits and common phone separators ONLY. */
const ALLOWED_PHONE_CHARS_RE = /^\+?[\d\s\-()]+$/;
/** Post-normalization guard: international E.164 digits (10–15 digits, never leading 0). */
const VALID_E164_RE = /^[1-9]\d{9,14}$/;

const SOCIAL_HOST_ALLOWLIST: Readonly<Record<SocialPlatform, readonly string[]>> = {
  facebook: ["facebook.com", "www.facebook.com", "m.facebook.com"],
  instagram: ["instagram.com", "www.instagram.com"],
  tiktok: ["tiktok.com", "www.tiktok.com"],
  x: ["x.com", "www.x.com", "twitter.com", "www.twitter.com"],
};

const SOCIAL_LABELS: Readonly<Record<SocialPlatform, string>> = {
  facebook: "Facebook",
  instagram: "Instagram",
  tiktok: "TikTok",
  x: "X",
};

const SOCIAL_ENV_KEYS: Readonly<Record<SocialPlatform, string>> = {
  facebook: "SUFFARA_SOCIAL_FACEBOOK",
  instagram: "SUFFARA_SOCIAL_INSTAGRAM",
  tiktok: "SUFFARA_SOCIAL_TIKTOK",
  x: "SUFFARA_SOCIAL_X",
};

function validateWhatsAppInput(rawInput: string): {
  readonly label: string | null;
  readonly href: string | null;
} {
  const trimmed = rawInput.trim();
  if (!trimmed || !ALLOWED_PHONE_CHARS_RE.test(trimmed)) {
    return { label: null, href: null };
  }
  const normalized = trimmed.replace(/^\+/, "").replace(/[\s\-()]/g, "");
  if (!VALID_E164_RE.test(normalized)) {
    return { label: null, href: null };
  }
  return {
    label: trimmed,
    href: `https://wa.me/${normalized}`,
  };
}

function validateSocialUrl(platform: SocialPlatform, rawUrl: string | undefined): string | null {
  const trimmed = rawUrl?.trim() ?? "";
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (!SOCIAL_HOST_ALLOWLIST[platform].includes(host)) return null;
    if (parsed.pathname === "/" || parsed.pathname.trim() === "") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function getApprovedSupportChannels(
  env: Readonly<Record<string, string | undefined>> = process.env
): PublicSupportChannels {
  const rawEmail = env.SUFFARA_SUPPORT_EMAIL?.trim() ?? "";
  const email = BASIC_EMAIL_RE.test(rawEmail) ? rawEmail : null;
  const wa = validateWhatsAppInput(env.SUFFARA_SUPPORT_WHATSAPP ?? "");

  return {
    email,
    emailHref: email ? `mailto:${encodeURIComponent(email).replaceAll("%40", "@")}` : null,
    whatsappLabel: wa.label,
    whatsappHref: wa.href,
  };
}

export function getApprovedSocialLinks(
  env: Readonly<Record<string, string | undefined>> = process.env
): PublicSocialLink[] {
  const out: PublicSocialLink[] = [];
  for (const platform of ["facebook", "instagram", "tiktok", "x"] as const) {
    const href = validateSocialUrl(platform, env[SOCIAL_ENV_KEYS[platform]]);
    if (href) {
      out.push({
        platform,
        label: SOCIAL_LABELS[platform],
        href,
      });
    }
  }
  return out;
}

/**
 * Shared server-side DTO helper for all PublicSiteShell pages.
 * Exposes ONLY validated public support/social links — never raw env values.
 */
export function getApprovedPublicChannels(
  env: Readonly<Record<string, string | undefined>> = process.env
): {
  readonly supportChannels: PublicSupportChannels;
  readonly socialLinks: readonly PublicSocialLink[];
} {
  return {
    supportChannels: getApprovedSupportChannels(env),
    socialLinks: getApprovedSocialLinks(env),
  };
}
