import { createApiError, err, ok, type Result } from "@/lib/results";
import { assertServerOnly } from "./assert-server";

export type AllowedHttpMethod = "GET" | "POST";

/**
 * Explicit allowlist of reviewed Laravel operations enabled through Player 1.
 * All unapproved operations remain intentionally excluded until their milestone.
 */
export type OperationId =
  | "A01"
  | "A02"
  | "A03"
  | "A04"
  | "A05"
  | "A06"
  | "A42"
  | "A43"
  | "A44"
  | "A45"
  | "A46"
  | "A47"
  | "A48"
  | "A49"
  | "A50";

export type PathParamsMap = {
  A01: undefined;
  A02: undefined;
  A03: undefined;
  A04: undefined;
  A05: undefined;
  A06: undefined;
  A42: undefined;
  A43: { readonly pitch: number };
  A44: { readonly pitch: number };
  A45: { readonly slot: number };
  A46: { readonly slot: number };
  A47: undefined;
  A48: { readonly booking: number };
  A49: { readonly booking: number };
  A50: { readonly booking: number };
};

export interface OperationSpec<ID extends OperationId> {
  readonly id: ID;
  readonly method: AllowedHttpMethod;
  readonly access: "public" | "self";
  /** Static route template safe for structured logging (no user data or query values). */
  readonly routeTemplate: string;
  /**
   * True only for pure, side-effect-free reads.
   * A44 is FALSE because Laravel's PitchSlotService may generate missing slots on read!
   */
  readonly retryable: boolean;
  /** Documents whether an upstream GET may mutate database state (e.g. slot generation). */
  readonly mayGenerateRecordsOnRead: boolean;
  /** Safe default cache policy for the Next.js server fetch layer. */
  readonly cacheMode: "no-store";
  /** Builds a strictly validated, encoded relative API path. */
  buildPath(params: PathParamsMap[ID]): Result<string>;
}

const MAX_SAFE_RESOURCE_ID = Number.MAX_SAFE_INTEGER;

/**
 * Strictly validates positive integer route-bound IDs to prevent path traversal,
 * negative IDs, scientific notation, whitespace, or encoded slash injection.
 */
export function validatePositiveIntegerId(
  value: unknown,
  label: string
): Result<number> {
  assertServerOnly("src/server/operations.ts");

  if (typeof value === "number") {
    if (
      !Number.isSafeInteger(value) ||
      value <= 0 ||
      value > MAX_SAFE_RESOURCE_ID
    ) {
      return err(
        createApiError({
          code: "invalid_request",
          message: `Invalid ${label} identifier.`,
        })
      );
    }
    return ok(value);
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!/^[1-9]\d*$/.test(trimmed)) {
      return err(
        createApiError({
          code: "invalid_request",
          message: `Invalid ${label} identifier.`,
        })
      );
    }
    const parsed = Number(trimmed);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      return err(
        createApiError({
          code: "invalid_request",
          message: `Invalid ${label} identifier.`,
        })
      );
    }
    return ok(parsed);
  }

  return err(
    createApiError({
      code: "invalid_request",
      message: `Invalid ${label} identifier.`,
    })
  );
}

export const OPERATION_ALLOWLIST: {
  readonly [K in OperationId]: OperationSpec<K>;
} = {
  A01: {
    id: "A01",
    method: "POST",
    access: "public",
    routeTemplate: "/api/v1/auth/login",
    retryable: false,
    mayGenerateRecordsOnRead: false,
    cacheMode: "no-store",
    buildPath: () => ok("/api/v1/auth/login"),
  },
  A02: {
    id: "A02",
    method: "POST",
    access: "public",
    routeTemplate: "/api/v1/auth/register",
    retryable: false,
    mayGenerateRecordsOnRead: false,
    cacheMode: "no-store",
    buildPath: () => ok("/api/v1/auth/register"),
  },
  A03: {
    id: "A03",
    method: "POST",
    access: "public",
    routeTemplate: "/api/v1/auth/tenant/register",
    retryable: false, // IMPORTANT: NEVER auto-retry venue registration mutations!
    mayGenerateRecordsOnRead: false,
    cacheMode: "no-store",
    buildPath: () => ok("/api/v1/auth/tenant/register"),
  },
  A04: {
    id: "A04",
    method: "GET",
    access: "self",
    routeTemplate: "/api/v1/auth/me",
    retryable: false, // Auth verification is never auto-retried
    mayGenerateRecordsOnRead: false,
    cacheMode: "no-store",
    buildPath: () => ok("/api/v1/auth/me"),
  },
  A05: {
    id: "A05",
    method: "POST",
    access: "self",
    routeTemplate: "/api/v1/auth/logout",
    retryable: false, // Logout revocation runs at most once
    mayGenerateRecordsOnRead: false,
    cacheMode: "no-store",
    buildPath: () => ok("/api/v1/auth/logout"),
  },
  A06: {
    id: "A06",
    method: "GET",
    access: "self",
    routeTemplate: "/api/v1/partner/subscription",
    retryable: false, // Restricted subscription access read is private & never cached/retried
    mayGenerateRecordsOnRead: false,
    cacheMode: "no-store",
    buildPath: () => ok("/api/v1/partner/subscription"),
  },
  A42: {
    id: "A42",
    method: "GET",
    access: "public",
    routeTemplate: "/api/v1/player/explore",
    retryable: true,
    mayGenerateRecordsOnRead: false,
    cacheMode: "no-store",
    buildPath: () => ok("/api/v1/player/explore"),
  },
  A43: {
    id: "A43",
    method: "GET",
    access: "public",
    routeTemplate: "/api/v1/player/pitches/{pitch}",
    retryable: true,
    mayGenerateRecordsOnRead: false,
    cacheMode: "no-store",
    buildPath: (params) => {
      const idRes = validatePositiveIntegerId(params?.pitch, "pitch");
      if (!idRes.ok) {
        return idRes;
      }
      return ok(`/api/v1/player/pitches/${encodeURIComponent(String(idRes.data))}`);
    },
  },
  A44: {
    id: "A44",
    method: "GET",
    access: "public",
    routeTemplate: "/api/v1/player/pitches/{pitch}/available-slots",
    retryable: false, // IMPORTANT: PitchSlotService may generate missing slots on read!
    mayGenerateRecordsOnRead: true,
    cacheMode: "no-store",
    buildPath: (params) => {
      const idRes = validatePositiveIntegerId(params?.pitch, "pitch");
      if (!idRes.ok) {
        return idRes;
      }
      return ok(
        `/api/v1/player/pitches/${encodeURIComponent(String(idRes.data))}/available-slots`
      );
    },
  },
  A45: {
    id: "A45",
    method: "GET",
    access: "self",
    routeTemplate: "/api/v1/player/slots/{slot}/quote",
    retryable: false, // Private price quotes are never cached or auto-retried
    mayGenerateRecordsOnRead: false,
    cacheMode: "no-store",
    buildPath: (params) => {
      const idRes = validatePositiveIntegerId(params?.slot, "slot");
      if (!idRes.ok) {
        return idRes;
      }
      return ok(
        `/api/v1/player/slots/${encodeURIComponent(String(idRes.data))}/quote`
      );
    },
  },
  A46: {
    id: "A46",
    method: "POST",
    access: "self",
    routeTemplate: "/api/v1/player/slots/{slot}/checkout",
    retryable: false, // Temporary hold creation MUST never auto-retry
    mayGenerateRecordsOnRead: false,
    cacheMode: "no-store",
    buildPath: (params) => {
      const idRes = validatePositiveIntegerId(params?.slot, "slot");
      if (!idRes.ok) {
        return idRes;
      }
      return ok(
        `/api/v1/player/slots/${encodeURIComponent(String(idRes.data))}/checkout`
      );
    },
  },
  A47: {
    id: "A47",
    method: "GET",
    access: "self",
    routeTemplate: "/api/v1/player/bookings",
    retryable: false, // Private user-scoped bookings list (used for ambiguity reconciliation)
    mayGenerateRecordsOnRead: false,
    cacheMode: "no-store",
    buildPath: () => ok("/api/v1/player/bookings"),
  },
  A48: {
    id: "A48",
    method: "GET",
    access: "self",
    routeTemplate: "/api/v1/player/bookings/{booking}",
    retryable: false, // Private user-scoped booking status read
    mayGenerateRecordsOnRead: false,
    cacheMode: "no-store",
    buildPath: (params) => {
      const idRes = validatePositiveIntegerId(params?.booking, "booking");
      if (!idRes.ok) {
        return idRes;
      }
      return ok(
        `/api/v1/player/bookings/${encodeURIComponent(String(idRes.data))}`
      );
    },
  },
  A49: {
    id: "A49",
    method: "POST",
    access: "self",
    routeTemplate: "/api/v1/player/bookings/{booking}/payment",
    retryable: false, // Transfer reference submission MUST never auto-retry
    mayGenerateRecordsOnRead: false,
    cacheMode: "no-store",
    buildPath: (params) => {
      const idRes = validatePositiveIntegerId(params?.booking, "booking");
      if (!idRes.ok) {
        return idRes;
      }
      return ok(
        `/api/v1/player/bookings/${encodeURIComponent(String(idRes.data))}/payment`
      );
    },
  },
  A50: {
    id: "A50",
    method: "POST",
    access: "self",
    routeTemplate: "/api/v1/player/bookings/{booking}/cancel",
    retryable: false, // Booking cancellation MUST never auto-retry
    mayGenerateRecordsOnRead: false,
    cacheMode: "no-store",
    buildPath: (params) => {
      const idRes = validatePositiveIntegerId(params?.booking, "booking");
      if (!idRes.ok) {
        return idRes;
      }
      return ok(
        `/api/v1/player/bookings/${encodeURIComponent(String(idRes.data))}/cancel`
      );
    },
  },
};

export function getOperationSpec<ID extends OperationId>(
  operationId: string
): Result<OperationSpec<ID>> {
  assertServerOnly("src/server/operations.ts");

  if (!Object.prototype.hasOwnProperty.call(OPERATION_ALLOWLIST, operationId)) {
    return err(
      createApiError({
        code: "disallowed_operation",
        message: `Operation "${operationId}" is not in the approved M05 allowlist.`,
      })
    );
  }
  return ok(OPERATION_ALLOWLIST[operationId as OperationId] as OperationSpec<ID>);
}
