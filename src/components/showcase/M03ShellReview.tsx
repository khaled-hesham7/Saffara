"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { LocaleSwitcher } from "@/components/foundation/LocaleSwitcher";
import {
  PublicShell,
  WorkspaceShell,
  getShellCopy,
  type BreadcrumbItem,
} from "@/components/shells";
import { Button, InlineAlert, StatusBadge, WhistleMark } from "@/components/suffara";
import {
  canAccessRoute,
  getDefaultLandingRoute,
  getOperatorActionVisibility,
  getPermittedShell,
  getWorkspaceHomeRoute,
  isValidAppRouteKey,
  type AccessContext,
  type AppRouteKey,
} from "@/features/identity/access";
import { getDirection, type Locale } from "@/i18n/config";
import { M02Showcase } from "./M02Showcase";
import {
  M03_REVIEW_SCENARIOS,
  getReviewScenario,
  type ReviewScenarioId,
} from "./m03-fixtures";

function resolveSafeRoute(
  rawRoute: string | null | undefined,
  context: AccessContext
): AppRouteKey {
  if (isValidAppRouteKey(rawRoute)) {
    return rawRoute;
  }
  return getDefaultLandingRoute(context);
}

function buildReviewSearch(
  role: ReviewScenarioId,
  route: AppRouteKey,
  view: "m03" | "m02",
  includeViewParam: boolean
): string {
  const params = new URLSearchParams();
  if (view === "m02" || includeViewParam) {
    params.set("view", view);
  }
  params.set("role", role);
  params.set("route", route);
  return params.toString();
}

export function M03ShellReview({
  locale,
  switchLabel,
  preserveViewParam = false,
}: {
  locale: Locale;
  switchLabel: string;
  preserveViewParam?: boolean;
}) {
  const searchParams = useSearchParams();
  const readInitialParam = (key: string): string | null =>
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get(key)
      : searchParams.get(key);
  const initialScenario = getReviewScenario(readInitialParam("role"));
  const initialView: "m03" | "m02" =
    readInitialParam("view") === "m02" ? "m02" : "m03";
  const initialRoute = resolveSafeRoute(
    readInitialParam("route"),
    initialScenario.context(locale)
  );

  const [activeView, setActiveView] = useState<"m03" | "m02">(initialView);
  const [scenarioId, setScenarioId] = useState<ReviewScenarioId>(initialScenario.id);
  const [activeRoute, setActiveRoute] = useState<AppRouteKey>(initialRoute);
  const [lastActionNote, setLastActionNote] = useState<string | null>(null);

  const commitHistory = useCallback(
    (
      nextRole: ReviewScenarioId,
      nextRoute: AppRouteKey,
      nextView: "m03" | "m02",
      mode: "push" | "replace"
    ) => {
      if (typeof window === "undefined") {
        return;
      }
      const nextSearch = buildReviewSearch(
        nextRole,
        nextRoute,
        nextView,
        preserveViewParam
      );
      const nextUrl = `${window.location.pathname}?${nextSearch}${window.location.hash}`;
      if (mode === "push") {
        window.history.pushState(null, "", nextUrl);
      } else {
        window.history.replaceState(null, "", nextUrl);
      }
    },
    [preserveViewParam]
  );

  // Sync browser Back / Forward with validated state
  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      const scenario = getReviewScenario(params.get("role"));
      const view: "m03" | "m02" = params.get("view") === "m02" ? "m02" : "m03";
      const nextRoute = resolveSafeRoute(
        params.get("route"),
        scenario.context(locale)
      );
      setScenarioId(scenario.id);
      setActiveView(view);
      setActiveRoute(nextRoute);
      setLastActionNote(null);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [locale]);

  const navigateRoute = (nextRoute: AppRouteKey) => {
    setActiveRoute(nextRoute);
    setLastActionNote(null);
    commitHistory(scenarioId, nextRoute, "m03", "push");
  };

  const selectScenario = (nextId: ReviewScenarioId) => {
    const nextScenario = getReviewScenario(nextId);
    const nextDefaultRoute = getDefaultLandingRoute(nextScenario.context(locale));
    setScenarioId(nextId);
    setActiveRoute(nextDefaultRoute);
    setLastActionNote(null);
    commitHistory(nextId, nextDefaultRoute, "m03", "push");
  };

  const switchView = (nextView: "m03" | "m02") => {
    setActiveView(nextView);
    commitHistory(scenarioId, activeRoute, nextView, "push");
  };

  if (activeView === "m02") {
    return (
      <div className="bg-[var(--sf-canvas)]">
        <div className="border-b border-[var(--sf-warning)] bg-[var(--sf-surface)] px-4 py-2 text-center text-xs">
          <Button variant="outline" onClick={() => switchView("m03")}>
            {locale === "ar"
              ? "العودة إلى مراجعة الهياكل والأدوار (M03)"
              : "Back to Shells & Roles Review (M03)"}
          </Button>
        </div>
        <M02Showcase locale={locale} switchLabel={switchLabel} />
      </div>
    );
  }

  const copy = getShellCopy(locale);
  const dir = getDirection(locale);
  const scenario = getReviewScenario(scenarioId);
  const context = scenario.context(locale);
  const shellKind = getPermittedShell(context);
  const directAccess = canAccessRoute(context, activeRoute);
  const actionVis = getOperatorActionVisibility(context);
  const workspaceHome = getWorkspaceHomeRoute(context);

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

  const breadcrumbs: BreadcrumbItem[] =
    shellKind === "admin"
      ? [
          {
            label: copy.adminWorkspaceTitle,
            onClick: () => navigateRoute("admin_applications"),
          },
          { label: copy.routeLabels[activeRoute] },
        ]
      : [
          {
            label: context.tenantName ?? copy.partnerWorkspaceTitle,
            onClick: workspaceHome
              ? () => navigateRoute(workspaceHome.id)
              : undefined,
          },
          { label: copy.routeLabels[activeRoute] },
        ];

  const deniedReasons: Record<string, string> = {
    invalid_identity:
      locale === "ar"
        ? "دخول محجوب: حالة الحساب أو الدور غير معروفة."
        : "Direct entry blocked: account status or role could not be verified.",
    identity_loading:
      locale === "ar"
        ? "الهوية قيد التحقق — لا يتم عرض أي محتوى محمي."
        : "Identity is still loading — protected content is withheld.",
    unauthenticated:
      locale === "ar"
        ? "دخول غير مصرح: يتطلب تسجيل الدخول."
        : "Direct entry blocked: sign-in required.",
    restricted_owner_billing_only:
      locale === "ar"
        ? "دخول غير مصرح: المالك المقيّد مسموح له بالاشتراك فقط."
        : "Direct entry blocked: restricted owner may access subscription only.",
    restricted_owner_no_billing:
      locale === "ar"
        ? "دخول غير مصرح: الحساب غير مفعّل ولا يشمل الاشتراك أو التشغيل."
        : "Direct entry blocked: account is inactive with no billing or operational access.",
    restricted_staff_contact_owner:
      locale === "ar"
        ? "دخول غير مصرح: حساب المنشأة موقوف. تواصل مع المالك."
        : "Direct entry blocked: venue is restricted. Contact the owner.",
    owner_only:
      locale === "ar"
        ? "دخول غير مصرح: إدارة الموظفين والاشتراك للمالك فقط."
        : "Direct entry blocked: staff management and subscription are owner-only.",
    missing_permission:
      locale === "ar"
        ? "دخول غير مصرح: الصلاحية المطلوبة غير ممنوحة لهذا الموظف."
        : "Direct entry blocked: required capability is not granted.",
    admin_only:
      locale === "ar"
        ? "دخول غير مصرح: هذه الشاشة لمسؤول المنصة فقط."
        : "Direct entry blocked: platform administrator access only.",
    admin_isolated_from_partner:
      locale === "ar"
        ? "مسؤول المنصة معزول عن مساحة الشريك (بدون impersonation)."
        : "Platform administrator is isolated from partner workspaces (no impersonation).",
    role_not_permitted:
      locale === "ar"
        ? "دخول غير مصرح لهذا الدور."
        : "Role not permitted for this route.",
  };

  const isStatusView = activeRoute === "access_status";

  const reviewContent = (
    <div className="space-y-4">
      <div className="rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-[var(--sf-text)]">
            {copy.routeLabels[activeRoute]}
          </h2>
          <StatusBadge
            tone={directAccess.allowed ? "available" : "locked"}
            label={
              directAccess.allowed
                ? locale === "ar"
                  ? "مسار مسموح (واجهة)"
                  : "Permitted (UI policy)"
                : locale === "ar"
                ? "محجوب بالسياسة"
                : "Denied by policy"
            }
            compact
          />
        </div>

        <p className="text-sm text-[var(--sf-text-secondary)]">
          {scenario.summary[locale]}
        </p>

        {!directAccess.allowed ? (
          <InlineAlert
            tone="danger"
            title={deniedReasons[directAccess.reason] ?? directAccess.reason}
          />
        ) : isStatusView ? null : (
          <InlineAlert
            tone="info"
            title={
              locale === "ar"
                ? "محتوى عرض معزول (M03 فقط — ليست شاشة بزنس فعلية)"
                : "Isolated review placeholder (M03 only — not a live business screen)"
            }
            description={
              locale === "ar"
                ? "هذا المحتوى يثبت سلوك الهيكل والتنقل والاتجاه وتراص الأعمدة فقط دون تنفيذ API أو مصادقة."
                : "Demonstrates shell layout, navigation visibility, direction mirroring, and landmarks without live APIs or authentication."
            }
          />
        )}

        {lastActionNote ? (
          <InlineAlert tone="success" title={lastActionNote} />
        ) : null}

        {/* Operator capability summary when viewing partner role */}
        {context.role === "tenant_owner" || context.role === "tenant_staff" ? (
          <div className="flex flex-wrap gap-2 border-t border-[var(--sf-divider)] pt-3">
            <StatusBadge
              tone={actionVis.canManualBook ? "available" : "locked"}
              label={locale === "ar" ? "حجز يدوي" : "Manual book"}
              compact
            />
            <StatusBadge
              tone={actionVis.canViewBookings ? "available" : "locked"}
              label={locale === "ar" ? "بيانات الحجز" : "Booking details"}
              compact
            />
            <StatusBadge
              tone={actionVis.canViewFinancials ? "available" : "locked"}
              label={locale === "ar" ? "قيمة محجوزة" : "Booked value"}
              compact
            />
            <StatusBadge
              tone={actionVis.canManageStaff ? "available" : "locked"}
              label={locale === "ar" ? "إدارة موظفين (مالك)" : "Staff (owner)"}
              compact
            />
            <StatusBadge
              tone={actionVis.canViewSubscription ? "available" : "locked"}
              label={locale === "ar" ? "الاشتراك (مالك)" : "Subscription (owner)"}
              compact
            />
          </div>
        ) : null}
      </div>
    </div>
  );

  return (
    <div dir={dir} className="min-h-screen w-full max-w-full overflow-x-clip bg-[var(--sf-canvas)] text-[var(--sf-text)]">
      {/* Review-only banner & role-switching control bar */}
      <section
        aria-label={
          locale === "ar" ? "أدوات مراجعة M03 الوهمية" : "M03 fictional review controls"
        }
        className="border-b-2 border-[var(--sf-warning)] bg-[var(--sf-surface)]"
      >
        <div className="mx-auto max-w-[var(--sf-container-workspace)] space-y-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <WhistleMark className="h-5 w-5 shrink-0 text-[var(--sf-action)]" />
              <span className="rounded-[var(--sf-radius-xs)] border border-[var(--sf-warning)] bg-[var(--sf-canvas)] px-2.5 py-0.5 text-xs font-semibold text-[var(--sf-warning)]">
                {locale === "ar"
                  ? "مراجعة M03 · بيانات وأدوار وهمية فقط · ليست مصادقة حقيقية"
                  : "M03 Review · Fictional roles only · Not real authentication"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={() => switchView("m02")}>
                {locale === "ar" ? "معرض M02" : "M02 Showcase"}
              </Button>
              <Link
                href="/template"
                className="sf-touch-target inline-flex items-center justify-center rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-3 text-xs font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
              >
                <span className="sf-bidi-isolate">/template</span>
              </Link>
            </div>
          </div>

          <div
            role="group"
            aria-label={
              locale === "ar"
                ? "تبديل الدور التجريبي"
                : "Switch fictional review role"
            }
            className="flex flex-wrap gap-1.5"
          >
            {M03_REVIEW_SCENARIOS.map((item) => {
              const active = scenarioId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => selectScenario(item.id)}
                  className={
                    active
                      ? "min-h-[38px] rounded-[var(--sf-radius-control)] bg-[var(--sf-action)] px-3 text-xs font-semibold text-[var(--sf-on-action)]"
                      : "min-h-[38px] rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-canvas)] px-3 text-xs font-semibold text-[var(--sf-text)] hover:bg-[var(--sf-surface-selected)]"
                  }
                >
                  {item.label[locale]}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Active Shell Preview */}
      <div className="mx-auto max-w-[var(--sf-container-workspace)] space-y-4 p-3 sm:p-6">
        {shellKind === "public" || shellKind === "player" || shellKind === "loading" ? (
          <PublicShell
            context={context}
            copy={copy}
            activeRoute={activeRoute}
            languageControl={languageControl}
            onNavigate={({ routeId }) => navigateRoute(routeId)}
            onSignOut={() =>
              setLastActionNote(
                locale === "ar"
                  ? "محاكاة تسجيل خروج محلي فقط (بدون API)."
                  : "Simulated local sign-out only (no API)."
              )
            }
            className="rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)]"
          >
            {reviewContent}
          </PublicShell>
        ) : (
          <WorkspaceShell
            context={context}
            copy={copy}
            activeRoute={activeRoute}
            breadcrumbs={breadcrumbs}
            roleLabel={scenario.label[locale]}
            languageControl={languageControl}
            onNavigate={({ routeId }) => navigateRoute(routeId)}
            onSignOut={() =>
              setLastActionNote(
                locale === "ar"
                  ? "محاكاة تسجيل خروج محلي فقط (بدون API)."
                  : "Simulated local sign-out only (no API)."
              )
            }
          >
            {reviewContent}
          </WorkspaceShell>
        )}

        {/* Separated review-only direct-entry policy testing harness (outside workspace <main>) */}
        <section
          aria-label={
            locale === "ar"
              ? "أداة مراجعة: اختبار الدخول المباشر"
              : "Review harness: direct-entry policy checks"
          }
          className="rounded-[var(--sf-radius-panel)] border border-dashed border-[var(--sf-warning)] bg-[var(--sf-surface)] p-4 space-y-2.5"
        >
          <p className="text-xs font-semibold text-[var(--sf-warning)]">
            {locale === "ar"
              ? "أداة مراجعة فقط (خارج التنقل الفعلي) — اختبار الدخول المباشر:"
              : "Review-only harness (outside workspace navigation) — Direct-entry policy checks:"}
          </p>
          <div className="flex flex-wrap gap-2">
            {(
              [
                "partner_schedule",
                "partner_pitches",
                "partner_recurring",
                "partner_staff",
                "partner_subscription",
                "admin_applications",
                "admin_applications_pending",
              ] as AppRouteKey[]
            ).map((routeKey) => (
              <Button
                key={routeKey}
                variant={activeRoute === routeKey ? "primary" : "outline"}
                onClick={() => navigateRoute(routeKey)}
              >
                {copy.routeLabels[routeKey]}
              </Button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
