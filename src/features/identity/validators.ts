/**
 * Pure client-and-server validators mirroring Laravel 2eaaed5:
 * - LoginRequest (A01): login required string, password required string
 *   (plus light frontend email-typo guard when the identifier contains "@")
 * - RegisterRequest (A02): name required max:255, phone required max:20,
 *   email required email max:255, password required min:8
 *   (plus light frontend phone-shape guard preserving leading zeros as strings)
 */

export type LoginFieldKey = "login" | "password";
export type RegisterFieldKey = "name" | "phone" | "email" | "password";

export type AuthFieldErrorCode =
  | "required"
  | "max_length"
  | "min_length"
  | "invalid_email"
  | "invalid_phone"
  | "invalid_login";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_CHARS_RE = /^[+\d٠-٩\s\-()]+$/;
const DIGIT_RE = /[\d٠-٩]/g;

export function validateLoginField(
  field: LoginFieldKey,
  value: string
): AuthFieldErrorCode | undefined {
  if (field === "login") {
    const trimmed = value.trim();
    if (!trimmed) return "required";
    // Only reject obvious email typos when user explicitly enters "@", keeping phone & domain tests intact
    if (trimmed.includes("@") && !EMAIL_RE.test(trimmed)) {
      return "invalid_login";
    }
    return undefined;
  }

  if (!value) return "required";
  return undefined;
}

export function validateLoginInput(input: {
  readonly login: string;
  readonly password: string;
}): Partial<Record<LoginFieldKey, AuthFieldErrorCode>> {
  const errors: Partial<Record<LoginFieldKey, AuthFieldErrorCode>> = {};
  const loginErr = validateLoginField("login", input.login);
  const passwordErr = validateLoginField("password", input.password);
  if (loginErr) errors.login = loginErr;
  if (passwordErr) errors.password = passwordErr;
  return errors;
}

export function validatePlayerRegisterField(
  field: RegisterFieldKey,
  value: string
): AuthFieldErrorCode | undefined {
  if (field === "name") {
    const name = value.trim();
    if (!name) return "required";
    if (name.length > 255) return "max_length";
    return undefined;
  }

  if (field === "phone") {
    // Strictly preserve leading zeros as strings (never coerce to Number!)
    const phone = value.trim();
    if (!phone) return "required";
    if (phone.length > 20) return "max_length";
    const digitCount = (phone.match(DIGIT_RE) ?? []).length;
    if (!PHONE_CHARS_RE.test(phone) || digitCount < 7) {
      return "invalid_phone";
    }
    return undefined;
  }

  if (field === "email") {
    const email = value.trim();
    if (!email) return "required";
    if (email.length > 255) return "max_length";
    if (!EMAIL_RE.test(email)) return "invalid_email";
    return undefined;
  }

  if (!value) return "required";
  if (value.length < 8) return "min_length";
  return undefined;
}

export function validatePlayerRegisterInput(input: {
  readonly name: string;
  readonly phone: string;
  readonly email: string;
  readonly password: string;
}): Partial<Record<RegisterFieldKey, AuthFieldErrorCode>> {
  const errors: Partial<Record<RegisterFieldKey, AuthFieldErrorCode>> = {};
  const nameErr = validatePlayerRegisterField("name", input.name);
  const phoneErr = validatePlayerRegisterField("phone", input.phone);
  const emailErr = validatePlayerRegisterField("email", input.email);
  const passwordErr = validatePlayerRegisterField("password", input.password);
  if (nameErr) errors.name = nameErr;
  if (phoneErr) errors.phone = phoneErr;
  if (emailErr) errors.email = emailErr;
  if (passwordErr) errors.password = passwordErr;
  return errors;
}
