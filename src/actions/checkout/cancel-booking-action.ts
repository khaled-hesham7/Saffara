"use server";

import { getCurrentUser } from "@/data/identity/get-current-user";
import {
  defaultCancelBookingDeps,
  runCancelBooking,
  type CancelBookingActionResult,
  type CancelBookingInput,
} from "@/features/checkout/server/cancel-booking-core";
import { revalidatePitchAfterCheckout } from "@/revalidate/discovery";
import { verifyServerActionOrigin } from "@/server/csrf";
import { resolveServerApiConfig } from "@/server/env";
import { readServerSession } from "@/server/session";

/**
 * Thin D33 `"use server"` wrapper for Player 4b booking cancellation (`A50`).
 * Never exposes test overrides or accepts refund/amount/period parameters.
 */
export async function cancelBookingAction(
  input: CancelBookingInput
): Promise<CancelBookingActionResult> {
  return runCancelBooking(input, {
    ...defaultCancelBookingDeps,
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
