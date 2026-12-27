"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { loginAction } from "@/actions/auth/login-action";
import { Button, InlineAlert, TextField } from "@/components/suffara";
import { localizePath } from "@/features/discovery/utils";
import type { Locale } from "@/i18n/config";
import { getAuthCopy } from "../copy";
import type {
  AuthOutcomeKind,
  PostAuthDestination,
  SafeUserIdentity,
} from "../types";
import { validateLoginInput, type LoginFieldKey } from "../validators";
import { AccessOutcomePanel, broadcastAuthEvent } from "./AccessOutcomePanel";

export interface LoginFormProps {
  locale: Locale;
  returnTo?: string | null;
  isReviewMode: boolean;
  initialExpired?: boolean;
  initialSignedIn?: {
    readonly identity: SafeUserIdentity;
    readonly destination: PostAuthDestination;
  } | null;
}

export function LoginForm({
  locale,
  returnTo,
  isReviewMode,
  initialExpired = false,
  initialSignedIn = null,
}: LoginFormProps) {
  const copy = getAuthCopy(locale);
  const router = useRouter();

  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<LoginFieldKey, string>>>({});
  const [banner, setBanner] = useState<{
    tone: "danger" | "warning" | "info";
    title: string;
    body: string;
    rejectionReason?: string | null;
  } | null>(
    initialExpired
      ? {
          tone: "warning",
          title: copy.sessionExpiredTitle,
          body: copy.sessionExpiredBody,
        }
      : null
  );
  const [submitting, setSubmitting] = useState(false);
  const [signedInState, setSignedInState] = useState<{
    identity: SafeUserIdentity;
    destination: PostAuthDestination;
  } | null>(initialSignedIn);

  const lockRef = useRef(false);

  if (signedInState) {
    return (
      <AccessOutcomePanel
        locale={locale}
        identity={signedInState.identity}
        destination={signedInState.destination}
        onSignedOut={(uncertain) => {
          setSignedInState(null);
          setBanner(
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lockRef.current || submitting) return;

    setBanner(null);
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
        login,
        password,
        locale,
        returnTo: returnTo ?? null,
      });

      if (res.ok && res.identity && res.destination) {
        // Clear password immediately from React memory
        setPassword("");
        broadcastAuthEvent("signed_in");
        if (res.destination.kind === "redirect") {
          router.push(res.destination.href);
          router.refresh();
          return;
        }
        setSignedInState({
          identity: res.identity,
          destination: res.destination,
        });
        router.refresh();
        return;
      }

      // Preserve identifier, CLEAR password on every failure!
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
        key === "pending" || key === "awaiting_payment" || key === "network_error" || key === "rate_limited"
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
      setPassword("");
      setBanner({
        tone: "warning",
        title: copy.outcomes.network_error.title,
        body: copy.outcomes.network_error.body,
      });
    } finally {
      lockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <section className="mx-auto max-w-[34rem] rounded-[var(--sf-radius-media)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6 sm:p-8 space-y-6">
      <div className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-wide text-[var(--sf-action)]">
          {copy.loginEyebrow}
        </p>
        <h1 className="text-2xl font-bold text-[var(--sf-text)] sm:text-3xl">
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
          onChange={(e) => {
            setLogin(e.target.value);
            if (fieldErrors.login) setFieldErrors((p) => ({ ...p, login: undefined }));
          }}
        />

        <div className="space-y-1">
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
            onChange={(e) => {
              setPassword(e.target.value);
              if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
            }}
          />
          <button
            type="button"
            onClick={() => setShowPassword((v) => !v)}
            className="text-xs font-semibold text-[var(--sf-action)] underline-offset-2 hover:underline"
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
        <p className="text-[var(--sf-text-secondary)]">
          {copy.noAccountPrompt}{" "}
          <Link
            href={localizePath(locale, "/register")}
            className="font-bold text-[var(--sf-action)] underline-offset-2 hover:underline"
          >
            {copy.createPlayerLink}
          </Link>
        </p>
        <p className="text-[var(--sf-text-secondary)]">
          {copy.venueOwnerPrompt}{" "}
          <Link
            href={localizePath(locale, "/for-venues/apply")}
            className="font-bold text-[var(--sf-action)] underline-offset-2 hover:underline"
          >
            {copy.venueOwnerApplyLink}
          </Link>
        </p>
        <p>
          <Link
            href={localizePath(locale, "/explore")}
            className="font-semibold text-[var(--sf-text)] underline-offset-2 hover:underline"
          >
            {copy.browseGuestLink}
          </Link>
        </p>
      </div>
    </section>
  );
}