import type { ReactNode } from "react";
import { twMerge } from "tailwind-merge";

export interface DataTableColumn<T> {
  readonly key: string;
  readonly header: string;
  readonly align?: "start" | "end";
  readonly widthClass?: string;
  readonly isRowHeader?: boolean;
  readonly numeric?: boolean;
  readonly hideOnMobile?: boolean;
  readonly render: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  caption: string;
  rows: readonly T[];
  columns: readonly DataTableColumn<T>[];
  getRowKey: (row: T) => string;
  isRowSelected?: (row: T) => boolean;
  emptyContent?: ReactNode;
  className?: string;
  /** Optional mobile heading accessor for compact record list */
  mobilePrimaryLabel?: (row: T) => ReactNode;
  hideCaptionVisually?: boolean;
}

/**
 * Floodlights palette + Match Clock (C) column discipline:
 * - Native semantic table with caption, scope="col", scope="row"
 * - 48 px header, 60 px minimum rows, tabular numeric alignment
 * - Automatically renders an equivalent labeled compact list on narrow screens
 */
export function DataTable<T>({
  caption,
  rows,
  columns,
  getRowKey,
  isRowSelected,
  emptyContent,
  className,
  mobilePrimaryLabel,
  hideCaptionVisually = false,
}: DataTableProps<T>) {
  if (rows.length === 0 && emptyContent) {
    return <div className={className}>{emptyContent}</div>;
  }

  return (
    <div className={twMerge("w-full", className)}>
      {/* Desktop / tablet precision table */}
      <div className="hidden overflow-x-auto rounded-[var(--sf-radius-panel)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] md:block">
        <table className="w-full min-w-[720px] border-collapse text-start">
          <caption
            className={twMerge(
              "border-b border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-3 py-2.5 text-start text-sm font-semibold text-[var(--sf-text)]",
              hideCaptionVisually && "sr-only"
            )}
          >
            {caption}
          </caption>
          <thead>
            <tr className="h-12 border-b border-[var(--sf-border-control)] bg-[var(--sf-canvas)]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={twMerge(
                    "px-3 py-2 text-xs font-semibold text-[var(--sf-text-secondary)]",
                    col.align === "end" ? "text-end" : "text-start",
                    col.widthClass
                  )}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const key = getRowKey(row);
              const selected = isRowSelected?.(row) ?? false;
              return (
                <tr
                  key={key}
                  data-selected={selected || undefined}
                  className={twMerge(
                    "min-h-[60px] border-b border-[var(--sf-divider)] last:border-b-0 transition-colors duration-[var(--sf-duration-select)]",
                    selected
                      ? "bg-[var(--sf-surface-selected)] shadow-[inset_4px_0_0_var(--sf-action)] rtl:shadow-[inset_-4px_0_0_var(--sf-action)]"
                      : "bg-[var(--sf-surface)] hover:bg-[var(--sf-canvas)]"
                  )}
                >
                  {columns.map((col) => {
                    const CellTag = col.isRowHeader ? "th" : "td";
                    return (
                      <CellTag
                        key={col.key}
                        scope={col.isRowHeader ? "row" : undefined}
                        className={twMerge(
                          "px-3 py-3 align-middle text-sm text-[var(--sf-text)]",
                          col.isRowHeader && "font-semibold",
                          col.align === "end" ? "text-end" : "text-start",
                          col.numeric && "sf-tabular"
                        )}
                      >
                        {col.render(row)}
                      </CellTag>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile equivalent compact record list */}
      <div className="flex flex-col gap-3 md:hidden" role="region" aria-label={caption}>
        <p className={twMerge("text-sm font-semibold text-[var(--sf-text)]", hideCaptionVisually && "sr-only")}>
          {caption}
        </p>
        {rows.map((row) => {
          const key = getRowKey(row);
          const selected = isRowSelected?.(row) ?? false;
          return (
            <article
              key={key}
              data-selected={selected || undefined}
              className={twMerge(
                "rounded-[var(--sf-radius-panel)] border p-4",
                selected
                  ? "border-2 border-[var(--sf-action)] border-s-4 bg-[var(--sf-surface-selected)]"
                  : "border-[var(--sf-divider)] bg-[var(--sf-surface)]"
              )}
            >
              {mobilePrimaryLabel ? (
                <div className="mb-3 border-b border-[var(--sf-divider)] pb-2 text-sm font-semibold text-[var(--sf-text)]">
                  {mobilePrimaryLabel(row)}
                </div>
              ) : null}
              <dl className="grid grid-cols-1 gap-2.5">
                {columns
                  .filter((col) => !col.hideOnMobile)
                  .map((col) => (
                  <div
                    key={col.key}
                    className="flex flex-wrap items-baseline justify-between gap-2 text-sm"
                  >
                    <dt className="text-xs font-medium text-[var(--sf-text-secondary)]">
                      {col.header}
                    </dt>
                    <dd
                      className={twMerge(
                        "font-medium text-[var(--sf-text)]",
                        col.numeric && "sf-tabular"
                      )}
                    >
                      {col.render(row)}
                    </dd>
                  </div>
                ))}
              </dl>
            </article>
          );
        })}
      </div>
    </div>
  );
}
