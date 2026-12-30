import { getCurrentUser } from "@/data/identity/get-current-user";
import { getRestrictedCheckoutState } from "@/data/identity/get-restricted-checkout";
import type { Locale } from "@/i18n/config";
import { getAuthCopy } from "./copy";
import { resolvePostAuthDestination } from "./routing";
import {
  toClientIdentitySummary,
  type AuthOutcomeKind,
  type ClientIdentitySummary,
  type PostAuthDestination,
} from "./types";

export interface AuthPageSessionViewState {
  readonly initialSignedIn: {
    readonly identity: ClientIdentitySummary;
    readonly destination: PostAuthDestination;
  } | null;
  readonly initialExpired: boolean;
  readonly initialInvalidReason: AuthOutcomeKind | null;
  readonly initialNotice: {
    readonly tone: "warning" | "info";
    readonly title: string;
    readonly body: string;
  } | null;
}

/**
 * Shared server-only session-state resolver for BOTH /login (S07) and /register (S08).
 * - Never promotes restricted_checkout tokens to active players or calls A04 for them.
 * - Never grants access based on return_to.
 * - Exposes neutral recovery guidance when server cannot establish identity.
 */
export async function resolveAuthPageSessionState(
  lang: Locale,
  safeReturnTo: string | null
): Promise<AuthPageSessionViewState> {
  const copy = getAuthCopy(lang);
  const userState = await getCurrentUser();

  let initialSignedIn: AuthPageSessionViewState["initialSignedIn"] = null;
  let initialExpired = userState.status === "expired";
  let initialInvalidReason: AuthOutcomeKind | null =
    userState.status === "invalid" ? userState.reason : null;
  let initialNotice: AuthPageSessionViewState["initialNotice"] = null;

  if (userState.status === "authenticated") {
    initialSignedIn = {
      identity: toClientIdentitySummary(userState.identity),
      destination: resolvePostAuthDestination(userState.identity, lang, safeReturnTo),
    };
  } else if (userState.status === "restricted_checkout") {
    const checkout = await getRestrictedCheckoutState();
    if (checkout.status === "restricted") {
      initialSignedIn = {
        identity: {
          id: 0,
          name: null,
          role: "tenant_owner",
          tenantName: checkout.tenantName,
          tenantStatus: checkout.billingStatus,
          isBillingRestricted: true,
        },
        destination: {
          kind: "restricted_subscription_checkout",
          billingStatus: checkout.billingStatus,
          identityVerified: false,
        },
      };
    } else if (checkout.status === "activation_required") {
      initialNotice = {
        tone: "info",
        title: copy.restrictedActivatedTitle,
        body: copy.restrictedActivatedBody,
      };
    } else if (checkout.status === "expired") {
      initialExpired = true;
    } else if (checkout.status === "unavailable") {
      initialInvalidReason = null;
      initialNotice = {
        tone: "warning",
        title: copy.restrictedUnavailableTitle,
        body: copy.restrictedUnavailableBody,
      };
    }
  }

  return {
    initialSignedIn,
    initialExpired,
    initialInvalidReason,
    initialNotice,
  };
}
