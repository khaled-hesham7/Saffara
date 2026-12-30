"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { registerPlayerAction } from "@/actions/auth/register-player-action";
import { Button, InlineAlert, TextField } from "@/components/suffara";
import { localizePath } from "@/features/discovery/utils";
import type { Locale } from "@/i18n/config";
import { getAuthCopy } from "../copy";
import { buildAuthHref } from "../routing";
import type {
  AuthOutcomeKind,
  ClientIdentitySummary,
  PostAuthDestination,
} from "../types";
import {
  validatePlayerRegisterField,
  validatePlayerRegisterInput,
  type RegisterFieldKey,
} from "../validators";
import { AccessOutcomePanel, broadcastAuthEvent } from "./AccessOutcomePanel";

const FIELD_ORDER: readonly RegisterFieldKey[] = ["name", "phone", "email", "password"];

export interface RegisterPlayerFormProps {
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
 * Outer wrapper keeps uncertain-logout notices visible even after the signed-in
 * panel unmounts and server props transition back to `anonymous`.
 * Keying the inner form by `serverKey` clears stale state & discards delayed responses.
 */
export function RegisterPlayerForm(props: RegisterPlayerFormProps) {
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
    <RegisterPlayerFormSessionView
      key={serverKey}
      {...props}
      logoutNotice={visibleLogoutNotice}
      onSetLogoutNotice={(notice) =>
        setLogoutState(notice ? { notice, fromKey: serverKey } : null)
      }
    />
  );
}

interface RegisterPlayerFormSessionViewProps extends RegisterPlayerFormProps {
  readonly logoutNotice: LogoutNotice | null;
  readonly onSetLogoutNotice: (notice: LogoutNotice | null) => void;
}

function RegisterPlayerFormSessionView({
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
}: RegisterPlayerFormSessionViewProps) {
  const copy = getAuthCopy(locale);
  const router = useRouter();
  const mountedRef = useRef(true);
  const lockRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<RegisterFieldKey, string>>>({});
  const [touched, setTouched] = useState<Partial<Record<RegisterFieldKey, boolean>>>({});
  const [banner, setBanner] = useState<{
    tone: "danger" | "warning" | "info";
    title: string;
    body: string;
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
  const [signedInCleared, setSignedInCleared] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const effectiveSignedIn = signedInCleared ? null : initialSignedIn;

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
          setSignedInCleared(true);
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

  const focusFirst = (errs: Partial<Record<RegisterFieldKey, string>>) => {
    const firstKey = FIELD_ORDER.find((k) => Boolean(errs[k]));
    if (firstKey) {
      requestAnimationFrame(() => document.getElementById(`s08-${firstKey}`)?.focus());
    }
  };

  const validateSingle = (field: RegisterFieldKey, value: string) => {
    const code = validatePlayerRegisterField(field, value);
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
    setTouched({ name: true, phone: true, email: true, password: true });
    const rawErrs = validatePlayerRegisterInput({ name, phone, email, password });
    if (Object.keys(rawErrs).length > 0) {
      const translated: Partial<Record<RegisterFieldKey, string>> = {};
      for (const [k, code] of Object.entries(rawErrs) as Array<[RegisterFieldKey, string]>) {
        if (code in copy.fieldErrors) {
          translated[k] = copy.fieldErrors[code as keyof typeof copy.fieldErrors];
        }
      }
      setFieldErrors(translated);
      setBanner({
        tone: "danger",
        title: copy.registerErrorSummaryTitle,
        body: Object.values(translated).filter(Boolean).join(" · "),
      });
      focusFirst(translated);
      return;
    }

    lockRef.current = true;
    setSubmitting(true);
    setFieldErrors({});

    try {
      const res = await registerPlayerAction({
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        password,
        locale,
        returnTo: returnTo ?? null,
      });

      if (!mountedRef.current) return;

      if (res.ok && res.destination) {
        setPassword("");
        broadcastAuthEvent("signed_in");
        const href =
          res.destination.kind === "redirect"
            ? res.destination.href
            : localizePath(locale, "/explore");
        router.push(href);
        router.refresh();
        return;
      }

      setPassword("");

      const nextErrs: Partial<Record<RegisterFieldKey, string>> = {};
      if (res.fieldErrors) {
        for (const [k, msgs] of Object.entries(res.fieldErrors)) {
          const firstMsg = msgs?.[0];
          if (!firstMsg) continue;
          if (k === "email" && /taken|registered|unique/i.test(firstMsg)) {
            nextErrs.email = copy.dupEmailError;
          } else if (k === "phone" && /taken|registered|unique/i.test(firstMsg)) {
            nextErrs.phone = copy.dupPhoneError;
          } else if (firstMsg in copy.fieldErrors) {
            nextErrs[k as RegisterFieldKey] =
              copy.fieldErrors[firstMsg as keyof typeof copy.fieldErrors];
          } else {
            nextErrs[k as RegisterFieldKey] = firstMsg;
          }
        }
        setFieldErrors(nextErrs);
      }

      const key = (res.outcome === "active" ? "unverified_identity" : res.outcome) as Exclude<
        AuthOutcomeKind,
        "active"
      >;
      const mapped = copy.outcomes[key] ?? copy.outcomes.network_error;
      setBanner({
        tone:
          key === "network_error" || key === "rate_limited"
            ? "warning"
            : key === "config_error"
            ? "info"
            : "danger",
        title: mapped.title,
        body: Object.values(nextErrs).filter(Boolean).join(" · ") || mapped.body,
      });
      focusFirst(nextErrs);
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
          <span>{copy.registerEyebrow}</span>
        </div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[var(--sf-text)] sm:text-[1.875rem]">
          {copy.registerTitle}
        </h1>
        <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)]">
          {copy.registerSubtitle}
        </p>
      </div>

      {isReviewMode ? (
        <InlineAlert
          tone="info"
          title={copy.reviewBannerTitle}
          description={copy.reviewBannerBody}
        />
      ) : null}

      <div className="rounded-[0.875rem] border border-[var(--sf-action)]/15 bg-[#F4F8F6] px-4 py-3 text-xs leading-relaxed text-[var(--sf-text-secondary)]">
        <strong className="text-[var(--sf-text)]">{copy.venueOwnerPrompt} </strong>
        {copy.venueOwnerGuidance}{" "}
        <Link
          href={localizePath(locale, "/for-venues/apply")}
          className="font-bold text-[var(--sf-action)] underline underline-offset-4"
        >
          {copy.venueOwnerApplyLink}
        </Link>
      </div>

      {logoutNotice ? (
        <InlineAlert
          tone={logoutNotice.tone}
          title={logoutNotice.title}
          description={logoutNotice.body}
        />
      ) : null}

      {banner ? (
        <InlineAlert
          tone={banner.tone}
          title={banner.title}
          description={banner.body}
        />
      ) : null}

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            id="s08-name"
            name="name"
            label={copy.nameLabel}
            value={name}
            autoComplete="name"
            required
            error={fieldErrors.name}
            onBlur={(e) => {
              setTouched((p) => ({ ...p, name: true }));
              validateSingle("name", e.target.value);
            }}
            onChange={(e) => {
              const val = e.target.value;
              setName(val);
              if (touched.name || fieldErrors.name) validateSingle("name", val);
            }}
          />

          <TextField
            id="s08-phone"
            name="phone"
            type="tel"
            inputMode="tel"
            dir="ltr"
            label={copy.phoneLabel}
            hint={copy.phoneHint}
            value={phone}
            autoComplete="tel"
            required
            error={fieldErrors.phone}
            onBlur={(e) => {
              setTouched((p) => ({ ...p, phone: true }));
              validateSingle("phone", e.target.value);
            }}
            onChange={(e) => {
              const val = e.target.value;
              setPhone(val);
              if (touched.phone || fieldErrors.phone) validateSingle("phone", val);
            }}
          />
        </div>

        <TextField
          id="s08-email"
          name="email"
          type="email"
          dir="ltr"
          label={copy.emailLabel}
          value={email}
          autoComplete="email"
          required
          error={fieldErrors.email}
          onBlur={(e) => {
            setTouched((p) => ({ ...p, email: true }));
            validateSingle("email", e.target.value);
          }}
          onChange={(e) => {
            const val = e.target.value;
            setEmail(val);
            if (touched.email || fieldErrors.email) validateSingle("email", val);
          }}
        />

        <div className="space-y-1.5">
          <TextField
            id="s08-password"
            name="password"
            type={showPassword ? "text" : "password"}
            label={copy.passwordLabel}
            hint={copy.passwordHintRegister}
            value={password}
            autoComplete="new-password"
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
          {submitting ? copy.creatingAccountButton : copy.createAccountButton}
        </Button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--sf-divider)] pt-5 text-sm">
        <p className="text-[var(--sf-text-secondary)]">
          {copy.haveAccountPrompt}{" "}
          <Link
            href={buildAuthHref(locale, "login", returnTo)}
            className="font-bold text-[var(--sf-action)] underline-offset-4 hover:underline"
          >
            {copy.signInLink}
          </Link>
        </p>
        <Link
          href={localizePath(locale, "/explore")}
          className="text-xs font-semibold text-[var(--sf-text-secondary)] underline-offset-4 hover:text-[var(--sf-action)] hover:underline"
        >
          {copy.browseGuestLink}
        </Link>
      </div>
    </section>
  );
}