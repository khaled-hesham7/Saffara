import { createApiError, err, ok, type Result } from "@/lib/results";
import { assertServerOnly } from "@/server/assert-server";
import { executeApiOperation, type TransportOptions } from "@/server/transport";
import type { PreferredPlan, TenantApplicationResult } from "./types";
import { isAllowedPreferredPlan } from "./validators";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function asNullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/**
 * Strictly parses the Laravel c4b9b20 A03 HTTP 201 envelope:
 * { success: true, message: "...", data: { tenant: { id, status: "pending", owner?: { id, status } } } }
 * Never returns a session token, activation flag, or trial countdown.
 */
export function parseTenantApplicationResponse(
  body: unknown
): Result<TenantApplicationResult> {
  assertServerOnly("src/features/applications/application-adapter.ts");

  if (!isRecord(body) || body.success !== true || !isRecord(body.data)) {
    return err(
      createApiError({
        code: "invalid_response",
        message: "Unexpected venue application response envelope.",
        operationId: "A03",
      })
    );
  }

  const tenantRaw = body.data.tenant;
  if (!isRecord(tenantRaw)) {
    return err(
      createApiError({
        code: "invalid_response",
        message: "Missing tenant record in application response.",
        operationId: "A03",
      })
    );
  }

  if (typeof tenantRaw.id !== "number" || !Number.isSafeInteger(tenantRaw.id) || tenantRaw.id <= 0) {
    return err(
      createApiError({
        code: "invalid_response",
        message: "Invalid tenant identifier in application response.",
        operationId: "A03",
      })
    );
  }

  if (typeof tenantRaw.name !== "string" || !tenantRaw.name.trim()) {
    return err(
      createApiError({
        code: "invalid_response",
        message: "Invalid tenant name in application response.",
        operationId: "A03",
      })
    );
  }

  if (typeof tenantRaw.status !== "string" || !tenantRaw.status.trim()) {
    return err(
      createApiError({
        code: "invalid_response",
        message: "Missing tenant status in application response.",
        operationId: "A03",
      })
    );
  }

  const rawPlan = tenantRaw.preferred_plan;
  const preferredPlan: PreferredPlan | null =
    typeof rawPlan === "string" && isAllowedPreferredPlan(rawPlan)
      ? rawPlan
      : null;

  let owner: TenantApplicationResult["tenant"]["owner"] = null;
  if (isRecord(tenantRaw.owner)) {
    const ownerId = tenantRaw.owner.id;
    const ownerStatus = tenantRaw.owner.status;
    if (
      typeof ownerId === "number" &&
      Number.isSafeInteger(ownerId) &&
      ownerId > 0 &&
      typeof ownerStatus === "string"
    ) {
      owner = {
        id: ownerId,
        name: asNullableString(tenantRaw.owner.name),
        status: ownerStatus,
      };
    }
  }

  return ok({
    tenant: {
      id: tenantRaw.id,
      name: tenantRaw.name,
      slug: asNullableString(tenantRaw.slug),
      companyName: asNullableString(tenantRaw.company_name),
      logoUrl: asNullableString(tenantRaw.logo),
      phone: asNullableString(tenantRaw.phone),
      city: asNullableString(tenantRaw.city),
      address: asNullableString(tenantRaw.address),
      description: asNullableString(tenantRaw.description),
      status: tenantRaw.status,
      preferredPlan,
      owner,
      createdAt: asNullableString(tenantRaw.created_at),
    },
    message: asNullableString(body.message),
  });
}

/**
 * Server-only A03 adapter: POST /api/v1/auth/tenant/register (multipart FormData).
 * Strictly non-retryable. Never echoes passwords.
 */
export async function submitVenueApplication(
  body: FormData,
  options?: TransportOptions
): Promise<Result<TenantApplicationResult>> {
  assertServerOnly("src/features/applications/application-adapter.ts");

  const transportRes = await executeApiOperation(
    {
      operationId: "A03",
      pathParams: undefined,
      body,
    },
    {
      ...options,
      method: "POST",
    }
  );

  if (!transportRes.ok) {
    return transportRes;
  }

  if (transportRes.data.status !== 201 && transportRes.data.status !== 200) {
    return err(
      createApiError({
        code: "invalid_response",
        status: transportRes.data.status,
        message: "Unexpected status code from venue application endpoint.",
        operationId: "A03",
      })
    );
  }

  return parseTenantApplicationResponse(transportRes.data.body);
}
