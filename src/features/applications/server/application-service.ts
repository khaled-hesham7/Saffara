import { isReviewSurfaceEnabled } from "@/lib/review-gate";
import { createApiError, type ApiError } from "@/lib/results";
import { assertServerOnly } from "@/server/assert-server";
import { resolveServerApiConfig } from "@/server/env";
import { submitVenueApplication } from "../application-adapter";
import {
  isApplicationFixtureBundleEnabled,
  simulateReviewApplicationSubmission,
} from "../review/ApplicationFixtureProvider.enabled";
import type {
  ApplicationSimulationMode,
  PreferredPlan,
  TenantApplicationResult,
  VenueApplicationFields,
} from "../types";
import {
  buildTenantRegisterFormData,
  isAllowedPreferredPlan,
  validateVenueApplicationInput,
} from "../validators";

export type ApplicationDataSource = "live" | "review_fixture" | "unconfigured";

export type ApplicationSubmitOutcome =
  | {
      readonly ok: true;
      readonly data: TenantApplicationResult;
      readonly source: "live" | "review_fixture";
    }
  | {
      readonly ok: false;
      readonly error: ApiError;
      readonly source: ApplicationDataSource;
    };

function canUseApplicationFixtures(): boolean {
  return isApplicationFixtureBundleEnabled() && isReviewSurfaceEnabled();
}

export function isApplicationReviewModeActive(): boolean {
  return canUseApplicationFixtures();
}

export async function processVenueApplication(
  fields: VenueApplicationFields,
  logo: File | null,
  options?: {
    readonly signal?: AbortSignal;
    readonly simulationMode?: ApplicationSimulationMode;
  }
): Promise<ApplicationSubmitOutcome> {
  assertServerOnly("src/features/applications/server/application-service.ts");

  // 1. Validate strictly against Laravel c4b9b20 TenantRegisterRequest rules first
  const fieldErrs = validateVenueApplicationInput(fields, logo);
  if (Object.keys(fieldErrs).length > 0) {
    const mapped: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(fieldErrs)) {
      if (v) {
        mapped[k] = [v];
      }
    }
    return {
      ok: false,
      source: "unconfigured",
      error: createApiError({
        code: "validation_error",
        status: 422,
        message: "Please review the highlighted application fields.",
        fieldErrors: mapped,
        retryable: false,
        operationId: "A03",
      }),
    };
  }

  // 2. Live upstream when SUFFARA_API_ORIGIN is configured
  const configRes = resolveServerApiConfig();
  if (configRes.ok) {
    const formData = buildTenantRegisterFormData(fields, logo);
    const res = await submitVenueApplication(formData, {
      config: configRes.data,
      signal: options?.signal,
    });
    return res.ok
      ? { ok: true, data: res.data, source: "live" }
      : { ok: false, error: res.error, source: "live" };
  }

  // 3. Build-time isolated visual-review simulation (NEVER active in normal production)
  if (canUseApplicationFixtures()) {
    const mode: ApplicationSimulationMode = options?.simulationMode ?? "pending";
    const plan: PreferredPlan | null =
      fields.preferredPlan && isAllowedPreferredPlan(fields.preferredPlan)
        ? fields.preferredPlan
        : null;
    const simulated = simulateReviewApplicationSubmission({
      mode,
      venueName: fields.name.trim(),
      city: fields.city.trim(),
      address: fields.address.trim(),
      venuePhone: fields.phone.trim(),
      companyName: fields.companyName.trim() || null,
      description: fields.description.trim() || null,
      preferredPlan: plan,
      hasLogo: Boolean(logo),
      ownerName: fields.ownerName.trim(),
    });
    if (simulated) {
      return simulated.ok
        ? { ok: true, data: simulated.data, source: "review_fixture" }
        : { ok: false, error: simulated.error, source: "review_fixture" };
    }
  }

  // 4. Honest unconfigured failure in normal production without SUFFARA_API_ORIGIN
  return {
    ok: false,
    source: "unconfigured",
    error: createApiError({
      code: "config_error",
      status: 503,
      message: "Venue application service is not configured in this environment.",
      retryable: false,
      operationId: "A03",
    }),
  };
}
