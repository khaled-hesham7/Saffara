"use server";

import { getCurrentUser } from "@/data/identity/get-current-user";
import {
  defaultSubmitPaymentDeps,
  runSubmitPaymentReference,
  type SubmitPaymentActionResult,
  type SubmitPaymentReferenceInput,
} from "@/features/checkout/server/submit-payment-core";
import { revalidatePitchAfterCheckout } from "@/revalidate/discovery";
import { verifyServerActionOrigin } from "@/server/csrf";
import { resolveServerApiConfig } from "@/server/env";
import { readServerSession } from "@/server/session";

/**
 * Thin D33 `"use server"` wrapper for Player 3 transfer reference submission (`A49`).
 * Accepts ONLY client-safe request fields — never exposes test or recipient overrides.
 */
export async function submitPaymentReferenceAction(
  input: SubmitPaymentReferenceInput
): Promise<SubmitPaymentActionResult> {
  return runSubmitPaymentReference(input, {
    ...defaultSubmitPaymentDeps,
    verifyOrigin: () => verifyServerActionOrigin(),
    readActivePlayerToken: async () => {
      const userState = await getCurrentUser();
      if (userState.status === "anonymous" || userState.status === "expired") {
        return { status: "unauthorized" };
      }
      if (
        userState.status === "restricted_checkout" ||
        (userState.status === "authenticated" &&
          (userState.identity.role !== "player" ||
            userState.identity.status !== "active"))
      ) {
        return { status: "forbidden" };
      }
      if (userState.status !== "authenticated") {
        return { status: "unauthorized" };
      }
      const session = await readServerSession();
      if (!session || session.m !== "live" || session.k !== "account") {
        return { status: "unauthorized" };
      }
      return { status: "ok", token: session.t };
    },
    isApiConfigured: () => resolveServerApiConfig().ok,
    revalidatePublicPitch: (pitchId) => revalidatePitchAfterCheckout(pitchId),
  });
}
