"use client";

import Link from "next/link";
import { Suspense, useRef, useState, type FormEvent } from "react";
import { LocaleSwitcher } from "@/components/foundation/LocaleSwitcher";
import {
  Button,
  CheckboxField,
  ConfirmDialog,
  CopyControl,
  DataTable,
  DirectionBadge,
  EmptyState,
  ErrorState,
  IconButton,
  InlineAlert,
  LoadingRegion,
  MoneyField,
  NumberField,
  PhoneField,
  PhoneIcon,
  PreviewSegmentedControl,
  RadioChoiceGroup,
  S04CallSummary,
  SelectField,
  Sheet,
  StatusBadge,
  TextField,
  TextLink,
  ToastNotice,
  WhistleMark,
  type DataTableColumn,
  type StatusTone,
} from "@/components/suffara";
import { getDirection, type Direction, type Locale } from "@/i18n/config";
import { formatCurrency, formatDate } from "@/lib/format";
import { formatMinorUnitsExact, parseExactDecimalInput } from "@/lib/money";
import {
  getFictionalS04Slots,
  getShowcaseCopy,
} from "./showcase-copy";

// Fictional showcase-only limit (400.00 EGP in piasters). NOT a global business rule.
const SHOWCASE_DEMO_MAX_MINOR_UNITS = 40_000;

interface DemoScheduleRow {
  readonly id: string;
  readonly timeRange: string;
  readonly actualDateIso: string;
  readonly isOvernight: boolean;
  readonly statusTone: StatusTone;
  readonly statusLabel: string;
  readonly customer: string;
  readonly price: number;
}

export function M02Showcase({
  locale,
  switchLabel,
}: {
  locale: Locale;
  switchLabel: string;
}) {
  const copy = getShowcaseCopy(locale);
  const s04Slots = getFictionalS04Slots(locale);
  const defaultDir = getDirection(locale);

  const [previewDir, setPreviewDir] = useState<Direction>(defaultDir);
  const [tokenSampleTheme, setTokenSampleTheme] = useState<"light" | "dark">("light");

  // Pending / duplicate-click lock demo
  const [pendingActive, setPendingActive] = useState(false);
  const [clickCount, setClickCount] = useState(0);
  const pendingTimerRef = useRef<number | null>(null);

  // Field / choice validation demo
  const nameInputRef = useRef<HTMLInputElement>(null);
  const depositInputRef = useRef<HTMLInputElement>(null);
  const paymentGroupRef = useRef<HTMLDivElement>(null);

  const [customerName, setCustomerName] = useState("محمد عبد الرحمن إبراهيم — فرقة الجمعة");
  const [phoneValue, setPhoneValue] = useState("01000000000");
  const [depositRaw, setDepositRaw] = useState("100");
  const [sportValue, setSportValue] = useState("football");
  const [paymentChoice, setPaymentChoice] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [touched, setTouched] = useState<{
    name?: boolean;
    deposit?: boolean;
    payment?: boolean;
  }>({});
  const [submitted, setSubmitted] = useState(false);

  // Table selection
  const [selectedRowId, setSelectedRowId] = useState<string>("row-0100");

  // Overlays
  const [sheetOpen, setSheetOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmDone, setConfirmDone] = useState(false);

  // Feedback
  const [toastOpen, setToastOpen] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const parsedDeposit = parseExactDecimalInput(depositRaw, {
    maxDecimals: 2,
    allowNegative: false,
  });

  const getNameError = () =>
    customerName.trim().length < 2 ? copy.textFieldError : undefined;

  const getDepositError = () => {
    if (parsedDeposit.status === "empty") {
      return copy.moneyFieldEmptyError;
    }
    if (parsedDeposit.status === "invalid") {
      return copy.moneyFieldFormatError;
    }
    if (
      parsedDeposit.minorUnits < 0 ||
      parsedDeposit.minorUnits > SHOWCASE_DEMO_MAX_MINOR_UNITS
    ) {
      return copy.moneyFieldError;
    }
    return undefined;
  };

  const getPaymentError = () =>
    paymentChoice === "" ? copy.paymentError : undefined;

  const nameError = submitted || touched.name ? getNameError() : undefined;
  const depositError = submitted || touched.deposit ? getDepositError() : undefined;
  const paymentError = submitted || touched.payment ? getPaymentError() : undefined;

  const exactBalanceMinorUnits =
    parsedDeposit.status === "valid" &&
    parsedDeposit.minorUnits >= 0 &&
    parsedDeposit.minorUnits <= SHOWCASE_DEMO_MAX_MINOR_UNITS
      ? SHOWCASE_DEMO_MAX_MINOR_UNITS - parsedDeposit.minorUnits
      : null;

  const handleValidateSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitted(true);

    if (getNameError()) {
      nameInputRef.current?.focus();
      return;
    }
    if (getDepositError()) {
      depositInputRef.current?.focus();
      return;
    }
    if (getPaymentError()) {
      const firstRadio = paymentGroupRef.current?.querySelector<HTMLInputElement>(
        'input[type="radio"]'
      );
      firstRadio?.focus();
    }
  };

  const demoRows: DemoScheduleRow[] = [
    {
      id: "row-2300",
      timeRange: "23:00–00:00",
      actualDateIso: "2026-12-24",
      isOvernight: false,
      statusTone: "recurring",
      statusLabel: copy.badges.recurring,
      customer:
        locale === "ar"
          ? "فريق شباب المعادي الأسبوعي (مثال طويل للالتفاف)"
          : "Maadi Weekly Group (long name wrapping test)",
      price: 350,
    },
    {
      id: "row-0000",
      timeRange: "00:00–01:00",
      actualDateIso: "2026-12-25",
      isOvernight: true,
      statusTone: "deposit",
      statusLabel: copy.badges.deposit,
      customer: locale === "ar" ? "أحمد سامي — 100 / 300" : "Ahmed Samy — 100 / 300",
      price: 400,
    },
    {
      id: "row-0100",
      timeRange: "01:00–02:00",
      actualDateIso: "2026-12-25",
      isOvernight: true,
      statusTone: "available",
      statusLabel: copy.badges.available,
      customer: "—",
      price: 400,
    },
    {
      id: "row-0200",
      timeRange: "02:00–03:00",
      actualDateIso: "2026-12-25",
      isOvernight: true,
      statusTone: "locked",
      statusLabel: copy.badges.locked,
      customer: locale === "ar" ? "مغلق للصيانة" : "Closed for maintenance",
      price: 0,
    },
  ];

  const columns: DataTableColumn<DemoScheduleRow>[] = [
    {
      key: "time",
      header: copy.colTime,
      isRowHeader: true,
      numeric: true,
      hideOnMobile: true,
      widthClass: "w-[132px]",
      render: (row) => <span className="sf-bidi-isolate sf-tabular">{row.timeRange}</span>,
    },
    {
      key: "date",
      header: copy.colDate,
      widthClass: "w-[140px]",
      render: (row) => (
        <span className="flex flex-col gap-0.5">
          <span>
            {formatDate(row.actualDateIso, locale, {
              weekday: "short",
              day: "numeric",
              month: "short",
            })}
          </span>
          {row.isOvernight ? (
            <span className="text-xs font-medium text-[var(--sf-info)]">
              D29
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: "status",
      header: copy.colStatus,
      hideOnMobile: true,
      widthClass: "w-[140px]",
      render: (row) => <StatusBadge tone={row.statusTone} label={row.statusLabel} compact />,
    },
    {
      key: "customer",
      header: copy.colCustomer,
      render: (row) => <span className="break-words">{row.customer}</span>,
    },
    {
      key: "price",
      header: copy.colPrice,
      align: "end",
      numeric: true,
      widthClass: "w-[116px]",
      render: (row) => (
        <span className="sf-bidi-isolate sf-tabular font-semibold">
          {formatCurrency(row.price, locale, "EGP")}
        </span>
      ),
    },
    {
      key: "action",
      header: copy.colAction,
      align: "end",
      widthClass: "w-[116px]",
      render: (row) => {
        const isSelected = selectedRowId === row.id;
        return (
          <Button
            variant={isSelected ? "primary" : "outline"}
            onClick={() => setSelectedRowId(row.id)}
          >
            {isSelected ? copy.tableSelectedBtn : copy.tableSelectBtn}
          </Button>
        );
      },
    },
  ];

  const handlePendingTest = () => {
    if (pendingActive) {
      return;
    }
    setClickCount((c) => c + 1);
    setPendingActive(true);
    if (pendingTimerRef.current !== null) {
      window.clearTimeout(pendingTimerRef.current);
    }
    pendingTimerRef.current = window.setTimeout(() => {
      setPendingActive(false);
    }, 1200);
  };

  return (
    <div dir={previewDir} className="min-h-screen bg-[var(--sf-canvas)] text-[var(--sf-text)]">
      <header
        className="static border-b border-[var(--sf-divider)] bg-[var(--sf-surface)] sm:sticky sm:top-0 sm:z-[var(--sf-z-header)]"
        style={{ boxShadow: "var(--sf-shadow-nav)" }}
      >
        <div className="mx-auto flex max-w-[var(--sf-container-workspace)] flex-wrap items-center justify-between gap-2 px-4 py-2 sm:gap-3 sm:px-6 sm:py-3 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] text-[var(--sf-on-action)] sm:h-10 sm:w-10">
              <WhistleMark className="h-5 w-5 sm:h-6 sm:w-6" />
            </span>
            <div className="min-w-0">
              <span className="sf-bidi-isolate block text-base font-bold leading-tight text-[var(--sf-text)]" lang="en">
                Suffara
              </span>
              <span className="hidden truncate text-xs text-[var(--sf-text-secondary)] sm:block">
                {copy.banner}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden sm:inline-flex">
              <DirectionBadge dir={previewDir} />
            </span>
            <PreviewSegmentedControl
              legend={copy.previewDirLegend}
              value={previewDir}
              onChange={setPreviewDir}
              options={[
                { value: "rtl", label: "RTL" },
                { value: "ltr", label: "LTR" },
              ]}
            />
            <Suspense
              fallback={
                <Link
                  href={locale === "ar" ? "/en" : "/"}
                  className="sf-touch-target inline-flex items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-4 text-sm font-semibold text-[var(--sf-text)]"
                >
                  {locale === "ar" ? "English" : "العربية"}
                </Link>
              }
            >
              <LocaleSwitcher currentLocale={locale} label={switchLabel} />
            </Suspense>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto max-w-[var(--sf-container-workspace)] space-y-10 px-4 py-8 sm:px-6 sm:py-10 lg:px-8"
      >
        <section className="space-y-3">
          <p className="inline-flex rounded-[var(--sf-radius-xs)] border border-[var(--sf-warning)] bg-[var(--sf-surface)] px-3 py-1 text-xs font-semibold text-[var(--sf-warning)]">
            {copy.banner}
          </p>
          <h1 className="max-w-[34ch] text-[1.625rem] font-bold leading-[1.4] text-[var(--sf-text)] sm:text-[2rem]">
            {copy.heading}
          </h1>
          <p className="max-w-[var(--sf-measure-reading)] text-base text-[var(--sf-text-secondary)]">
            {copy.lead}
          </p>
          <InlineAlert tone="warning" title={copy.scopeNotice} />
        </section>

        {/* 1. Tokens & Typography (isolated Light/Dark sample card) */}
        <section aria-labelledby="sec-tokens" className="sf-panel space-y-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 id="sec-tokens" className="text-xl font-semibold text-[var(--sf-text)]">
                {copy.tokensTitle}
              </h2>
              <p className="max-w-[var(--sf-measure-reading)] text-sm text-[var(--sf-text-secondary)]">
                {copy.tokensLead}
              </p>
            </div>
            <div className="flex flex-col items-start gap-1 sm:items-end">
              <PreviewSegmentedControl
                legend={copy.previewThemeLegend}
                value={tokenSampleTheme}
                onChange={setTokenSampleTheme}
                options={[
                  { value: "light", label: copy.themeLightLabel },
                  { value: "dark", label: copy.themeDarkLabel },
                ]}
              />
              <span className="text-xs text-[var(--sf-text-secondary)]">
                {copy.themeScopeNote}
              </span>
            </div>
          </div>

          <div
            data-theme={tokenSampleTheme}
            className="space-y-4 rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-canvas)] p-5 text-[var(--sf-text)]"
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {[
                { name: "canvas", bg: "var(--sf-canvas)", fg: "var(--sf-text)" },
                { name: "surface", bg: "var(--sf-surface)", fg: "var(--sf-text)" },
                { name: "selected", bg: "var(--sf-surface-selected)", fg: "var(--sf-text)" },
                { name: "action", bg: "var(--sf-action)", fg: "var(--sf-on-action)" },
                { name: "call", bg: "var(--sf-call)", fg: "var(--sf-on-call)" },
                { name: "accent", bg: "var(--sf-accent)", fg: "var(--sf-on-accent)" },
              ].map((s) => (
                <div
                  key={s.name}
                  className="flex h-16 items-end rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] p-2.5 text-xs font-semibold"
                  style={{ backgroundColor: s.bg, color: s.fg }}
                >
                  <span className="sf-bidi-isolate">{s.name}</span>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap items-baseline justify-between gap-4 border-t border-[var(--sf-divider)] pt-4">
              <p lang="ar" dir="rtl" className="sf-campaign-headline-ar text-xl">
                تحت الكشّافات — Alexandria
              </p>
              <p lang="en" dir="ltr" className="sf-campaign-headline-en text-3xl">
                Under the Floodlights
              </p>
            </div>
          </div>
        </section>

        {/* 2. Buttons, Copy, Links */}
        <section aria-labelledby="sec-buttons" className="sf-panel space-y-5 p-5 sm:p-6">
          <div className="space-y-1">
            <h2 id="sec-buttons" className="text-xl font-semibold text-[var(--sf-text)]">
              {copy.buttonsTitle}
            </h2>
            <p className="max-w-[var(--sf-measure-reading)] text-sm text-[var(--sf-text-secondary)]">
              {copy.buttonsLead}
            </p>
          </div>
          <div className="flex flex-wrap items-start gap-3">
            <Button variant="primary">{copy.btnPrimary}</Button>
            <Button variant="secondary" leadingIcon={<PhoneIcon className="h-4 w-4" />}>
              {copy.btnSecondary}
            </Button>
            <Button variant="outline">{copy.btnOutline}</Button>
            <Button variant="quiet">{copy.btnQuiet}</Button>
            <Button variant="destructive">{copy.btnDestructive}</Button>
            <Button variant="accent">{copy.btnAccent}</Button>
            <IconButton
              label={copy.iconBtnLabel}
              icon={<PhoneIcon className="h-5 w-5" />}
            />
          </div>
          <div className="flex flex-wrap items-start gap-4 border-t border-[var(--sf-divider)] pt-4">
            <Button
              variant="primary"
              isPending={pendingActive}
              pendingLabel={copy.btnPendingLabel}
              onClick={handlePendingTest}
            >
              {copy.btnPendingTest}
            </Button>
            <span className="inline-flex min-h-[44px] items-center text-sm text-[var(--sf-text-secondary)]">
              {copy.btnClickCount}:{" "}
              <strong className="ms-1.5 sf-tabular text-[var(--sf-text)]">{clickCount}</strong>
            </span>
            <Button
              variant="outline"
              disabled
              disabledReason={copy.btnDisabledReason}
            >
              {copy.btnDisabled}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-6 border-t border-[var(--sf-divider)] pt-4">
            <CopyControl
              value="01000000000"
              displayValue="01000000000"
              label={copy.copySampleLabel}
              copiedLabel={copy.copyCopiedLabel}
              failedLabel={copy.copyFailedLabel}
            />
            <TextLink href="/template">
              <span>{copy.textLinkLabel}</span>
              <span className="sf-bidi-isolate sf-tabular text-xs">/template</span>
            </TextLink>
          </div>
        </section>

        {/* 3. Fields & Choice Groups */}
        <section aria-labelledby="sec-fields" className="sf-panel space-y-5 p-5 sm:p-6">
          <div className="space-y-1">
            <h2 id="sec-fields" className="text-xl font-semibold text-[var(--sf-text)]">
              {copy.fieldsTitle}
            </h2>
            <p className="max-w-[var(--sf-measure-reading)] text-sm text-[var(--sf-text-secondary)]">
              {copy.fieldsLead}
            </p>
          </div>
          <form noValidate onSubmit={handleValidateSubmit} className="space-y-5">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <TextField
                ref={nameInputRef}
                label={copy.textFieldLabel}
                required
                hint={copy.textFieldHint}
                placeholder={copy.textFieldPlaceholder}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                onBlur={() => setTouched((t) => ({ ...t, name: true }))}
                error={nameError}
              />
              <PhoneField
                label={copy.phoneFieldLabel}
                hint={copy.phoneFieldHint}
                value={phoneValue}
                onNormalizedChange={setPhoneValue}
              />
              <div className="space-y-1.5">
                <MoneyField
                  ref={depositInputRef}
                  label={copy.moneyFieldLabel}
                  currencyUnit={locale === "ar" ? "ج.م" : "EGP"}
                  required
                  hint={`${copy.moneyFieldHint} ${copy.moneyFieldShowcaseScope}`}
                  value={depositRaw}
                  onChange={(e) => setDepositRaw(e.target.value)}
                  onBlur={() => setTouched((t) => ({ ...t, deposit: true }))}
                  error={depositError}
                />
                {exactBalanceMinorUnits !== null ? (
                  <p className="text-xs text-[var(--sf-text-secondary)]">
                    {copy.moneyFieldRemainingLabel}:{" "}
                    <span className="font-semibold text-[var(--sf-text)]">
                      <span className="sf-bidi-isolate sf-tabular">
                        {formatMinorUnitsExact(exactBalanceMinorUnits, 2)}
                      </span>{" "}
                      {locale === "ar" ? "ج.م" : "EGP"}
                    </span>
                  </p>
                ) : null}
              </div>
              <NumberField
                label={copy.numberFieldLabel}
                readOnly
                readOnlyText={copy.readOnlyTag}
                value={copy.numberFieldReadOnly}
              />
              <SelectField
                label={copy.selectLabel}
                placeholder={copy.selectPlaceholder}
                value={sportValue}
                onChange={(e) => setSportValue(e.target.value)}
                options={[
                  { value: "football", label: copy.sportFootball },
                  { value: "padel", label: copy.sportPadel },
                  { value: "tennis", label: copy.sportTennis },
                ]}
              />
            </div>
            <div ref={paymentGroupRef}>
              <RadioChoiceGroup
                name="m02-payment-intent"
                legend={copy.paymentLegend}
                hint={copy.paymentHint}
                required
                value={paymentChoice}
                onChange={(val) => {
                  setPaymentChoice(val);
                  setTouched((t) => ({ ...t, payment: true }));
                }}
                error={paymentError}
                orientation="horizontal"
                options={[
                  { value: "full", label: copy.paymentFull },
                  { value: "deposit", label: copy.paymentDeposit },
                  { value: "unpaid", label: copy.paymentUnpaid },
                ]}
              />
            </div>
            <CheckboxField
              label={copy.checkboxLabel}
              description={copy.checkboxDesc}
              checked={acknowledged}
              onChange={setAcknowledged}
            />
            <div>
              <Button type="submit" variant="primary">
                {copy.validateBtn}
              </Button>
            </div>
          </form>
        </section>

        {/* 4. Status Badges */}
        <section aria-labelledby="sec-badges" className="sf-panel space-y-4 p-5 sm:p-6">
          <h2 id="sec-badges" className="text-xl font-semibold text-[var(--sf-text)]">
            {copy.badgesTitle}
          </h2>
          <div className="flex flex-wrap gap-2.5">
            {(Object.keys(copy.badges) as StatusTone[]).map((tone) => (
              <StatusBadge key={tone} tone={tone} label={copy.badges[tone]} />
            ))}
          </div>
        </section>

        {/* 5. Precision Table + Compact Mobile List */}
        <section aria-labelledby="sec-table" className="space-y-4">
          <div className="space-y-1">
            <h2 id="sec-table" className="text-xl font-semibold text-[var(--sf-text)]">
              {copy.tableTitle}
            </h2>
            <p className="max-w-[var(--sf-measure-reading)] text-sm text-[var(--sf-text-secondary)]">
              {copy.tableLead}
            </p>
          </div>
          <DataTable
            caption={copy.tableCaption}
            rows={demoRows}
            columns={columns}
            getRowKey={(row) => row.id}
            isRowSelected={(row) => selectedRowId === row.id}
            mobilePrimaryLabel={(row) => (
              <span className="flex flex-wrap items-center justify-between gap-2">
                <span className="sf-bidi-isolate sf-tabular">{row.timeRange}</span>
                <StatusBadge tone={row.statusTone} label={row.statusLabel} compact />
              </span>
            )}
          />
        </section>

        {/* 6. Overlays (Sheet & ConfirmDialog) */}
        <section aria-labelledby="sec-overlays" className="sf-panel space-y-4 p-5 sm:p-6">
          <div className="space-y-1">
            <h2 id="sec-overlays" className="text-xl font-semibold text-[var(--sf-text)]">
              {copy.overlaysTitle}
            </h2>
            <p className="max-w-[var(--sf-measure-reading)] text-sm text-[var(--sf-text-secondary)]">
              {copy.overlaysLead}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" onClick={() => setSheetOpen(true)}>
              {copy.openSheetBtn}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirmDone(false);
                setConfirmOpen(true);
              }}
            >
              {copy.openConfirmBtn}
            </Button>
          </div>
          {confirmDone ? (
            <InlineAlert tone="success" title={copy.confirmDoneNotice} />
          ) : null}
        </section>

        {/* 7. Feedback, Loading, Empty & Error */}
        <section aria-labelledby="sec-feedback" className="sf-panel space-y-5 p-5 sm:p-6">
          <h2 id="sec-feedback" className="text-xl font-semibold text-[var(--sf-text)]">
            {copy.feedbackTitle}
          </h2>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <InlineAlert
              tone="info"
              title={copy.alertInfoTitle}
              description={copy.alertInfoDesc}
            />
            <InlineAlert tone="success" title={copy.alertSuccessTitle} />
            <InlineAlert tone="warning" title={copy.alertWarningTitle} />
            <InlineAlert tone="danger" title={copy.alertDangerTitle} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" onClick={() => setToastOpen(true)}>
              {copy.showToastBtn}
            </Button>
            {retryCount > 0 ? (
              <span className="text-sm text-[var(--sf-text-secondary)]">
                {copy.retryFeedback} ({retryCount})
              </span>
            ) : null}
          </div>
          {toastOpen ? (
            <ToastNotice
              tone="success"
              message={copy.toastMsg}
              dismissLabel={copy.toastDismiss}
              onDismiss={() => setToastOpen(false)}
            />
          ) : null}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <LoadingRegion label={copy.loadingLabel} />
            <EmptyState
              title={copy.emptyTitle}
              description={copy.emptyDesc}
              actionLabel={copy.emptyAction}
              onAction={() => setToastOpen(true)}
            />
            <ErrorState
              title={copy.errorTitle}
              description={copy.errorDesc}
              retryLabel={copy.errorRetry}
              onRetry={() => setRetryCount((c) => c + 1)}
            />
          </div>
        </section>

        {/* 8. S04 Guest Call Summary */}
        <section id="s04-demo" aria-labelledby="sec-s04" className="space-y-4">
          <h2 id="sec-s04" className="text-xl font-semibold text-[var(--sf-text)]">
            {copy.s04Title}
          </h2>
          <S04CallSummary
            locale={locale}
            pitchName={copy.s04PitchName}
            operatingDate="2026-12-24"
            fictionalPhone="01000000000"
            slots={s04Slots}
            labels={copy.s04Labels}
          />
        </section>
      </main>

      <Sheet
        isOpen={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={copy.sheetTitle}
        description={copy.sheetDesc}
        closeLabel={copy.sheetCloseLabel}
        footer={
          <Button variant="primary" onClick={() => setSheetOpen(false)}>
            {copy.sheetDoneBtn}
          </Button>
        }
      >
        <p className="text-sm leading-[1.7] text-[var(--sf-text-secondary)]">
          {copy.sheetBody}
        </p>
      </Sheet>

      <ConfirmDialog
        isOpen={confirmOpen}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          setConfirmDone(true);
        }}
        title={copy.confirmTitle}
        itemName={copy.confirmItem}
        effectDescription={copy.confirmEffect}
        cancelLabel={copy.confirmCancel}
        confirmLabel={copy.confirmAction}
        pendingLabel={copy.confirmPending}
        destructive
      />
    </div>
  );
}
