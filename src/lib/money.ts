import { normalizeDigits } from "./format.ts";

export type MoneyParseInvalidReason =
  | "scientific_notation"
  | "hex_notation"
  | "invalid_separator"
  | "unsupported_precision"
  | "negative_not_allowed"
  | "invalid_format";

export type MoneyParseResult =
  | { readonly status: "empty" }
  | {
      readonly status: "valid";
      readonly minorUnits: number;
      readonly normalized: string;
    }
  | {
      readonly status: "invalid";
      readonly reason: MoneyParseInvalidReason;
      readonly raw: string;
    };

const SCIENTIFIC_RE = /[eE][+-]?\d/;
const HEX_RE = /^[-+]?0[xX]/;
const ARABIC_DECIMAL_SEP = "\u066B"; // ٫

/**
 * Parses a decimal monetary string into exact integer minor units (e.g. piasters, x100)
 * without floating-point arithmetic.
 *
 * - Distinguishes empty ("") from actual zero ("0").
 * - Normalizes Arabic-Indic (٠–٩), Eastern Arabic (۰–۹), and Arabic decimal separator (٫).
 * - Rejects scientific notation, hexadecimal notation, commas/invalid separators,
 *   multiple decimal points, unsupported fractional precision, and negatives by default.
 */
export function parseExactDecimalInput(
  rawInput: string,
  options: { maxDecimals?: number; allowNegative?: boolean } = {}
): MoneyParseResult {
  const maxDecimals = options.maxDecimals ?? 2;
  const allowNegative = options.allowNegative ?? false;

  const trimmed = rawInput.trim();
  if (trimmed === "") {
    return { status: "empty" };
  }

  const normalized = normalizeDigits(trimmed).replaceAll(ARABIC_DECIMAL_SEP, ".");

  if (HEX_RE.test(normalized)) {
    return { status: "invalid", reason: "hex_notation", raw: rawInput };
  }
  if (SCIENTIFIC_RE.test(normalized)) {
    return { status: "invalid", reason: "scientific_notation", raw: rawInput };
  }
  if (/[,،\u066C\s_]/.test(normalized)) {
    return { status: "invalid", reason: "invalid_separator", raw: rawInput };
  }
  if ((normalized.match(/\./g) ?? []).length > 1) {
    return { status: "invalid", reason: "invalid_separator", raw: rawInput };
  }

  const isNegative = normalized.startsWith("-");
  if (isNegative && !allowNegative) {
    return { status: "invalid", reason: "negative_not_allowed", raw: rawInput };
  }

  const match = normalized.match(/^(-)?(\d+)(?:\.(\d*))?$/);
  if (!match) {
    return { status: "invalid", reason: "invalid_format", raw: rawInput };
  }

  const sign = match[1] ? -1 : 1;
  const wholePart = match[2];
  const fracPart = match[3] ?? "";

  if (normalized.endsWith(".") || fracPart.length > maxDecimals) {
    return {
      status: "invalid",
      reason: normalized.endsWith(".") ? "invalid_format" : "unsupported_precision",
      raw: rawInput,
    };
  }

  const scale = 10 ** maxDecimals;
  const paddedFrac = fracPart.padEnd(maxDecimals, "0");
  const wholeBig = BigInt(wholePart);
  const fracBig = BigInt(paddedFrac || "0");
  const totalMinor = wholeBig * BigInt(scale) + fracBig;

  if (totalMinor > BigInt(Number.MAX_SAFE_INTEGER)) {
    return { status: "invalid", reason: "invalid_format", raw: rawInput };
  }

  const signedMinor = sign * Number(totalMinor);
  const canonicalWhole = wholePart.replace(/^0+(?=\d)/, "") || "0";
  const canonical =
    fracPart.length > 0 ? `${match[1] ?? ""}${canonicalWhole}.${fracPart}` : `${match[1] ?? ""}${canonicalWhole}`;

  return {
    status: "valid",
    minorUnits: signedMinor === 0 ? 0 : signedMinor,
    normalized: canonical,
  };
}

/**
 * Formats integer minor units (e.g. piasters) to an exact decimal string without floats.
 */
export function formatMinorUnitsExact(
  minorUnits: number,
  decimals = 2
): string {
  const safe = Math.trunc(minorUnits);
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);
  const scale = 10 ** decimals;
  const whole = Math.floor(abs / scale);
  const frac = abs % scale;
  if (frac === 0) {
    return `${sign}${whole}`;
  }
  return `${sign}${whole}.${String(frac).padStart(decimals, "0").replace(/0+$/, "")}`;
}
