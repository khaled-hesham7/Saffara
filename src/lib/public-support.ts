/**
 * Reads ONLY explicitly configured, owner-approved platform support destinations.
 * Never falls back to seeded venue phone numbers or invented placeholder addresses.
 */
export interface PublicSupportChannels {
  readonly email: string | null;
  readonly emailHref: string | null;
  readonly whatsappLabel: string | null;
  readonly whatsappHref: string | null;
}

const BASIC_EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const E164_DIGITS_RE = /^\d{10,15}$/;

export function getApprovedSupportChannels(
  env: Readonly<Record<string, string | undefined>> = process.env
): PublicSupportChannels {
  const rawEmail = env.SUFFARA_SUPPORT_EMAIL?.trim() ?? "";
  const email = BASIC_EMAIL_RE.test(rawEmail) ? rawEmail : null;

  const rawWa = (env.SUFFARA_SUPPORT_WHATSAPP ?? "").trim();
  const waDigits = rawWa.replace(/[^\d]/g, "");
  const whatsappValid = rawWa.length > 0 && E164_DIGITS_RE.test(waDigits);

  return {
    email,
    emailHref: email ? `mailto:${encodeURIComponent(email).replaceAll("%40", "@")}` : null,
    whatsappLabel: whatsappValid ? rawWa : null,
    whatsappHref: whatsappValid ? `https://wa.me/${waDigits}` : null,
  };
}
