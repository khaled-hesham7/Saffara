import type { SafeUserIdentity } from "../types";
import type { SimulatedAuthResult } from "./AuthFixtureProvider.enabled";

/**
 * Normal-production stub substituted at build time by NormalModuleReplacementPlugin.
 * Guarantees zero synthetic M08 auth accounts leak into normal production bundles.
 */
export function isAuthFixtureBundleEnabled(): boolean {
  return false;
}

export function simulateReviewLogin(): SimulatedAuthResult | null {
  return null;
}

export function simulateReviewPlayerRegister(): SimulatedAuthResult | null {
  return null;
}

export function simulateReviewMe(): SafeUserIdentity | null {
  return null;
}

export function simulateReviewLogout(): {
  readonly upstreamRevoked: boolean;
  readonly uncertain: boolean;
} | null {
  return null;
}