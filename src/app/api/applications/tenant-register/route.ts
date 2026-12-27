import { NextResponse, type NextRequest } from "next/server";
import { processVenueApplication } from "@/features/applications/server/application-service";
import {
  LOGO_SAFE_UPLOAD_MAX_BYTES,
  MULTIPART_TRANSPORT_MAX_BYTES,
  type ApplicationSimulationMode,
  type PreferredPlan,
  type VenueApplicationFields,
} from "@/features/applications/types";
import {
  estimateMultipartBodyBytes,
  isAllowedPreferredPlan,
} from "@/features/applications/validators";

export const dynamic = "force-dynamic";

function extractBoundaryLength(contentType: string): number | undefined {
  const match = /boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(contentType);
  const boundary = match?.[1] ?? match?.[2];
  return boundary ? boundary.length : undefined;
}

/**
 * Reads the request body up to `maxBytes` strictly, cancelling the stream
 * immediately if exceeded — protects against missing, chunked, or forged
 * Content-Length headers without buffering oversized payloads into memory.
 */
async function readBoundedBodyBytes(
  request: NextRequest,
  maxBytes: number
): Promise<{ readonly tooLarge: true } | { readonly tooLarge: false; readonly bytes: Uint8Array }> {
  if (!request.body) {
    return { tooLarge: false, bytes: new Uint8Array(0) };
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          return { tooLarge: true };
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { tooLarge: false, bytes: merged };
}

const ALLOWED_SIM_MODES = new Set<ApplicationSimulationMode>([
  "pending",
  "duplicate_email",
  "duplicate_phone",
  "ambiguous_timeout",
]);

function isSameOrigin(request: NextRequest): boolean {
  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    // Allow direct non-browser server tests only when no Origin header is sent;
    // reject any mismatched cross-origin browser request immediately.
    const fetchSite = request.headers.get("sec-fetch-site");
    if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
      return false;
    }
    return true;
  }
  try {
    const reqOrigin = new URL(originHeader).origin;
    const hostHeader = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    const protoHeader =
      request.headers.get("x-forwarded-proto") ??
      request.nextUrl.protocol.replace(":", "");
    if (hostHeader) {
      return reqOrigin === `${protoHeader}://${hostHeader}` || reqOrigin === request.nextUrl.origin;
    }
    return reqOrigin === request.nextUrl.origin;
  } catch {
    return false;
  }
}

function getStringField(fd: FormData, key: string): string {
  const raw = fd.get(key);
  return typeof raw === "string" ? raw : "";
}

function statusForError(code: string, httpStatus: number | null): number {
  if (httpStatus && httpStatus >= 400 && httpStatus < 600) {
    return httpStatus;
  }
  switch (code) {
    case "invalid_request":
      return 400;
    case "validation_error":
      return 422;
    case "payload_too_large":
      return 413;
    case "rate_limited":
      return 429;
    case "timeout":
      return 504;
    case "config_error":
      return 503;
    default:
      return 502;
  }
}

export async function POST(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };

  // 1. CSRF / same-origin protection for pre-session public write
  if (!isSameOrigin(request)) {
    return NextResponse.json(
      {
        ok: false,
        source: "unconfigured",
        error: {
          code: "forbidden",
          status: 403,
          message: "Cross-origin application submissions are not permitted.",
          fieldErrors: null,
          retryable: false,
          retryAfterMs: null,
          operationId: "A03",
        },
      },
      { status: 403, headers }
    );
  }

  // 2. Enforce approved multipart request transport budget BEFORE parsing body
  const contentLengthRaw = request.headers.get("content-length");
  if (contentLengthRaw) {
    const contentLength = Number(contentLengthRaw);
    if (Number.isFinite(contentLength) && contentLength > MULTIPART_TRANSPORT_MAX_BYTES) {
      return NextResponse.json(
        {
          ok: false,
          source: "unconfigured",
          error: {
            code: "payload_too_large",
            status: 413,
            message: "Application payload exceeds the supported upload budget.",
            fieldErrors: { logo: ["logo_exceeds_transport_budget"] },
            retryable: false,
            retryAfterMs: null,
            operationId: "A03",
          },
        },
        { status: 413, headers }
      );
    }
  }

  // 3. Enforce aggregate 4,500,000-byte cap strictly on the raw stream (even without Content-Length!)
  const contentType = request.headers.get("content-type") ?? "";
  const bounded = await readBoundedBodyBytes(request, MULTIPART_TRANSPORT_MAX_BYTES);
  if (bounded.tooLarge) {
    return NextResponse.json(
      {
        ok: false,
        source: "unconfigured",
        error: {
          code: "payload_too_large",
          status: 413,
          message: "Application payload exceeds the 4,500,000-byte transport budget.",
          fieldErrors: { logo: ["request_exceeds_transport_budget"] },
          retryable: false,
          retryAfterMs: null,
          operationId: "A03",
        },
      },
      { status: 413, headers }
    );
  }

  let fd: FormData;
  try {
    fd = await new Response(bounded.bytes as unknown as BodyInit, {
      headers: { "content-type": contentType },
    }).formData();
  } catch {
    return NextResponse.json(
      {
        ok: false,
        source: "unconfigured",
        error: {
          code: "invalid_request",
          status: 400,
          message: "Expected valid multipart/form-data application payload.",
          fieldErrors: null,
          retryable: false,
          retryAfterMs: null,
          operationId: "A03",
        },
      },
      { status: 400, headers }
    );
  }

  // Secondary check using exact multipart framing & multibyte UTF-8 length
  const boundaryLen = extractBoundaryLength(contentType);
  if (estimateMultipartBodyBytes(fd, boundaryLen) > MULTIPART_TRANSPORT_MAX_BYTES) {
    return NextResponse.json(
      {
        ok: false,
        source: "unconfigured",
        error: {
          code: "payload_too_large",
          status: 413,
          message: "Application payload exceeds the 4,500,000-byte transport budget.",
          fieldErrors: { logo: ["request_exceeds_transport_budget"] },
          retryable: false,
          retryAfterMs: null,
          operationId: "A03",
        },
      },
      { status: 413, headers }
    );
  }

  const rawPlan = getStringField(fd, "preferred_plan").trim();
  const preferredPlan: PreferredPlan | "" =
    rawPlan && isAllowedPreferredPlan(rawPlan) ? rawPlan : rawPlan ? (rawPlan as PreferredPlan) : "";

  const fields: VenueApplicationFields = {
    ownerName: getStringField(fd, "owner_name"),
    ownerPhone: getStringField(fd, "owner_phone"),
    ownerEmail: getStringField(fd, "owner_email"),
    ownerPassword: getStringField(fd, "owner_password"),
    name: getStringField(fd, "name"),
    companyName: getStringField(fd, "company_name"),
    city: getStringField(fd, "city"),
    address: getStringField(fd, "address"),
    phone: getStringField(fd, "phone"),
    description: getStringField(fd, "description"),
    latitude: getStringField(fd, "latitude"),
    longitude: getStringField(fd, "longitude"),
    preferredPlan,
  };

  const rawLogo = fd.get("logo");
  const logo = rawLogo instanceof File && rawLogo.size > 0 ? rawLogo : null;

  // Reject logo independently exceeding 4,000,000 bytes
  if (logo && logo.size > LOGO_SAFE_UPLOAD_MAX_BYTES) {
    return NextResponse.json(
      {
        ok: false,
        source: "unconfigured",
        error: {
          code: "payload_too_large",
          status: 413,
          message: "Logo exceeds the supported upload budget.",
          fieldErrors: { logo: ["logo_exceeds_transport_budget"] },
          retryable: false,
          retryAfterMs: null,
          operationId: "A03",
        },
      },
      { status: 413, headers }
    );
  }

  const simRaw = getStringField(fd, "review_sim_mode").trim() as ApplicationSimulationMode;
  const simulationMode: ApplicationSimulationMode = ALLOWED_SIM_MODES.has(simRaw)
    ? simRaw
    : "pending";

  const outcome = await processVenueApplication(fields, logo, {
    signal: request.signal,
    simulationMode,
  });

  if (!outcome.ok) {
    return NextResponse.json(
      {
        ok: false,
        source: outcome.source,
        error: outcome.error,
      },
      { status: statusForError(outcome.error.code, outcome.error.status), headers }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      source: outcome.source,
      data: outcome.data,
    },
    { status: 201, headers }
  );
}
