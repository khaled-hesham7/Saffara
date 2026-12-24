import type { AppRouteKey } from "@/features/identity/access";

export interface BreadcrumbItem {
  readonly label: string;
  readonly href?: string;
  readonly onClick?: () => void;
}

export interface ShellNavigationEvent {
  readonly routeId: AppRouteKey;
  readonly href: string;
}
