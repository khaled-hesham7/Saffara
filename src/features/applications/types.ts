/**
 * Domain types matching Laravel c4b9b20 A03:
 * POST /api/v1/auth/tenant/register
 * (TenantRegisterRequest, TenantRegisterController, TenantRegisterResource, TenantResource)
 */

export type PreferredPlan = "subscription_only" | "commission_only" | "hybrid";

export interface VenueApplicationFields {
  readonly ownerName: string;
  readonly ownerPhone: string; // string max:20, preserves leading zeros!
  readonly ownerEmail: string;
  readonly ownerPassword: string; // min:8, NEVER logged, stored, or echoed!
  readonly name: string;
  readonly companyName: string;
  readonly city: string;
  readonly address: string; // required string at c4b9b20!
  readonly phone: string; // venue public phone, string max:20, preserves leading zeros!
  readonly description: string;
  readonly latitude: string;
  readonly longitude: string;
  readonly preferredPlan: PreferredPlan | "";
}

export interface TenantApplicationOwner {
  readonly id: number;
  readonly name: string | null;
  readonly status: string;
}

export interface TenantApplicationResult {
  readonly tenant: {
    readonly id: number;
    readonly name: string;
    readonly slug: string | null;
    readonly companyName: string | null;
    readonly logoUrl: string | null;
    readonly phone: string | null;
    readonly city: string | null;
    readonly address: string | null;
    readonly description: string | null;
    readonly status: string; // "pending" on normal 201
    readonly preferredPlan: PreferredPlan | null;
    readonly owner: TenantApplicationOwner | null;
    readonly createdAt: string | null;
  };
  readonly message: string | null;
}

export type ApplicationSimulationMode =
  | "pending"
  | "duplicate_email"
  | "duplicate_phone"
  | "ambiguous_timeout";

/** Laravel TenantRegisterRequest rule: max:5120 KiB = 5 MiB */
export const LOGO_LARAVEL_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Approved Vercel Function request body limit per 08-FRONTEND-ARCHITECTURE.md
 * (keeps transport budget strictly separate from Laravel's per-file validator).
 */
export const MULTIPART_TRANSPORT_MAX_BYTES = 4_500_000;

/** Leave headroom for text fields & multipart boundaries inside 4.5 MB limit. */
export const LOGO_SAFE_UPLOAD_MAX_BYTES = 4_000_000;

export const ALLOWED_LOGO_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/jpg",
  "image/webp",
]);

export const ALLOWED_PREFERRED_PLANS: readonly PreferredPlan[] = [
  "subscription_only",
  "commission_only",
  "hybrid",
];
