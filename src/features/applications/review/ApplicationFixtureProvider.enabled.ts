import { createApiError, err, ok, type Result } from "@/lib/results";
import type {
  ApplicationSimulationMode,
  TenantApplicationResult,
} from "../types";

/**
 * Isolated visual-review simulation provider for S06 / A03.
 * Replaced at build time by ApplicationFixtureProvider.disabled.ts in normal
 * production builds via next.config.ts NormalModuleReplacementPlugin.
 * NEVER persists data, NEVER sends credentials, NEVER creates a session.
 */

export function isApplicationFixtureBundleEnabled(): boolean {
  return true;
}

export function simulateReviewApplicationSubmission(input: {
  readonly mode: ApplicationSimulationMode;
  readonly venueName: string;
  readonly city: string;
  readonly address: string;
  readonly venuePhone: string;
  readonly companyName: string | null;
  readonly description: string | null;
  readonly preferredPlan: "subscription_only" | "commission_only" | "hybrid" | null;
  readonly hasLogo: boolean;
  readonly ownerName: string;
}): Result<TenantApplicationResult> {
  if (input.mode === "duplicate_email") {
    return err(
      createApiError({
        code: "validation_error",
        status: 422,
        message: "The owner email address has already been taken.",
        fieldErrors: {
          owner_email: ["The owner email address has already been taken."],
        },
        retryable: false,
        operationId: "A03",
      })
    );
  }

  if (input.mode === "duplicate_phone") {
    return err(
      createApiError({
        code: "validation_error",
        status: 422,
        message: "The owner phone number has already been taken.",
        fieldErrors: {
          owner_phone: ["The owner phone number has already been taken."],
        },
        retryable: false,
        operationId: "A03",
      })
    );
  }

  if (input.mode === "ambiguous_timeout") {
    return err(
      createApiError({
        code: "timeout",
        status: 504,
        message: "Request timed out before confirming whether the application was saved.",
        retryable: false,
        operationId: "A03",
      })
    );
  }

  // Simulated pending approval response (NO session token, NO activation, NO trial start!)
  return ok({
    tenant: {
      id: 9001,
      name: input.venueName,
      slug: "m07-review-pending-venue",
      companyName: input.companyName,
      logoUrl: input.hasLogo ? "/images/suffara/hero-floodlights.jpg" : null,
      phone: input.venuePhone,
      city: input.city,
      address: input.address,
      description: input.description,
      status: "pending",
      preferredPlan: input.preferredPlan,
      owner: {
        id: 9501,
        name: input.ownerName,
        status: "inactive",
      },
      createdAt: "2026-12-27 16:00:00",
    },
    message: "Venue application submitted successfully. Your application is under review.",
  });
}
