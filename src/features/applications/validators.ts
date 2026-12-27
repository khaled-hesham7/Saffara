import {
  ALLOWED_LOGO_MIME_TYPES,
  ALLOWED_PREFERRED_PLANS,
  LOGO_LARAVEL_MAX_BYTES,
  LOGO_SAFE_UPLOAD_MAX_BYTES,
  MULTIPART_TRANSPORT_MAX_BYTES,
  type PreferredPlan,
  type VenueApplicationFields,
} from "./types";

/**
 * Pure client-and-server validators mirroring Laravel TenantRegisterRequest at c4b9b20.
 * Zero server-only imports so client forms can validate immediately before upload.
 */

const UTF8_ENCODER = new TextEncoder();
/** RFC 2046 §5.1.1 maximum boundary length — conservative ceiling for client/action checks. */
const CONSERVATIVE_BOUNDARY_LENGTH = 70;

export type ApplicationFieldKey =
  | "owner_name"
  | "owner_phone"
  | "owner_email"
  | "owner_password"
  | "name"
  | "company_name"
  | "city"
  | "address"
  | "phone"
  | "description"
  | "latitude"
  | "longitude"
  | "preferred_plan"
  | "logo";

export type ApplicationFieldErrorCode =
  | "required"
  | "max_length"
  | "min_length"
  | "invalid_email"
  | "invalid_number"
  | "pair_required"
  | "lat_range"
  | "lng_range"
  | "invalid_plan"
  | "invalid_logo_type"
  | "logo_exceeds_backend_limit"
  | "logo_exceeds_transport_budget"
  | "request_exceeds_transport_budget";

export type ApplicationFieldErrors = Partial<
  Record<ApplicationFieldKey, ApplicationFieldErrorCode>
>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DECIMAL_RE = /^-?\d+(?:\.\d+)?$/;

export function isAllowedPreferredPlan(value: string): value is PreferredPlan {
  return (ALLOWED_PREFERRED_PLANS as readonly string[]).includes(value);
}

export function validateLogoFile(
  file: { readonly type: string; readonly size: number; readonly name?: string } | null
): ApplicationFieldErrorCode | null {
  if (!file) {
    return null;
  }
  const normalizedType = file.type.trim().toLowerCase();
  const hasAllowedExt =
    typeof file.name === "string" &&
    /\.(?:jpe?g|png|webp)$/i.test(file.name.trim());
  if (!ALLOWED_LOGO_MIME_TYPES.has(normalizedType) && !(normalizedType === "" && hasAllowedExt)) {
    return "invalid_logo_type";
  }
  if (file.size <= 0) {
    return "invalid_logo_type";
  }
  if (file.size > LOGO_LARAVEL_MAX_BYTES) {
    return "logo_exceeds_backend_limit";
  }
  if (file.size > LOGO_SAFE_UPLOAD_MAX_BYTES) {
    return "logo_exceeds_transport_budget";
  }
  return null;
}

export function validateVenueApplicationInput(
  fields: VenueApplicationFields,
  logo: { readonly type: string; readonly size: number; readonly name?: string } | null
): ApplicationFieldErrors {
  const errors: ApplicationFieldErrors = {};

  // Owner details (private — never confuse with venue public phone)
  const ownerName = fields.ownerName.trim();
  if (!ownerName) {
    errors.owner_name = "required";
  } else if (ownerName.length > 255) {
    errors.owner_name = "max_length";
  }

  // Preserve leading zeros strictly as strings (never coerce to Number!)
  const ownerPhone = fields.ownerPhone.trim();
  if (!ownerPhone) {
    errors.owner_phone = "required";
  } else if (ownerPhone.length > 20) {
    errors.owner_phone = "max_length";
  }

  const ownerEmail = fields.ownerEmail.trim();
  if (!ownerEmail) {
    errors.owner_email = "required";
  } else if (ownerEmail.length > 255) {
    errors.owner_email = "max_length";
  } else if (!EMAIL_RE.test(ownerEmail)) {
    errors.owner_email = "invalid_email";
  }

  if (!fields.ownerPassword) {
    errors.owner_password = "required";
  } else if (fields.ownerPassword.length < 8) {
    errors.owner_password = "min_length";
  }

  // Venue details
  const venueName = fields.name.trim();
  if (!venueName) {
    errors.name = "required";
  } else if (venueName.length > 255) {
    errors.name = "max_length";
  }

  if (fields.companyName.trim().length > 255) {
    errors.company_name = "max_length";
  }

  const city = fields.city.trim();
  if (!city) {
    errors.city = "required";
  } else if (city.length > 100) {
    errors.city = "max_length";
  }

  // Required string at Laravel c4b9b20 TenantRegisterRequest!
  const address = fields.address.trim();
  if (!address) {
    errors.address = "required";
  }

  const venuePhone = fields.phone.trim();
  if (!venuePhone) {
    errors.phone = "required";
  } else if (venuePhone.length > 20) {
    errors.phone = "max_length";
  }

  // Optional paired coordinates
  const latStr = fields.latitude.trim();
  const lngStr = fields.longitude.trim();
  if (latStr && !lngStr) {
    errors.longitude = "pair_required";
  } else if (!latStr && lngStr) {
    errors.latitude = "pair_required";
  } else if (latStr && lngStr) {
    if (!DECIMAL_RE.test(latStr)) {
      errors.latitude = "invalid_number";
    } else {
      const lat = Number(latStr);
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
        errors.latitude = "lat_range";
      }
    }
    if (!DECIMAL_RE.test(lngStr)) {
      errors.longitude = "invalid_number";
    } else {
      const lng = Number(lngStr);
      if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
        errors.longitude = "lng_range";
      }
    }
  }

  if (fields.preferredPlan && !isAllowedPreferredPlan(fields.preferredPlan)) {
    errors.preferred_plan = "invalid_plan";
  }

  const logoErr = validateLogoFile(logo);
  if (logoErr) {
    errors.logo = logoErr;
  }

  return errors;
}

/**
 * Builds the multipart FormData matching TenantRegisterRequest field names verbatim.
 * Preserves phone strings with leading zeros and omits empty optional fields.
 */
export function buildTenantRegisterFormData(
  fields: VenueApplicationFields,
  logo: File | null
): FormData {
  const fd = new FormData();
  fd.set("owner_name", fields.ownerName.trim());
  fd.set("owner_phone", fields.ownerPhone.trim());
  fd.set("owner_email", fields.ownerEmail.trim());
  fd.set("owner_password", fields.ownerPassword);

  fd.set("name", fields.name.trim());
  fd.set("city", fields.city.trim());
  fd.set("address", fields.address.trim());
  fd.set("phone", fields.phone.trim());

  if (fields.companyName.trim()) {
    fd.set("company_name", fields.companyName.trim());
  }
  if (fields.description.trim()) {
    fd.set("description", fields.description.trim());
  }
  if (fields.latitude.trim() && fields.longitude.trim()) {
    fd.set("latitude", fields.latitude.trim());
    fd.set("longitude", fields.longitude.trim());
  }
  if (fields.preferredPlan && isAllowedPreferredPlan(fields.preferredPlan)) {
    fd.set("preferred_plan", fields.preferredPlan);
  }
  if (logo) {
    fd.set("logo", logo);
  }
  return fd;
}

function utf8ByteLength(value: string): number {
  return UTF8_ENCODER.encode(value).byteLength;
}

/**
 * Estimates the exact HTTP multipart/form-data wire byte length for ALL entries
 * inside a FormData payload, accounting for multibyte UTF-8 text, filenames,
 * content types, CRLF delimiters, and multipart boundaries.
 */
export function estimateMultipartBodyBytes(
  formData: FormData,
  boundaryLength: number = CONSERVATIVE_BOUNDARY_LENGTH
): number {
  const safeBoundaryLen = Math.max(16, Math.trunc(boundaryLength));
  // "--" + boundary + "\r\n"
  const partBoundaryBytes = 2 + safeBoundaryLen + 2;
  let total = 0;

  for (const [key, value] of formData.entries()) {
    total += partBoundaryBytes;
    const escapedKey = key.replace(/"/g, "%22").replace(/\r|\n/g, " ");
    if (typeof value === "string") {
      total += utf8ByteLength(`Content-Disposition: form-data; name="${escapedKey}"\r\n\r\n`);
      total += utf8ByteLength(value);
      total += 2; // "\r\n"
    } else {
      const escapedName = (value.name || "blob").replace(/"/g, "%22").replace(/\r|\n/g, " ");
      const contentType = value.type || "application/octet-stream";
      total += utf8ByteLength(
        `Content-Disposition: form-data; name="${escapedKey}"; filename="${escapedName}"\r\nContent-Type: ${contentType}\r\n\r\n`
      );
      total += value.size;
      total += 2; // "\r\n"
    }
  }

  // Closing boundary: "--" + boundary + "--\r\n"
  total += 2 + safeBoundaryLen + 4;
  return total;
}

/**
 * Validates the aggregate multipart request size against the approved
 * 4,500,000-byte total transport budget (including framing and multibyte text).
 */
export function validateAggregateMultipartBudget(
  formData: FormData,
  boundaryLength?: number
): ApplicationFieldErrorCode | null {
  return estimateMultipartBodyBytes(formData, boundaryLength) > MULTIPART_TRANSPORT_MAX_BYTES
    ? "request_exceeds_transport_budget"
    : null;
}
