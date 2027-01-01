import { assertServerOnly } from "@/server/assert-server";
import type { PlayerBooking } from "./adapters/booking-adapter";
import type { VerifiedTransferRecipient } from "./payment-types";

/**
 * Server-only provider for authoritative, verified transfer recipient details.
 *
 * VERIFIED LARAVEL 1f2f1b3 GAP:
 * None of the inspected player API responses (A42–A48) or Laravel configuration
 * files expose verified transfer recipient details (InstaPay address, IBAN, or
 * Vodafone Cash wallet number), nor whether funds go to the platform or the venue.
 *
 * Per PLAYER-3-PAYMENT.md, we MUST NOT infer recipient details from a venue phone
 * number, support contact, stored test account, or prior transaction.
 * Until an authoritative verified backend contract is provided, this function
 * intentionally returns an empty list, keeping transfer instructions and reference
 * submission disabled in both the UI and the Server Action.
 */
export function getVerifiedTransferRecipientsForBooking(
  _booking: Pick<PlayerBooking, "id" | "currency" | "venue">
): readonly VerifiedTransferRecipient[] {
  assertServerOnly("src/features/checkout/transfer-recipients.ts");
  void _booking;
  return [];
}
