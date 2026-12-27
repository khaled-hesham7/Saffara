import type { Result } from "@/lib/results";
import type {
  ApplicationSimulationMode,
  TenantApplicationResult,
} from "../types";

/**
 * Normal production stub replacing ApplicationFixtureProvider.enabled.ts
 * via next.config.ts NormalModuleReplacementPlugin.
 */
export function isApplicationFixtureBundleEnabled(): boolean {
  return false;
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
}): Result<TenantApplicationResult> | null {
  void input;
  return null;
}
