"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { LocaleSwitcher } from "@/components/foundation/LocaleSwitcher";
import {
  WorkspaceShell,
  getShellCopy,
  type BreadcrumbItem,
} from "@/components/shells";
import {
  Button,
  InlineAlert,
  S04CallSummary,
  WhistleMark,
} from "@/components/suffara";
import { getOperatorActionVisibility } from "@/features/identity/access";
import {
  S10DayScheduleView,
  isRequestCurrent,
  type ConflictSimulationMode,
  type ScheduleDayPayload,
  type ScheduleViewMode,
} from "@/features/schedule";
import { getDirection, type Locale } from "@/i18n/config";
import { M02Showcase } from "./M02Showcase";
import { M03ShellReview } from "./M03ShellReview";
import {
  M04_TODAY_DATE,
  getM04Pitches,
  getM04RoleContext,
  getM04ScheduleDay,
  getM04VenueName,
  type M04RoleScenarioId,
} from "./m04-fixtures";
import { getFictionalS04Slots, getShowcaseCopy } from "./showcase-copy";

type PrototypeView = "s10" | "s04" | "m03" | "m02";

function parseView(raw: string | null): PrototypeView {
  if (raw === "m02" || raw === "m03" || raw === "s04") {
    return raw;
  }
  return "s10";
}

function parseRole(raw: string | null): M04RoleScenarioId {
  if (raw === "staff_limited" || raw === "staff_readonly") {
    return raw;
  }
  return "owner";
}

export function M04PrototypeWorkbench({
  locale,
  switchLabel,
}: {
  locale: Locale;
  switchLabel: string;
}) {
  const searchParams = useSearchParams();
  const [view, setView] = useState<PrototypeView>(() =>
    parseView(searchParams.get("view"))
  );
  const [roleId, setRoleId] = useState<M04RoleScenarioId>(() =>
    parseRole(searchParams.get("role"))
  );
  const [controlsExpanded, setControlsExpanded] = useState(false);
  const [viewMode, setViewMode] = useState<ScheduleViewMode>("normal");
  const [conflictMode, setConflictMode] =
    useState<ConflictSimulationMode>("none");
  const [scopedDarkSample, setScopedDarkSample] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);

  const pitches = getM04Pitches(locale);
  const initialPitchParam = Number(searchParams.get("pitch"));
  const initialPitchId = pitches.some((p) => p.id === initialPitchParam)
    ? initialPitchParam
    : pitches[0].id;
  const initialDate =
    searchParams.get("date") && /^\d{4}-\d{2}-\d{2}$/.test(searchParams.get("date")!)
      ? searchParams.get("date")!
      : M04_TODAY_DATE;

  const [selectedPitchId, setSelectedPitchId] = useState<number>(initialPitchId);
  const [operatingDate, setOperatingDate] = useState<string>(initialDate);
  const [payload, setPayload] = useState<ScheduleDayPayload>(() =>
    getM04ScheduleDay(initialPitchId, initialDate, locale)
  );

  // Stale-response sequence guard so late updates never overwrite active pitch/date
  const requestSeqRef = useRef(0);

  const syncUrl = useCallback(
    (
      nextView: PrototypeView,
      nextRole: string,
      nextPitch: number,
      nextDate: string,
      nextRoute?: string,
      mode: "push" | "replace" = "replace"
    ) => {
      if (typeof window === "undefined") {
        return;
      }
      const params = new URLSearchParams();
      params.set("view", nextView);
      if (nextView === "s10") {
        params.set("role", nextRole);
        params.set("pitch", String(nextPitch));
        params.set("date", nextDate);
      } else if (nextView === "m03") {
        // Avoid falling back to owner inside M03 if transitioning from M04 read-only staff
        params.set(
          "role",
          nextRole === "staff_readonly" ? "staff_limited" : nextRole
        );
        if (nextRoute) {
          params.set("route", nextRoute);
        }
      }
      const url = `${window.location.pathname}?${params.toString()}${window.location.hash}`;
      if (mode === "push") {
        window.history.pushState(null, "", url);
      } else {
        window.history.replaceState(null, "", url);
      }
    },
    []
  );

  // Sync browser Back / Forward across M04 / S04 / M03 / M02
  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const nextView = parseView(params.get("view"));
      setView(nextView);
      if (nextView === "s10") {
        const nextRole = parseRole(params.get("role"));
        setRoleId(nextRole);
        const pitchParam = Number(params.get("pitch"));
        const validPitch = pitches.some((p) => p.id === pitchParam)
          ? pitchParam
          : pitches[0].id;
        setSelectedPitchId(validPitch);
        const dateParam = params.get("date");
        if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
          setOperatingDate(dateParam);
        }
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [pitches]);

  const loadSchedule = useCallback(
    (pitchId: number, date: string) => {
      requestSeqRef.current += 1;
      const myToken = requestSeqRef.current;
      const next = getM04ScheduleDay(pitchId, date, locale);
      if (isRequestCurrent(myToken, requestSeqRef.current)) {
        setPayload(next);
      }
    },
    [locale]
  );

  // Keep fixtures localized when locale changes
  useEffect(() => {
    loadSchedule(selectedPitchId, operatingDate);
  }, [locale, selectedPitchId, operatingDate, loadSchedule]);

  const handleViewSwitch = (nextView: PrototypeView, nextRoute?: string) => {
    setView(nextView);
    syncUrl(
      nextView,
      roleId,
      selectedPitchId,
      operatingDate,
      nextRoute,
      "push"
    );
  };

  const handleRoleSwitch = (nextRole: M04RoleScenarioId) => {
    setRoleId(nextRole);
    setConflictMode("none");
    setSidebarCollapsed(false);
    syncUrl(view, nextRole, selectedPitchId, operatingDate);
  };

  const handleSelectPitch = (nextPitchId: number) => {
    setSelectedPitchId(nextPitchId);
    loadSchedule(nextPitchId, operatingDate);
    syncUrl("s10", roleId, nextPitchId, operatingDate);
  };

  const handleChangeDate = (nextDate: string) => {
    setOperatingDate(nextDate);
    loadSchedule(selectedPitchId, nextDate);
    syncUrl("s10", roleId, selectedPitchId, nextDate);
  };

  const handleRefresh = () => {
    if (viewMode === "error" || viewMode === "stale") {
      setViewMode("normal");
    }
    setConflictMode("none");
    setRefreshVersion((v) => v + 1);
    loadSchedule(selectedPitchId, operatingDate);
  };

  const handlePriceAccepted = (slotId: number, newPriceMinor: number) => {
    const formatted = Number((newPriceMinor / 100).toFixed(2));
    setPayload((prev) => ({
      ...prev,
      slots: prev.slots.map((s) =>
        s.id === slotId ? { ...s, manual_price: formatted } : s
      ),
    }));
  };

  const dir = getDirection(locale);
  const shellCopy = getShellCopy(locale);
  const venueName = getM04VenueName(locale);
  const roleInfo = getM04RoleContext(roleId, locale);
  const actionVisibility = getOperatorActionVisibility(roleInfo.context);

  const languageControl = (
    <Suspense
      fallback={
        <Link
          href={locale === "ar" ? "/en" : "/"}
          className="sf-touch-target inline-flex items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-3 text-xs font-semibold text-[var(--sf-text)]"
        >
          {locale === "ar" ? "English" : "العربية"}
        </Link>
      }
    >
      <LocaleSwitcher currentLocale={locale} label={switchLabel} />
    </Suspense>
  );

  // Delegate directly to preserved M02 / M03 review views when selected
  if (view === "m02") {
    return (
      <div dir={dir} className="bg-[var(--sf-canvas)]">
        <div className="border-b border-[var(--sf-warning)] bg-[var(--sf-surface)] px-4 py-2 text-center">
          <Button variant="outline" onClick={() => handleViewSwitch("s10")}>
            {locale === "ar"
              ? "العودة إلى نموذج S10 (M04)"
              : "Back to S10 Prototype (M04)"}
          </Button>
        </div>
        <M02Showcase locale={locale} switchLabel={switchLabel} />
      </div>
    );
  }

  if (view === "m03") {
    return (
      <div dir={dir} className="bg-[var(--sf-canvas)]">
        <div className="border-b border-[var(--sf-warning)] bg-[var(--sf-surface)] px-4 py-2 text-center">
          <Button variant="outline" onClick={() => handleViewSwitch("s10")}>
            {locale === "ar"
              ? "العودة إلى نموذج S10 (M04)"
              : "Back to S10 Prototype (M04)"}
          </Button>
        </div>
        <M03ShellReview
          locale={locale}
          switchLabel={switchLabel}
          preserveViewParam
        />
      </div>
    );
  }

  const breadcrumbs: BreadcrumbItem[] = [
    { label: venueName },
    {
      label:
        view === "s04"
          ? locale === "ar"
            ? "مقارنة S04 (اللاعب)"
            : "S04 comparison (Player)"
          : shellCopy.routeLabels.partner_schedule,
    },
  ];

  const showcaseCopy = getShowcaseCopy(locale);
  const s04Slots = getFictionalS04Slots(locale);

  return (
    <div
      dir={dir}
      className="min-h-screen w-full max-w-full overflow-x-clip bg-[var(--sf-canvas)] text-[var(--sf-text)]"
    >
      {/* Compact, collapsible review toolbar separated cleanly from the S10 workspace */}
      <section
        aria-label={
          locale === "ar"
            ? "شريط أدوات مراجعة M04 القابل للطي"
            : "Collapsible M04 review toolbar"
        }
        className="border-b border-[var(--sf-warning)] bg-[var(--sf-surface)]"
      >
        <div className="mx-auto max-w-[var(--sf-container-workspace)] px-3 py-2 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <WhistleMark className="h-4 w-4 shrink-0 text-[var(--sf-action)]" />
              <span className="truncate text-xs font-semibold text-[var(--sf-warning)]">
                {locale === "ar"
                  ? "M04 · نموذج أوّلي للمراجعة البصرية · بيانات وهمية فقط"
                  : "M04 · Visual sign-off prototype · Fictional data only"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                aria-expanded={controlsExpanded}
                onClick={() => setControlsExpanded((prev) => !prev)}
                className="min-h-[38px] rounded-[var(--sf-radius-control)] border border-[var(--sf-warning)] bg-[var(--sf-canvas)] px-3 text-xs font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
              >
                {controlsExpanded
                  ? locale === "ar"
                    ? "إخفاء أدوات المراجعة"
                    : "Hide review controls"
                  : locale === "ar"
                  ? "أدوات المراجعة"
                  : "Review controls"}
              </button>
              <button
                type="button"
                onClick={() =>
                  handleViewSwitch(view === "s04" ? "s10" : "s04")
                }
                className="min-h-[38px] rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-3 text-xs font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
              >
                {view === "s04"
                  ? locale === "ar"
                    ? "العودة لجدول S10"
                    : "Back to S10"
                  : locale === "ar"
                  ? "مقارنة S04"
                  : "S04 comparison"}
              </button>
              <Link
                href="/template"
                className="hidden min-h-[38px] items-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-2.5 text-xs font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)] sm:inline-flex"
              >
                <span className="sf-bidi-isolate">/template</span>
              </Link>
            </div>
          </div>

          {controlsExpanded ? (
            <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[var(--sf-divider)] pt-3 md:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
              {/* Role switch */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-[var(--sf-text-secondary)]">
                  {locale === "ar" ? "الدور التجريبي:" : "Demo role:"}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(["owner", "staff_limited", "staff_readonly"] as const).map(
                    (id) => (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={roleId === id}
                        onClick={() => handleRoleSwitch(id)}
                        className={
                          roleId === id
                            ? "min-h-[36px] rounded-[var(--sf-radius-xs)] bg-[var(--sf-action)] px-2.5 text-xs font-semibold text-[var(--sf-on-action)]"
                            : "min-h-[36px] rounded-[var(--sf-radius-xs)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-2.5 text-xs font-semibold text-[var(--sf-text)]"
                        }
                      >
                        {getM04RoleContext(id, locale).label}
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* View mode */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-[var(--sf-text-secondary)]">
                  {locale === "ar" ? "حالة الجدول:" : "Schedule state:"}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ["normal", locale === "ar" ? "طبيعي" : "Normal"],
                      ["loading", locale === "ar" ? "تحميل" : "Loading"],
                      ["empty", locale === "ar" ? "فارغ" : "Empty"],
                      ["error", locale === "ar" ? "خطأ" : "Error"],
                      ["stale", locale === "ar" ? "قديم" : "Stale"],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={viewMode === mode}
                      onClick={() => setViewMode(mode)}
                      className={
                        viewMode === mode
                          ? "min-h-[36px] rounded-[var(--sf-radius-xs)] bg-[var(--sf-action)] px-2.5 text-xs font-semibold text-[var(--sf-on-action)]"
                          : "min-h-[36px] rounded-[var(--sf-radius-xs)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-2.5 text-xs font-semibold text-[var(--sf-text)]"
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Conflict mode */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-[var(--sf-text-secondary)]">
                  {locale === "ar"
                    ? "محاكاة تعارض الحجز:"
                    : "Booking conflict simulation:"}
                </p>
                <select
                  aria-label={
                    locale === "ar"
                      ? "محاكاة تعارض الحجز"
                      : "Booking conflict simulation"
                  }
                  value={conflictMode}
                  onChange={(e) =>
                    setConflictMode(e.target.value as ConflictSimulationMode)
                  }
                  className="min-h-[36px] w-full rounded-[var(--sf-radius-xs)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-2.5 text-xs font-semibold text-[var(--sf-text)]"
                >
                  <option value="none">
                    {locale === "ar" ? "بدون تعارض" : "No conflict"}
                  </option>
                  <option value="slot_unavailable">
                    {locale === "ar"
                      ? "الفترة لم تعد متاحة"
                      : "Slot became unavailable"}
                  </option>
                  <option value="price_changed">
                    {locale === "ar"
                      ? "تغيّر السعر (400 ← 450)"
                      : "Price changed (400 → 450)"}
                  </option>
                  <option value="slot_locked">
                    {locale === "ar" ? "قفل مؤقت" : "Temporary lock"}
                  </option>
                  <option value="operation_failed">
                    {locale === "ar" ? "فشل العملية" : "Operation failed"}
                  </option>
                </select>
              </div>

              {/* Cross-milestone review links & scoped dark swatch */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-[var(--sf-text-secondary)]">
                  {locale === "ar" ? "معارض أخرى وعيّنة ليلية:" : "Other reviews & scoped dark:"}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleViewSwitch("m02")}
                    className="min-h-[36px] rounded-[var(--sf-radius-xs)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-2.5 text-xs font-semibold text-[var(--sf-text)]"
                  >
                    M02
                  </button>
                  <button
                    type="button"
                    onClick={() => handleViewSwitch("m03")}
                    className="min-h-[36px] rounded-[var(--sf-radius-xs)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-2.5 text-xs font-semibold text-[var(--sf-text)]"
                  >
                    M03
                  </button>
                  <button
                    type="button"
                    aria-pressed={scopedDarkSample}
                    onClick={() => setScopedDarkSample((p) => !p)}
                    className={
                      scopedDarkSample
                        ? "min-h-[36px] rounded-[var(--sf-radius-xs)] bg-[var(--sf-call)] px-2.5 text-xs font-semibold text-[var(--sf-on-call)]"
                        : "min-h-[36px] rounded-[var(--sf-radius-xs)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-2.5 text-xs font-semibold text-[var(--sf-text)]"
                    }
                  >
                    {locale === "ar" ? "معاينة داكنة محدودة" : "Scoped dark"}
                  </button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {/* Main Prototype Area (Scoped dark theme applies ONLY inside this wrapper when toggled) */}
      <div
        data-theme={scopedDarkSample ? "dark" : undefined}
        className="mx-auto max-w-[var(--sf-container-workspace)] p-3 sm:p-4 bg-[var(--sf-canvas)]"
      >
        {scopedDarkSample ? (
          <div className="mb-3">
            <InlineAlert
              tone="info"
              title={
                locale === "ar"
                  ? "معاينة ليلية محلية للمراجعة فقط — الوضع الداكن غير مفعّل عاماً قبل اعتمادك."
                  : "Scoped dark preview for review only — global dark mode is NOT enabled."
              }
            />
          </div>
        ) : null}

        <WorkspaceShell
          context={roleInfo.context}
          copy={shellCopy}
          activeRoute="partner_schedule"
          breadcrumbs={breadcrumbs}
          roleLabel={roleInfo.label}
          languageControl={languageControl}
          collapsed={sidebarCollapsed}
          onCollapsedChange={setSidebarCollapsed}
          onNavigate={({ routeId }) => {
            if (routeId === "partner_schedule") {
              handleViewSwitch("s10");
              return;
            }
            // Route valid workspace destinations directly into M03 review preserving role & route
            handleViewSwitch("m03", routeId);
          }}
        >
          {view === "s04" ? (
            <div className="space-y-4">
              <InlineAlert
                tone="info"
                title={
                  locale === "ar"
                    ? "مقارنة بصرية بين شاشة اللاعب (S04) وتأكيد الموظف (S10)"
                    : "Visual distinction: Player call selection (S04) vs Staff confirmation (S10)"
                }
                description={
                  locale === "ar"
                    ? "في S04، اختيار الميعاد لا ينشئ حجزاً ولا يرسل طلباً للخادم — فقط يساعد اللاعب يتصل بالملعب برقم واضح ومواعيد مرتبة حسب التاريخ الفعلي (D29)."
                    : "In S04, selecting a slot never writes a booking — it only prepares the caller with verified actual calendar dates (D29) and a visible phone number."
                }
              />
              <S04CallSummary
                locale={locale}
                pitchName={pitches[0].name}
                operatingDate="2026-12-24"
                fictionalPhone="01000000000"
                slots={s04Slots}
                labels={showcaseCopy.s04Labels}
              />
            </div>
          ) : (
            <S10DayScheduleView
              key={roleId}
              identityKey={roleId}
              refreshVersion={refreshVersion}
              locale={locale}
              venueName={venueName}
              pitches={pitches}
              selectedPitchId={selectedPitchId}
              operatingDate={operatingDate}
              todayDate={M04_TODAY_DATE}
              dayPayload={payload}
              viewMode={viewMode}
              conflictMode={conflictMode}
              actionVisibility={actionVisibility}
              onSelectPitch={handleSelectPitch}
              onChangeDate={handleChangeDate}
              onRefresh={handleRefresh}
              onConflictConsumed={() => setConflictMode("none")}
              onPriceAccepted={handlePriceAccepted}
              onPanelOpenChange={(isOpen) => {
                // Workspace container is capped at 1440px, so auto-collapse rail whenever
                // an adjacent desktop panel opens (keeps 1440px AND 1920px tables scroll-free).
                setSidebarCollapsed(isOpen);
              }}
            />
          )}
        </WorkspaceShell>
      </div>
    </div>
  );
}
