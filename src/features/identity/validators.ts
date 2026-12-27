/**
 * Pure client-and-server validators mirroring Laravel c4b9b20:
 * - LoginRequest (A01): login required string, password required string
 * - RegisterRequest (A02): name required max:255, phone required max:20,
 *   email required email max:255, password required min:8
 */

export type LoginFieldKey = "login" | "password";
export type RegisterFieldKey = "name" | "phone" | "email" | "password";

export type AuthFieldErrorCode =
  | "required"
  | "max_length"
  | "min_length"
  | "invalid_email";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateLoginInput(input: {
  readonly login: string;
  readonly password: string;
}): Partial<Record<LoginFieldKey, AuthFieldErrorCode>> {
  const errors: Partial<Record<LoginFieldKey, AuthFieldErrorCode>> = {};
  if (!input.login.trim()) {
    errors.login = "required";
  }
  if (!input.password) {
    errors.password = "required";
  }
  return errors;
}

export function validatePlayerRegisterInput(input: {
  readonly name: string;
  readonly phone: string;
  readonly email: string;
  readonly password: string;
}): Partial<Record<RegisterFieldKey, AuthFieldErrorCode>> {
  const errors: Partial<Record<RegisterFieldKey, AuthFieldErrorCode>> = {};

  const name = input.name.trim();
  if (!name) {
    errors.name = "required";
  } else if (name.length > 255) {
    errors.name = "max_length";
  }

  // Strictly preserve leading zeros as strings (never coerce to Number!)
  const phone = input.phone.trim();
  if (!phone) {
    errors.phone = "required";
  } else if (phone.length > 20) {
    errors.phone = "max_length";
  }

  const email = input.email.trim();
  if (!email) {
    errors.email = "required";
  } else if (email.length > 255) {
    errors.email = "max_length";
  } else if (!EMAIL_RE.test(email)) {
    errors.email = "invalid_email";
  }

  if (!input.password) {
    errors.password = "required";
  } else if (input.password.length < 8) {
    errors.password = "min_length";
  }

  return errors;
}