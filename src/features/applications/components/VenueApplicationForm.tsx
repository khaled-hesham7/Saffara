"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  Button,
  InlineAlert,
  SelectField,
  TextField,
} from "@/components/suffara";
import type { Locale } from "@/i18n/config";
import { localizePath } from "@/features/discovery/utils";
import { submitVenueApplicationAction } from "@/actions/applications/submit-venue-application";
import { getApplicationCopy } from "../copy";
import type {
  ApplicationSimulationMode,
  PreferredPlan,
  TenantApplicationResult,
  VenueApplicationFields,
} from "../types";
import {
  buildTenantRegisterFormData,
  validateAggregateMultipartBudget,
  validateLogoFile,
  validateVenueApplicationInput,
  type ApplicationFieldKey,
} from "../validators";

export interface VenueApplicationFormProps {
  locale: Locale;
  isReviewMode: boolean;
}

const INITIAL_FIELDS: VenueApplicationFields = {
  ownerName: "",
  ownerPhone: "",
  ownerEmail: "",
  ownerPassword: "",
  name: "",
  companyName: "",
  city: "",
  address: "",
  phone: "",
  description: "",
  latitude: "",
  longitude: "",
  preferredPlan: "",
};

const FIELD_ORDER: readonly ApplicationFieldKey[] = [
  "owner_name",
  "owner_phone",
  "owner_email",
  "owner_password",
  "name",
  "city",
  "address",
  "phone",
  "company_name",
  "description",
  "latitude",
  "longitude",
  "preferred_plan",
  "logo",
];

function fieldIdFor(key: ApplicationFieldKey): string {
  return `s06-${key}`;
}

export function VenueApplicationForm({
  locale,
  isReviewMode,
}: VenueApplicationFormProps) {
  const copy = getApplicationCopy(locale);

  const [fields, setFields] = useState<VenueApplicationFields>(INITIAL_FIELDS);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const [showOptional, setShowOptional] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [step, setStep] = useState<"edit" | "review" | "pending">("edit");
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<ApplicationFieldKey, string>>>({});
  const [submitBanner, setSubmitBanner] = useState<{
    tone: "danger" | "warning" | "info";
    title: string;
    description: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingResult, setPendingResult] = useState<TenantApplicationResult | null>(null);
  const [simMode, setSimMode] = useState<ApplicationSimulationMode>("pending");

  const submittingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const summaryHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const pendingHeadingRef = useRef<HTMLHeadingElement | null>(null);

  useEffect(() => {
    return () => {
      if (logoPreviewUrl) {
        URL.revokeObjectURL(logoPreviewUrl);
      }
    };
  }, [logoPreviewUrl]);

  const updateField = <K extends keyof VenueApplicationFields>(
    key: K,
    value: VenueApplicationFields[K],
    errorKey: ApplicationFieldKey
  ) => {
    setFields((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[errorKey]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[errorKey];
        return next;
      });
    }
  };

  const focusFirstError = (errs: Partial<Record<ApplicationFieldKey, string>>) => {
    const firstKey = FIELD_ORDER.find((k) => Boolean(errs[k]));
    if (!firstKey) return;
    if (
      firstKey === "company_name" ||
      firstKey === "description" ||
      firstKey === "latitude" ||
      firstKey === "longitude"
    ) {
      setShowOptional(true);
    }
    requestAnimationFrame(() => {
      const el = document.getElementById(fieldIdFor(firstKey));
      if (el instanceof HTMLElement) {
        el.focus();
      }
    });
  };

  const handleLogoChange = (file: File | null) => {
    if (logoPreviewUrl) {
      URL.revokeObjectURL(logoPreviewUrl);
      setLogoPreviewUrl(null);
    }
    if (!file) {
      setLogoFile(null);
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next.logo;
        return next;
      });
      return;
    }

    const errCode = validateLogoFile(file);
    if (errCode) {
      // Keep invalid file rejected before submission with clear replace/remove controls
      setLogoFile(file);
      setFieldErrors((prev) => ({ ...prev, logo: copy.fieldErrors[errCode] }));
      return;
    }

    setLogoFile(file);
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.logo;
      return next;
    });
    if (typeof URL.createObjectURL === "function") {
      setLogoPreviewUrl(URL.createObjectURL(file));
    }
  };

  const handleRemoveLogo = () => {
    handleLogoChange(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const mapValidationErrors = (): Partial<Record<ApplicationFieldKey, string>> => {
    const rawErrs = validateVenueApplicationInput(fields, logoFile);
    const translated: Partial<Record<ApplicationFieldKey, string>> = {};
    for (const [k, code] of Object.entries(rawErrs) as Array<[ApplicationFieldKey, string]>) {
      if (code in copy.fieldErrors) {
        translated[k] = copy.fieldErrors[code as keyof typeof copy.fieldErrors];
      }
    }
    if (!translated.logo) {
      const fd = buildTenantRegisterFormData(fields, logoFile);
      const budgetErr = validateAggregateMultipartBudget(fd);
      if (budgetErr) {
        translated.logo = copy.requestTooLargeBody;
      }
    }
    return translated;
  };

  const handleReviewStep = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitBanner(null);
    const errs = mapValidationErrors();
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setSubmitBanner({
        tone: "danger",
        title: copy.errorSummaryTitle,
        description: Object.values(errs).filter(Boolean).join(" · "),
      });
      focusFirstError(errs);
      return;
    }
    setFieldErrors({});
    setStep("review");
    requestAnimationFrame(() => summaryHeadingRef.current?.focus());
  };

  const handleFinalSubmit = async () => {
    // Double-submission prevention
    if (submittingRef.current || isSubmitting) {
      return;
    }
    const errs = mapValidationErrors();
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setStep("edit");
      focusFirstError(errs);
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setSubmitBanner(null);

    try {
      const fd = buildTenantRegisterFormData(fields, logoFile);
      if (isReviewMode) {
        fd.set("review_sim_mode", simMode);
      }

      // Real D33 Server Action for A03 (handles text + optional logo within 4.5mb budget; never auto-retries)
      const payload = await submitVenueApplicationAction(fd);

      if (payload.ok && payload.data) {
        // Clear password from memory immediately on confirmed pending outcome!
        setFields((prev) => ({ ...prev, ownerPassword: "" }));
        setPendingResult(payload.data);
        setStep("pending");
        requestAnimationFrame(() => pendingHeadingRef.current?.focus());
        return;
      }

      const errCode = payload.error?.code;
      const errStatus = payload.error?.status;

      if (errStatus === 413 || errCode === "payload_too_large") {
        const isTotalBudget =
          Array.isArray(payload.error?.fieldErrors?.logo) &&
          payload.error.fieldErrors.logo.includes("request_exceeds_transport_budget");
        const sizeMsg = isTotalBudget ? copy.requestTooLargeBody : copy.payloadTooLargeBody;
        setFieldErrors({ logo: sizeMsg });
        setSubmitBanner({
          tone: "danger",
          title: copy.errorSummaryTitle,
          description: sizeMsg,
        });
        setStep("edit");
        focusFirstError({ logo: sizeMsg });
        return;
      }

      if (errStatus === 422 || errCode === "validation_error") {
        const apiFieldErrs = payload.error?.fieldErrors ?? {};
        const nextErrs: Partial<Record<ApplicationFieldKey, string>> = {};
        for (const [k, msgs] of Object.entries(apiFieldErrs)) {
          if (!Array.isArray(msgs) || msgs.length === 0) continue;
          const firstMsg = String(msgs[0]);
          if (k === "owner_email" && /taken|registered|unique/i.test(firstMsg)) {
            nextErrs.owner_email = copy.dupEmailServerError;
          } else if (k === "owner_phone" && /taken|registered|unique/i.test(firstMsg)) {
            nextErrs.owner_phone = copy.dupPhoneServerError;
          } else if (firstMsg in copy.fieldErrors) {
            nextErrs[k as ApplicationFieldKey] =
              copy.fieldErrors[firstMsg as keyof typeof copy.fieldErrors];
          } else {
            nextErrs[k as ApplicationFieldKey] = firstMsg;
          }
        }
        setFieldErrors(nextErrs);
        setSubmitBanner({
          tone: "danger",
          title: copy.errorSummaryTitle,
          description:
            Object.values(nextErrs).filter(Boolean).join(" · ") ||
            payload.error?.message ||
            copy.errorSummaryTitle,
        });
        setStep("edit");
        focusFirstError(nextErrs);
        return;
      }

      if (errStatus === 503 || errCode === "config_error") {
        setSubmitBanner({
          tone: "info",
          title: copy.unconfiguredTitle,
          description: copy.unconfiguredBody,
        });
        return;
      }

      if (
        errStatus === 504 ||
        errCode === "timeout" ||
        errCode === "network_error" ||
        errCode === "invalid_response"
      ) {
        setSubmitBanner({
          tone: "warning",
          title: copy.ambiguousTitle,
          description: `${copy.ambiguousBody} ${copy.manualRetryWarning}`,
        });
        return;
      }

      setSubmitBanner({
        tone: "danger",
        title: copy.ambiguousTitle,
        description: payload.error?.message || copy.ambiguousBody,
      });
    } catch (err) {
      // Deterministic framework 413 / body-size rejection MUST show the localized size error,
      // NOT the ambiguous timeout warning!
      const msg = err instanceof Error ? err.message : "";
      const statusCode =
        typeof err === "object" && err !== null && "statusCode" in err
          ? (err as { statusCode?: unknown }).statusCode
          : null;
      if (statusCode === 413 || /body exceeded .* limit|413|payload too large/i.test(msg)) {
        setFieldErrors({ logo: copy.requestTooLargeBody });
        setSubmitBanner({
          tone: "danger",
          title: copy.errorSummaryTitle,
          description: copy.requestTooLargeBody,
        });
        setStep("edit");
        focusFirstError({ logo: copy.requestTooLargeBody });
        return;
      }
      // Network interruption: NEVER auto-retry a write mutation!
      setSubmitBanner({
        tone: "warning",
        title: copy.ambiguousTitle,
        description: `${copy.ambiguousBody} ${copy.manualRetryWarning}`,
      });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  // Pending approval confirmation screen (NO login session, NO activation, NO trial countdown!)
  if (step === "pending" && pendingResult) {
    return (
      <section className="mx-auto max-w-[44rem] rounded-[var(--sf-radius-media)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6 sm:p-8 space-y-5">
        <span className="inline-flex rounded-[var(--sf-radius-xs)] bg-[var(--sf-accent)] px-3 py-1 text-xs font-bold text-[var(--sf-on-accent)]">
          {copy.pendingBadge}
        </span>

        <h2
          ref={pendingHeadingRef}
          tabIndex={-1}
          className="text-2xl font-bold text-[var(--sf-text)] outline-none sm:text-3xl"
        >
          {copy.pendingTitle}
        </h2>

        <p className="text-sm leading-relaxed text-[var(--sf-text-secondary)] sm:text-base">
          {copy.pendingBody}
        </p>

        <dl className="grid grid-cols-1 gap-3 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.pendingRefLabel}</dt>
            <dd className="sf-tabular mt-0.5 text-base font-bold text-[var(--sf-action)]">
              #{pendingResult.tenant.id}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.venueNameLabel}</dt>
            <dd dir="auto" className="mt-0.5 text-base font-bold text-[var(--sf-text)]">
              {pendingResult.tenant.name}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.pendingStatusLabel}</dt>
            <dd className="mt-0.5 text-sm font-bold text-[var(--sf-warning)]">
              {copy.pendingStatusValue}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.pendingOwnerStatusLabel}</dt>
            <dd className="mt-0.5 text-sm font-bold text-[var(--sf-text)]">
              {copy.pendingOwnerStatusValue}
            </dd>
          </div>
        </dl>

        <InlineAlert tone="info" title={copy.trialTitle} description={copy.pendingNoSessionNote} />

        <div className="flex flex-wrap gap-3 pt-2">
          <Link
            href={localizePath(locale, "/")}
            className="inline-flex min-h-[48px] items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-6 text-sm font-bold text-[var(--sf-on-action)] hover:bg-[var(--sf-action-hover)]"
          >
            {copy.pendingBackHome}
          </Link>
          <Link
            href={localizePath(locale, "/explore")}
            className="inline-flex min-h-[48px] items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-6 text-sm font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
          >
            {copy.pendingExplore}
          </Link>
        </div>
      </section>
    );
  }

  const planLabel = (plan: PreferredPlan | ""): string => {
    switch (plan) {
      case "subscription_only":
        return copy.planSubscription;
      case "commission_only":
        return copy.planCommission;
      case "hybrid":
        return copy.planHybrid;
      default:
        return copy.planNone;
    }
  };

  // Editable summary step — STRICTLY WITHOUT password!
  if (step === "review") {
    return (
      <section className="mx-auto max-w-[46rem] rounded-[var(--sf-radius-media)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-6 sm:p-8 space-y-5">
        <div className="space-y-1">
          <h2
            ref={summaryHeadingRef}
            tabIndex={-1}
            className="text-2xl font-bold text-[var(--sf-text)] outline-none"
          >
            {copy.summaryTitle}
          </h2>
          <p className="text-sm text-[var(--sf-text-secondary)]">{copy.summarySubtitle}</p>
        </div>

        {submitBanner ? (
          <InlineAlert
            tone={submitBanner.tone}
            title={submitBanner.title}
            description={submitBanner.description}
          />
        ) : null}

        <dl className="grid grid-cols-1 gap-4 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-5 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.ownerNameLabel}</dt>
            <dd dir="auto" className="text-sm font-bold text-[var(--sf-text)]">{fields.ownerName}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.ownerPhoneLabel}</dt>
            <dd dir="ltr" className="sf-tabular text-sm font-bold text-[var(--sf-text)] text-start">{fields.ownerPhone}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.ownerEmailLabel}</dt>
            <dd dir="ltr" className="text-sm font-bold text-[var(--sf-text)] text-start">{fields.ownerEmail}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.ownerPasswordLabel}</dt>
            <dd className="text-sm font-semibold text-[var(--sf-action)]">
              {copy.summaryPasswordHidden}
            </dd>
          </div>

          <div className="sm:col-span-2 border-t border-[var(--sf-divider)] pt-3" />

          <div>
            <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.venueNameLabel}</dt>
            <dd dir="auto" className="text-sm font-bold text-[var(--sf-text)]">{fields.name}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.cityLabel}</dt>
            <dd dir="auto" className="text-sm font-bold text-[var(--sf-text)]">{fields.city}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.addressLabel}</dt>
            <dd dir="auto" className="text-sm font-bold text-[var(--sf-text)]">{fields.address}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.venuePhoneLabel}</dt>
            <dd dir="ltr" className="sf-tabular text-sm font-bold text-[var(--sf-text)] text-start">{fields.phone}</dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.preferredPlanLabel}</dt>
            <dd className="text-sm font-semibold text-[var(--sf-text)]">{planLabel(fields.preferredPlan)}</dd>
          </div>
          {fields.companyName.trim() ? (
            <div>
              <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.companyNameLabel}</dt>
              <dd dir="auto" className="text-sm text-[var(--sf-text)]">{fields.companyName}</dd>
            </div>
          ) : null}
          {fields.latitude.trim() && fields.longitude.trim() ? (
            <div>
              <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.coordsTitle}</dt>
              <dd dir="ltr" className="sf-tabular text-sm text-[var(--sf-text)] text-start">
                {fields.latitude}, {fields.longitude}
              </dd>
            </div>
          ) : null}
          <div className="sm:col-span-2">
            <dt className="text-xs text-[var(--sf-text-secondary)]">{copy.logoLabel}</dt>
            <dd className="text-sm text-[var(--sf-text)]">
              {logoFile ? `${logoFile.name} (${Math.max(1, Math.round(logoFile.size / 1024))} KB)` : copy.summaryNoLogo}
            </dd>
          </div>
        </dl>

        {isReviewMode ? (
          <div className="rounded-[var(--sf-radius-control)] border border-dashed border-[var(--sf-warning)] bg-[var(--sf-canvas)] p-3.5">
            <label htmlFor="s06-sim-mode" className="mb-1.5 block text-xs font-bold text-[var(--sf-warning)]">
              {copy.simLabel}
            </label>
            <select
              id="s06-sim-mode"
              value={simMode}
              onChange={(e) => setSimMode(e.target.value as ApplicationSimulationMode)}
              className="min-h-[44px] w-full rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-3 text-sm text-[var(--sf-text)]"
            >
              <option value="pending">{copy.simPending}</option>
              <option value="duplicate_email">{copy.simDupEmail}</option>
              <option value="duplicate_phone">{copy.simDupPhone}</option>
              <option value="ambiguous_timeout">{copy.simTimeout}</option>
            </select>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-3 pt-1">
          <Button
            type="button"
            variant="primary"
            isPending={isSubmitting}
            onClick={() => void handleFinalSubmit()}
          >
            {isSubmitting ? copy.submittingButton : copy.submitButton}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={() => setStep("edit")}
          >
            {copy.summaryEditButton}
          </Button>
        </div>
      </section>
    );
  }

  return (
    <form
      onSubmit={handleReviewStep}
      noValidate
      className="mx-auto max-w-[44rem] space-y-8 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-5 sm:p-8"
    >
      {submitBanner ? (
        <InlineAlert
          tone={submitBanner.tone}
          title={submitBanner.title}
          description={submitBanner.description}
        />
      ) : null}

      {/* Section 1: Owner credentials & private contact */}
      <fieldset className="space-y-4">
        <legend className="text-lg font-extrabold text-[var(--sf-text)]">
          {copy.ownerSectionTitle}
        </legend>
        <p className="text-xs leading-relaxed text-[var(--sf-text-secondary)]">
          {copy.ownerSectionNote}
        </p>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            id={fieldIdFor("owner_name")}
            name="owner_name"
            required
            label={copy.ownerNameLabel}
            value={fields.ownerName}
            error={fieldErrors.owner_name}
            onChange={(e) => updateField("ownerName", e.target.value, "owner_name")}
          />

          <TextField
            id={fieldIdFor("owner_phone")}
            name="owner_phone"
            type="tel"
            inputMode="tel"
            dir="ltr"
            required
            label={copy.ownerPhoneLabel}
            hint={copy.ownerPhoneHint}
            value={fields.ownerPhone}
            error={fieldErrors.owner_phone}
            onChange={(e) => updateField("ownerPhone", e.target.value, "owner_phone")}
          />

          <TextField
            id={fieldIdFor("owner_email")}
            name="owner_email"
            type="email"
            inputMode="email"
            dir="ltr"
            required
            label={copy.ownerEmailLabel}
            value={fields.ownerEmail}
            error={fieldErrors.owner_email}
            onChange={(e) => updateField("ownerEmail", e.target.value, "owner_email")}
          />

          <div className="space-y-1.5">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <TextField
                  id={fieldIdFor("owner_password")}
                  name="owner_password"
                  type={showPassword ? "text" : "password"}
                  dir="ltr"
                  required
                  autoComplete="new-password"
                  label={copy.ownerPasswordLabel}
                  hint={copy.ownerPasswordHint}
                  value={fields.ownerPassword}
                  error={fieldErrors.owner_password}
                  onChange={(e) => updateField("ownerPassword", e.target.value, "owner_password")}
                />
              </div>
              <button
                type="button"
                aria-pressed={showPassword}
                aria-label={
                  showPassword
                    ? locale === "ar"
                      ? "إخفاء كلمة المرور"
                      : "Hide password"
                    : locale === "ar"
                    ? "إظهار كلمة المرور"
                    : "Show password"
                }
                onClick={() => setShowPassword((v) => !v)}
                className="sf-touch-target mt-[1.75rem] inline-flex shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-3 text-xs font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
              >
                {showPassword
                  ? locale === "ar"
                    ? "إخفاء"
                    : "Hide"
                  : locale === "ar"
                  ? "إظهار"
                  : "Show"}
              </button>
            </div>
          </div>
        </div>
      </fieldset>

      {/* Section 2: Venue information (public) — hairline sits ABOVE legend, never strikes through */}
      <div className="border-t border-[var(--sf-divider)] pt-6">
        <fieldset className="space-y-4">
          <legend className="mb-1 text-lg font-extrabold text-[var(--sf-text)]">
            {copy.venueSectionTitle}
          </legend>
        <p className="text-xs leading-relaxed text-[var(--sf-text-secondary)]">
          {copy.venueSectionNote}
        </p>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            id={fieldIdFor("name")}
            name="name"
            required
            label={copy.venueNameLabel}
            value={fields.name}
            error={fieldErrors.name}
            onChange={(e) => updateField("name", e.target.value, "name")}
          />

          <TextField
            id={fieldIdFor("city")}
            name="city"
            required
            label={copy.cityLabel}
            placeholder={copy.cityPlaceholder}
            value={fields.city}
            error={fieldErrors.city}
            onChange={(e) => updateField("city", e.target.value, "city")}
          />

          <div className="sm:col-span-2">
            <TextField
              id={fieldIdFor("address")}
              name="address"
              required
              label={copy.addressLabel}
              placeholder={copy.addressPlaceholder}
              value={fields.address}
              error={fieldErrors.address}
              onChange={(e) => updateField("address", e.target.value, "address")}
            />
          </div>

          <TextField
            id={fieldIdFor("phone")}
            name="phone"
            type="tel"
            inputMode="tel"
            dir="ltr"
            required
            label={copy.venuePhoneLabel}
            hint={copy.venuePhoneHint}
            value={fields.phone}
            error={fieldErrors.phone}
            onChange={(e) => updateField("phone", e.target.value, "phone")}
          />
        </div>

        {/* Collapsible optional venue details */}
        <div className="border-t border-[var(--sf-divider)] pt-3">
          <button
            type="button"
            aria-expanded={showOptional}
            onClick={() => setShowOptional((v) => !v)}
            className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[var(--sf-action)] hover:underline"
          >
            <span aria-hidden="true">{showOptional ? "−" : "+"}</span>
            <span>{showOptional ? copy.optionalToggleClose : copy.optionalToggleOpen}</span>
          </button>

          {showOptional ? (
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <TextField
                  id={fieldIdFor("company_name")}
                  name="company_name"
                  label={copy.companyNameLabel}
                  value={fields.companyName}
                  error={fieldErrors.company_name}
                  onChange={(e) => updateField("companyName", e.target.value, "company_name")}
                />
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label
                  htmlFor={fieldIdFor("description")}
                  className="block text-sm font-medium text-[var(--sf-text)]"
                >
                  {copy.descriptionLabel}
                </label>
                <textarea
                  id={fieldIdFor("description")}
                  name="description"
                  rows={3}
                  value={fields.description}
                  onChange={(e) => updateField("description", e.target.value, "description")}
                  className="w-full rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-3 py-2 text-sm text-[var(--sf-text)]"
                />
              </div>

              <div className="sm:col-span-2">
                <p className="text-xs font-semibold text-[var(--sf-text)]">{copy.coordsTitle}</p>
                <p className="text-xs text-[var(--sf-text-secondary)]">{copy.coordsHint}</p>
              </div>

              <TextField
                id={fieldIdFor("latitude")}
                name="latitude"
                inputMode="decimal"
                dir="ltr"
                label={copy.latitudeLabel}
                value={fields.latitude}
                error={fieldErrors.latitude}
                onChange={(e) => updateField("latitude", e.target.value, "latitude")}
              />
              <TextField
                id={fieldIdFor("longitude")}
                name="longitude"
                inputMode="decimal"
                dir="ltr"
                label={copy.longitudeLabel}
                value={fields.longitude}
                error={fieldErrors.longitude}
                onChange={(e) => updateField("longitude", e.target.value, "longitude")}
              />
            </div>
          ) : null}
        </div>
      </fieldset>

      </div>

      {/* Section 3: Optional plan preference & logo upload — hairline sits ABOVE legend, never strikes through */}
      <div className="border-t border-[var(--sf-divider)] pt-6">
        <fieldset className="space-y-4">
          <legend className="mb-1 text-lg font-extrabold text-[var(--sf-text)]">
            {copy.preferencesSectionTitle}
          </legend>

        <SelectField
          id={fieldIdFor("preferred_plan")}
          name="preferred_plan"
          label={copy.preferredPlanLabel}
          hint={copy.preferredPlanHint}
          value={fields.preferredPlan}
          error={fieldErrors.preferred_plan}
          onChange={(e) =>
            updateField(
              "preferredPlan",
              e.target.value as PreferredPlan | "",
              "preferred_plan"
            )
          }
          options={[
            { value: "", label: copy.planNone },
            { value: "subscription_only", label: copy.planSubscription },
            { value: "commission_only", label: copy.planCommission },
            { value: "hybrid", label: copy.planHybrid },
          ]}
        />

        <div className="space-y-2 border-t border-[var(--sf-divider)] pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor={fieldIdFor("logo")}
              className="text-sm font-medium text-[var(--sf-text)]"
            >
              {copy.logoLabel}
            </label>
            <span className="rounded-[var(--sf-radius-xs)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-2 py-0.5 text-[11px] font-semibold text-[var(--sf-text-secondary)]">
              {copy.logoOptionalBadge}
            </span>
          </div>
          <p className="text-xs text-[var(--sf-text-secondary)]">{copy.logoHint}</p>

          <input
            ref={fileInputRef}
            id={fieldIdFor("logo")}
            name="logo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-invalid={Boolean(fieldErrors.logo)}
            onChange={(e) => handleLogoChange(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-[var(--sf-text)] file:me-3 file:min-h-[44px] file:cursor-pointer file:rounded-[var(--sf-radius-control)] file:border file:border-[var(--sf-border-control)] file:bg-[var(--sf-canvas)] file:px-4 file:text-xs file:font-semibold file:text-[var(--sf-text)]"
          />

          {fieldErrors.logo ? (
            <p role="alert" className="text-xs font-semibold text-[var(--sf-danger)]">
              {fieldErrors.logo}
            </p>
          ) : null}

          {logoFile ? (
            <div className="flex flex-wrap items-center gap-3 rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-3">
              {logoPreviewUrl && !fieldErrors.logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={logoPreviewUrl}
                  alt={copy.logoPreviewAlt}
                  className="h-14 w-14 rounded-[var(--sf-radius-control)] object-cover"
                />
              ) : null}
              <div className="min-w-0 flex-1 text-xs">
                <p className="truncate font-semibold text-[var(--sf-text)]">{logoFile.name}</p>
                <p className="sf-tabular text-[var(--sf-text-secondary)]">
                  {Math.max(1, Math.round(logoFile.size / 1024))} KB
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {copy.logoReplace}
                </Button>
                <Button type="button" variant="quiet" onClick={handleRemoveLogo}>
                  {copy.logoRemove}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </fieldset>
      </div>

      <div className="flex flex-col-reverse gap-3 border-t border-[var(--sf-divider)] pt-6 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-[var(--sf-text-secondary)]">{copy.trialTitle}</p>
        <Button type="submit" variant="primary" size="lg" className="w-full sm:w-auto">
          {copy.reviewStepButton}
        </Button>
      </div>
    </form>
  );
}
