"use server";

import { processVenueApplication } from "@/features/applications/server/application-service";
import {
  LOGO_SAFE_UPLOAD_MAX_BYTES,
  MULTIPART_TRANSPORT_MAX_BYTES,
  type ApplicationSimulationMode,
  type PreferredPlan,
  type TenantApplicationResult,
  type VenueApplicationFields,
} from "@/features/applications/types";
import {
  estimateMultipartBodyBytes,
  isAllowedPreferredPlan,
} from "@/features/applications/validators";

/**
 * D33 Server Action for A03 (POST /api/v1/auth/tenant/register).
 *
 * Security & caching invariants:
 * - Validates all fields & upload byte budgets strictly on the server.
 * - Client flags CANNOT enable fixtures or select an upstream origin.
 * - Pending result grants NO session, publishes NO venue, and triggers NO catalog invalidation.
 * - Passwords are NEVER logged, stored, echoed, or returned.
 */

export interface SubmitVenueApplicationActionResult {
  readonly ok: boolean;
  readonly source: "live" | "review_fixture" | "unconfigured";
  readonly data?: TenantApplicationResult;
  readonly error?: {
    readonly code: string;
    readonly status: number | null;
    readonly message: string;
    readonly fieldErrors: Record<string, string[]> | null;
  };
}

const ALLOWED_SIM_MODES = new Set<ApplicationSimulationMode>([
  "pending",
  "duplicate_email",
  "duplicate_phone",
  "ambiguous_timeout",
]);

function getString(fd: FormData, key: string): string {
  const raw = fd.get(key);
  return typeof raw === "string" ? raw : "";
}

export async function submitVenueApplicationAction(
  formData: FormData
): Promise<SubmitVenueApplicationActionResult> {
  if (!(formData instanceof FormData)) {
    return {
      ok: false,
      source: "unconfigured",
      error: {
        code: "invalid_request",
        status: 400,
        message: "Expected valid form data.",
        fieldErrors: null,
      },
    };
  }

  const rawLogo = formData.get("logo");
  const logo = rawLogo instanceof File && rawLogo.size > 0 ? rawLogo : null;

  // Enforce the independent 4,000,000-byte logo limit before processing
  if (logo && logo.size > LOGO_SAFE_UPLOAD_MAX_BYTES) {
    return {
      ok: false,
      source: "unconfigured",
      error: {
        code: "payload_too_large",
        status: 413,
        message: "Logo exceeds the supported upload budget.",
        fieldErrors: { logo: ["logo_exceeds_transport_budget"] },
      },
    };
  }

  // Enforce the approved 4,500,000-byte aggregate multipart request budget
  // (covers ALL entries, multibyte UTF-8 text, filenames, and framing)
  if (estimateMultipartBodyBytes(formData) > MULTIPART_TRANSPORT_MAX_BYTES) {
    return {
      ok: false,
      source: "unconfigured",
      error: {
        code: "payload_too_large",
        status: 413,
        message: "Total application request exceeds the 4,500,000-byte transport budget.",
        fieldErrors: { logo: ["request_exceeds_transport_budget"] },
      },
    };
  }

  const rawPlan = getString(formData, "preferred_plan").trim();
  const preferredPlan: PreferredPlan | "" =
    rawPlan && isAllowedPreferredPlan(rawPlan)
      ? rawPlan
      : rawPlan
      ? (rawPlan as PreferredPlan)
      : "";

  const fields: VenueApplicationFields = {
    ownerName: getString(formData, "owner_name"),
    ownerPhone: getString(formData, "owner_phone"),
    ownerEmail: getString(formData, "owner_email"),
    ownerPassword: getString(formData, "owner_password"),
    name: getString(formData, "name"),
    companyName: getString(formData, "company_name"),
    city: getString(formData, "city"),
    address: getString(formData, "address"),
    phone: getString(formData, "phone"),
    description: getString(formData, "description"),
    latitude: getString(formData, "latitude"),
    longitude: getString(formData, "longitude"),
    preferredPlan,
  };

  // NOTE: simulationMode only takes effect inside processVenueApplication when
  // BOTH build-time fixture bundle AND server runtime review gate are enabled.
  const simRaw = getString(formData, "review_sim_mode").trim() as ApplicationSimulationMode;
  const simulationMode: ApplicationSimulationMode = ALLOWED_SIM_MODES.has(simRaw)
    ? simRaw
    : "pending";

  const outcome = await processVenueApplication(fields, logo, { simulationMode });

  if (!outcome.ok) {
    return {
      ok: false,
      source: outcome.source,
      error: {
        code: outcome.error.code,
        status: outcome.error.status,
        message: outcome.error.message,
        fieldErrors: outcome.error.fieldErrors
          ? (outcome.error.fieldErrors as Record<string, string[]>)
          : null,
      },
    };
  }

  // Pending A03 NEVER calls revalidate* / updateTag on the public catalog!
  return {
    ok: true,
    source: outcome.source,
    data: outcome.data,
  };
}

