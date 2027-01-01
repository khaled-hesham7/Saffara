"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { logoutAction } from "@/actions/auth/logout-action";
import { Button, InlineAlert } from "@/components/suffara";
import { localizePath } from "@/features/discovery/utils";
import { clearGuestSelectionDraft } from "@/features/discovery/selection-draft";
import type { Locale } from "@/i18n/config";
import { getAuthCopy } from "../copy";
import type { ClientIdentitySummary, PostAuthDestination } from "../types";

/** Broadcasts ONLY an event kind (zero user/account data!) across open tabs. */
export function broadcastAuthEvent(type: "signed_in" | "signed_out"): void {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return;
  }
  try {
    const ch = new BroadcastChannel("suffara_auth_events");
    ch.postMessage({ type });
    ch.close();
  } catch {
    // Ignore unsupported environments
  }
}

export interface AccessOutcomePanelProps {
  locale: Locale;
  identity: ClientIdentitySummary;
  destination: PostAuthDestination;
  /** Removes outer card border/shadow when embedded inside AuthSplitShell. */
  embedded?: boolean;
  /** Called ONLY when local session clearance is confirmed (never on refusal/failure). */
  onSignedOut?: (uncertain: boolean) => void;
}

export function AccessOutcomePanel({
  locale,
  identity,
  destination,
  embedded = false,
  onSignedOut,
}: AccessOutcomePanelProps) {
  const copy = getAuthCopy(locale);
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [logoutNotice, setLogoutNotice] = useState<{
    tone: "danger" | "warning";
    title: string;
    body: string;
  } | null>(null);
  const lockRef = useRef(false);

  const handleLogout = async () => {
    if (lockRef.current || signingOut) return;
    lockRef.current = true;
    setSigningOut(true);
    setLogoutNotice(null);
    try {
      const res = await logoutAction();
      if (!res.ok || !res.localCleared) {
        // Truthful refusal: DO NOT broadcast signed_out or claim local clearance!
        setLogoutNotice({
          tone: "danger",
          title: copy.logoutFailedTitle,
          body: copy.logoutFailedBody,
        });
        return;
      }
      clearGuestSelectionDraft();
      broadcastAuthEvent("signed_out");
      onSignedOut?.(res.uncertain);
      router.refresh();
    } catch {
      // Request failed before server confirmed clearance: never falsely claim success!
      setLogoutNotice({
        tone: "danger",
        title: copy.logoutFailedTitle,
        body: copy.logoutFailedBody,
      });
    } finally {
      lockRef.current = false;
      setSigningOut(false);
    }
  };

  let alertTone: "info" | "warning" = "info";
  let outcomeTitle = copy.signedInTitle;
  let outcomeBody = "";

  if (destination.kind === "owner_billing_restricted") {
    alertTone = "warning";
    outcomeTitle =
      destination.billingStatus === "suspended"
        ? copy.ownerBillingSuspendedTitle
        : copy.ownerBillingAwaitingTitle;
    outcomeBody = copy.ownerBillingBody;
  } else if (destination.kind === "restricted_subscription_checkout") {
    alertTone = "warning";
    outcomeTitle = copy.restrictedNeutralTitle;
    outcomeBody = copy.restrictedNeutralBody;
  } else if (destination.kind === "staff_contact_owner") {
    alertTone = "warning";
    outcomeTitle = copy.staffContactOwnerTitle;
    outcomeBody = `${copy.staffContactOwnerBody} ${copy.staffContactOwnerNote}`;
  } else if (destination.kind === "deferred_milestone") {
    outcomeTitle =
      destination.role === "super_admin"
        ? copy.deferredAdminTitle
        : copy.deferredPartnerTitle;
    outcomeBody =
      destination.role === "super_admin"
        ? copy.deferredAdminBody
        : copy.deferredPartnerBody;
  }

  return (
    <section
      className={
        embedded
          ? "w-full space-y-5"
          : "mx-auto max-w-[36rem] space-y-5 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6 sm:p-8"
      }
      style={embedded ? undefined : { boxShadow: "var(--sf-shadow-nav)" }}
    >
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[var(--sf-action)]">
          <span
            aria-hidden="true"
            className="inline-block h-[2px] w-6 bg-[var(--sf-action)]"
          />
          <span>
            {destination.kind === "restricted_subscription_checkout"
              ? copy.restrictedNeutralTitle
              : copy.roleNames[identity.role]}
          </span>
        </div>
        <h1 className="text-2xl font-extrabold text-[var(--sf-text)] sm:text-3xl">
          {outcomeTitle}
        </h1>
        {outcomeBody ? (
          <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-base">
            {outcomeBody}
          </p>
        ) : null}
      </div>

      {logoutNotice ? (
        <InlineAlert
          tone={logoutNotice.tone}
          title={logoutNotice.title}
          description={logoutNotice.body}
        />
      ) : null}

      <dl className="grid grid-cols-1 gap-3 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-4 sm:grid-cols-2">
        {destination.kind !== "restricted_subscription_checkout" ? (
          <>
            <div>
              <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.nameLabel}</dt>
              <dd dir="auto" className="mt-0.5 text-sm font-bold text-[var(--sf-text)]">
                {identity.name ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.signedInRoleLabel}</dt>
              <dd className="mt-0.5 text-sm font-bold text-[var(--sf-text)]">
                {copy.roleNames[identity.role]}
              </dd>
            </div>
          </>
        ) : null}
        {identity.tenantName ? (
          <div className="sm:col-span-2">
            <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.signedInVenueLabel}</dt>
            <dd className="mt-0.5 text-sm font-bold text-[var(--sf-text)]">
              <bdi dir="auto">{identity.tenantName}</bdi>
            </dd>
          </div>
        ) : null}
        {destination.kind === "restricted_subscription_checkout" ? (
          <div className="sm:col-span-2">
            <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.venueStatusLabel}</dt>
            <dd className="mt-0.5 text-sm font-semibold text-[var(--sf-text)]">
              {destination.billingStatus === "suspended"
                ? copy.outcomes.suspended.title
                : copy.outcomes.awaiting_payment.title}
            </dd>
          </div>
        ) : null}
        {identity.role === "tenant_owner" &&
        destination.kind === "owner_billing_restricted" &&
        destination.subscription ? (
          <>
            <div>
              <dt className="text-xs text-[var(--sf-text-secondary)]">
                {copy.ownerBillingPriceLabel}
              </dt>
              <dd className="sf-tabular mt-0.5 text-sm font-bold text-[var(--sf-text)]">
                {destination.subscription.price !== null &&
                destination.subscription.price !== undefined
                  ? `${destination.subscription.price} ${destination.subscription.currency}`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--sf-text-secondary)]">
                {copy.ownerBillingExpiryLabel}
              </dt>
              <dd dir="ltr" className="sf-tabular mt-0.5 text-sm font-bold text-[var(--sf-text)] text-start">
                {destination.subscription.expiresAt ?? copy.ownerBillingNoExpiry}
              </dd>
            </div>
          </>
        ) : null}
      </dl>

      {destination.kind === "staff_contact_owner" ? (
        <InlineAlert
          tone={alertTone}
          title={copy.staffContactOwnerTitle}
          description={copy.staffContactOwnerNote}
        />
      ) : null}

      <div className="flex flex-wrap items-center gap-3 pt-1">
        {identity.role === "player" && destination.kind === "redirect" ? (
          <Link
            href={localizePath(locale, "/bookings")}
            className="inline-flex min-h-[48px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-6 text-sm font-bold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
          >
            {locale === "ar" ? "حجوزاتي" : "My bookings"}
          </Link>
        ) : null}
        <Link
          href={localizePath(locale, "/explore")}
          className={
            identity.role === "player" && destination.kind === "redirect"
              ? "inline-flex min-h-[48px] items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-5 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
              : "inline-flex min-h-[48px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-6 text-sm font-bold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
          }
        >
          {copy.goToExplore}
        </Link>
        {identity.role !== "player" ? (
          <Link
            href={localizePath(locale, "/for-venues")}
            className="inline-flex min-h-[48px] items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-5 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
          >
            {copy.goToForVenues}
          </Link>
        ) : null}
        <Button
          type="button"
          variant="outline"
          disabled={signingOut}
          onClick={handleLogout}
        >
          {signingOut ? copy.signingOutButton : copy.signOutButton}
        </Button>
      </div>
    </section>
  );
}