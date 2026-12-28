"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { loginAction } from "@/actions/auth/login-action";
import { Button, InlineAlert, TextField } from "@/components/suffara";
import { localizePath } from "@/features/discovery/utils";
import { clearGuestSelectionDraft } from "@/features/discovery/selection-draft";
import type { Locale } from "@/i18n/config";
import { getAuthCopy } from "../copy";
import { buildAuthHref } from "../routing";
import type {
  AuthOutcomeKind,
  ClientIdentitySummary,
  PostAuthDestination,
} from "../types";
import {
  validateLoginField,
  validateLoginInput,
  type LoginFieldKey,
} from "../validators";
import { AccessOutcomePanel, broadcastAuthEvent } from "./AccessOutcomePanel";

export interface LoginFormProps {
  locale: Locale;
  returnTo?: string | null;
  isReviewMode: boolean;
  /** Removes outer card frame when rendered inside AuthSplitShell. */
  embedded?: boolean;
  initialExpired?: boolean;
  initialInvalidReason?: AuthOutcomeKind | null;
  initialNotice?: {
    readonly tone: "warning" | "info";
    readonly title: string;
    readonly body: string;
  } | null;
  initialSignedIn?: {
    readonly identity: ClientIdentitySummary;
    readonly destination: PostAuthDestination;
  } | null;
}

type LogoutNotice = {
  readonly tone: "info" | "warning";
  readonly title: string;
  readonly body: string;
};

function sessionKeyFor(
  state:
    | { readonly identity: ClientIdentitySummary; readonly destination: PostAuthDestination }
    | null
    | undefined
): string {
  if (!state) return "anon";
  return `${state.identity.id}:${state.identity.role}:${state.identity.tenantStatus ?? ""}:${state.destination.kind}`;
}

/**
 * Outer shell keeps persistent logout notices alive across `signedIn -> anon`
 * server refreshes, while keying the inner form by `serverKey` guarantees
 * React cleanly resets all state, sensitive inputs, and stale drafts on every
 * cross-tab sign-in, sign-out, or account switch (zero `setState` in effects).
 */
export function LoginForm(props: LoginFormProps) {
  const serverKey = sessionKeyFor(props.initialSignedIn);
  const [logoutState, setLogoutState] = useState<{
    readonly notice: LogoutNotice;
    readonly fromKey: string;
  } | null>(null);

  const visibleLogoutNotice =
    logoutState && (serverKey === "anon" || serverKey === logoutState.fromKey)
      ? logoutState.notice
      : null;

  return (
    <LoginFormSessionView
      key={serverKey}
      {...props}
      serverKey={serverKey}
      logoutNotice={visibleLogoutNotice}
      onSetLogoutNotice={(notice) =>
        setLogoutState(notice ? { notice, fromKey: serverKey } : null)
      }
    />
  );
}

interface LoginFormSessionViewProps extends LoginFormProps {
  readonly serverKey: string;
  readonly logoutNotice: LogoutNotice | null;
  readonly onSetLogoutNotice: (notice: LogoutNotice | null) => void;
}

function LoginFormSessionView({
  locale,
  returnTo,
  isReviewMode,
  embedded = false,
  initialExpired = false,
  initialInvalidReason = null,
  initialNotice = null,
  initialSignedIn = null,
  logoutNotice,
  onSetLogoutNotice,
}: LoginFormSessionViewProps) {
  const copy = getAuthCopy(locale);
  const router = useRouter();
  const mountedRef = useRef(true);
  const lockRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      // Discards any late in-flight login response after session key changes or unmount!
      mountedRef.current = false;
    };
  }, []);

  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<LoginFieldKey, string>>>({});
  const [touched, setTouched] = useState<Partial<Record<LoginFieldKey, boolean>>>({});
  const [banner, setBanner] = useState<{
    tone: "danger" | "warning" | "info";
    title: string;
    body: string;
    rejectionReason?: string | null;
  } | null>(() => {
    if (initialNotice) {
      return initialNotice;
    }
    if (initialExpired) {
      return {
        tone: "warning",
        title: copy.sessionExpiredTitle,
        body: copy.sessionExpiredBody,
      };
    }
    if (initialInvalidReason && initialInvalidReason !== "active") {
      const mapped = copy.outcomes[initialInvalidReason] ?? copy.outcomes.unverified_identity;
      return { tone: "danger", title: mapped.title, body: mapped.body };
    }
    return null;
  });
  const [submitting, setSubmitting] = useState(false);
  const [signedInOverride, setSignedInOverride] = useState<{
    readonly hasOverride: true;
    readonly value: {
      readonly identity: ClientIdentitySummary;
      readonly destination: PostAuthDestination;
    } | null;
  } | null>(null);

  const effectiveSignedIn = signedInOverride ? signedInOverride.value : initialSignedIn;

  if (effectiveSignedIn) {
    return (
      <AccessOutcomePanel
        locale={locale}
        identity={effectiveSignedIn.identity}
        destination={effectiveSignedIn.destination}
        embedded={embedded}
        onSignedOut={(uncertain) => {
          setPassword("");
          setFieldErrors({});
          setBanner(null);
          setSignedInOverride({ hasOverride: true, value: null });
          onSetLogoutNotice(
            uncertain
              ? {
                  tone: "warning",
                  title: copy.signedOutUncertainTitle,
                  body: copy.signedOutUncertainBody,
                }
              : {
                  tone: "info",
                  title: copy.signedOutConfirmed,
                  body: "",
                }
          );
        }}
      />
    );
  }

  const focusFirst = (errs: Partial<Record<LoginFieldKey, string>>) => {
    const first = errs.login ? "s07-login" : errs.password ? "s07-password" : null;
    if (first) {
      requestAnimationFrame(() => document.getElementById(first)?.focus());
    }
  };

  const validateSingle = (field: LoginFieldKey, value: string) => {
    const code = validateLoginField(field, value);
    setFieldErrors((prev) => ({
      ...prev,
      [field]: code ? copy.fieldErrors[code] : undefined,
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockRef.current || submitting) return;

    setBanner(null);
    onSetLogoutNotice(null);
    setTouched({ login: true, password: true });
    const errsRaw = validateLoginInput({ login, password });
    if (Object.keys(errsRaw).length > 0) {
      const translated: Partial<Record<LoginFieldKey, string>> = {};
      if (errsRaw.login) translated.login = copy.fieldErrors[errsRaw.login];
      if (errsRaw.password) translated.password = copy.fieldErrors[errsRaw.password];
      setFieldErrors(translated);
      setBanner({
        tone: "danger",
        title: copy.errorSummaryTitle,
        body: Object.values(translated).filter(Boolean).join(" · "),
      });
      focusFirst(translated);
      return;
    }

    lockRef.current = true;
    setSubmitting(true);
    setFieldErrors({});

    try {
      const res = await loginAction({
        login: login.trim(),
        password,
        locale,
        returnTo: returnTo ?? null,
      });

      if (!mountedRef.current) return;

      if (res.ok && res.identity && res.destination) {
        setPassword("");
        if (
          res.identity.role !== "player" ||
          res.identity.isBillingRestricted ||
          res.destination.kind !== "redirect"
        ) {
          clearGuestSelectionDraft();
        }
        broadcastAuthEvent("signed_in");
        if (res.destination.kind === "redirect") {
          router.push(res.destination.href);
          router.refresh();
          return;
        }
        setSignedInOverride({
          hasOverride: true,
          value: { identity: res.identity, destination: res.destination },
        });
        router.refresh();
        return;
      }

      setPassword("");

      if (res.fieldErrors) {
        const nextErrs: Partial<Record<LoginFieldKey, string>> = {};
        if (res.fieldErrors.login?.[0]) nextErrs.login = res.fieldErrors.login[0];
        if (res.fieldErrors.password?.[0]) nextErrs.password = res.fieldErrors.password[0];
        setFieldErrors(nextErrs);
      }

      const key = (res.outcome === "active" ? "unverified_identity" : res.outcome) as Exclude<
        AuthOutcomeKind,
        "active"
      >;
      const mapped = copy.outcomes[key] ?? copy.outcomes.network_error;
      const tone =
        key === "pending" ||
        key === "awaiting_payment" ||
        key === "network_error" ||
        key === "rate_limited"
          ? "warning"
          : key === "config_error"
          ? "info"
          : "danger";

      setBanner({
        tone,
        title: mapped.title,
        body: mapped.body,
        rejectionReason: res.rejectionReason ?? null,
      });
      focusFirst(res.fieldErrors?.login ? { login: "err" } : {});
    } catch {
      if (!mountedRef.current) return;
      setPassword("");
      setBanner({
        tone: "warning",
        title: copy.outcomes.network_error.title,
        body: copy.outcomes.network_error.body,
      });
    } finally {
      if (mountedRef.current) {
        lockRef.current = false;
        setSubmitting(false);
      }
    }
  };

  return (
    <section
      className={
        embedded
          ? "w-full space-y-5"
          : "mx-auto max-w-[28rem] space-y-6 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6 sm:p-8"
      }
      style={embedded ? undefined : { boxShadow: "var(--sf-shadow-nav)" }}
    >
      <div className="space-y-1.5">
        <div className="flex items-center gap-2 text-xs font-bold text-[var(--sf-action)]">
          <span
            aria-hidden="true"
            className="inline-block h-[2px] w-6 bg-[var(--sf-campaign-accent)]"
          />
          <span>{copy.loginEyebrow}</span>
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[var(--sf-text)] sm:text-[1.875rem]">
          {copy.loginTitle}
        </h1>
        <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
          {copy.loginSubtitle}
        </p>
      </div>

      {isReviewMode ? (
        <InlineAlert
          tone="info"
          title={copy.reviewBannerTitle}
          description={copy.reviewBannerBody}
        />
      ) : null}

      {logoutNotice ? (
        <div role="alert" aria-live="polite">
          <InlineAlert
            tone={logoutNotice.tone}
            title={logoutNotice.title}
            description={logoutNotice.body}
          />
        </div>
      ) : null}

      {banner ? (
        <div role="alert" aria-live="polite" className="space-y-2">
          <InlineAlert
            tone={banner.tone}
            title={banner.title}
            description={banner.body}
          />
          {banner.rejectionReason ? (
            <p className="rounded-[var(--sf-radius-control)] border border-[var(--sf-danger)] bg-[var(--sf-canvas)] px-4 py-2.5 text-sm text-[var(--sf-text)]">
              <span className="font-bold">{copy.rejectionReasonLabel} </span>
              <span dir="auto">{banner.rejectionReason}</span>
            </p>
          ) : null}
        </div>
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <TextField
          id="s07-login"
          name="login"
          label={copy.identifierLabel}
          placeholder={copy.identifierPlaceholder}
          value={login}
          autoComplete="username"
          dir="ltr"
          required
          error={fieldErrors.login}
          onBlur={(e) => {
            setTouched((p) => ({ ...p, login: true }));
            validateSingle("login", e.target.value);
          }}
          onChange={(e) => {
            const val = e.target.value;
            setLogin(val);
            if (touched.login || fieldErrors.login) validateSingle("login", val);
          }}
        />

        <div className="space-y-1.5">
          <TextField
            id="s07-password"
            name="password"
            type={showPassword ? "text" : "password"}
            label={copy.passwordLabel}
            hint={copy.passwordHintLogin}
            value={password}
            autoComplete="current-password"
            required
            error={fieldErrors.password}
            onBlur={(e) => {
              setTouched((p) => ({ ...p, password: true }));
              validateSingle("password", e.target.value);
            }}
            onChange={(e) => {
              const val = e.target.value;
              setPassword(val);
              if (touched.password || fieldErrors.password) validateSingle("password", val);
            }}
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            className="inline-flex min-h-[28px] items-center rounded-md px-1 text-xs font-bold text-[var(--sf-action)] underline-offset-4 hover:underline"
          >
            {showPassword ? copy.hidePassword : copy.showPassword}
          </button>
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          disabled={submitting}
        >
          {submitting ? copy.signingInButton : copy.signInButton}
        </Button>
      </form>

      <div className="space-y-3 border-t border-[var(--sf-divider)] pt-5 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[var(--sf-text-secondary)]">
            {copy.noAccountPrompt}{" "}
            <Link
              href={buildAuthHref(locale, "register", returnTo)}
              className="font-bold text-[var(--sf-action)] underline-offset-4 hover:underline"
            >
              {copy.createPlayerLink}
            </Link>
          </p>
          <Link
            href={localizePath(locale, "/explore")}
            className="text-xs font-semibold text-[var(--sf-text-secondary)] underline-offset-4 hover:text-[var(--sf-action)] hover:underline"
          >
            {copy.browseGuestLink}
          </Link>
        </div>
        <div className="rounded-[0.875rem] border border-[var(--sf-divider)] bg-[#F7FAF8] px-4 py-3 text-xs leading-relaxed text-[var(--sf-text-secondary)]">
          <span>{copy.venueOwnerPrompt} </span>
          <Link
            href={localizePath(locale, "/for-venues/apply")}
            className="font-bold text-[var(--sf-action)] underline underline-offset-4"
          >
            {copy.venueOwnerApplyLink}
          </Link>
        </div>
      </div>
    </section>
  );
}