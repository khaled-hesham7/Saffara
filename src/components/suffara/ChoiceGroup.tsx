"use client";

import { useId } from "react";
import { twMerge } from "tailwind-merge";
import { CheckIcon } from "./Icons";

export interface ChoiceOption {
  readonly value: string;
  readonly label: string;
  readonly description?: string;
  readonly disabled?: boolean;
  readonly disabledReason?: string;
}

export interface RadioChoiceGroupProps {
  name: string;
  legend: string;
  options: readonly ChoiceOption[];
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string;
  required?: boolean;
  requiredText?: string;
  orientation?: "vertical" | "horizontal";
}

export function RadioChoiceGroup({
  name,
  legend,
  options,
  value,
  onChange,
  hint,
  error,
  required,
  requiredText,
  orientation = "vertical",
}: RadioChoiceGroupProps) {
  const groupId = useId();
  const hintId = hint ? `${groupId}-hint` : undefined;
  const errorId = error ? `${groupId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <fieldset
      className="flex flex-col gap-2"
      aria-describedby={describedBy}
      aria-invalid={Boolean(error) || undefined}
    >
      <legend className="text-sm font-semibold text-[var(--sf-text)]">
        {legend}
        {required ? (
          <span className="ms-1 text-xs font-semibold text-[var(--sf-danger)]">
            {requiredText ?? "*"}
          </span>
        ) : null}
      </legend>

      {hint ? (
        <p id={hintId} className="text-xs leading-[1.6] text-[var(--sf-text-secondary)]">
          {hint}
        </p>
      ) : null}

      <div
        className={twMerge(
          "grid gap-2",
          orientation === "horizontal"
            ? "grid-cols-1 sm:grid-cols-3"
            : "grid-cols-1"
        )}
      >
        {options.map((opt) => {
          const isSelected = value === opt.value;
          const optionId = `${groupId}-${opt.value}`;
          return (
            <label
              key={opt.value}
              htmlFor={optionId}
              className={twMerge(
                "flex min-h-[44px] cursor-pointer items-start gap-3 rounded-[var(--sf-radius-control)] border px-3.5 py-2.5 transition-colors duration-[var(--sf-duration-select)]",
                isSelected
                  ? "border-2 border-[var(--sf-action)] bg-[var(--sf-surface-selected)]"
                  : "border-[var(--sf-border-control)] bg-[var(--sf-surface)] hover:bg-[var(--sf-surface-selected)]",
                opt.disabled && "cursor-not-allowed border-dashed bg-[var(--sf-canvas)] text-[var(--sf-text-secondary)] hover:bg-[var(--sf-canvas)]"
              )}
            >
              <input
                id={optionId}
                type="radio"
                name={name}
                value={opt.value}
                checked={isSelected}
                disabled={opt.disabled}
                onChange={() => onChange(opt.value)}
                className="mt-1 h-4 w-4 shrink-0 accent-[var(--sf-action)]"
              />
              <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5 text-start">
                <span className="inline-flex w-full items-center justify-start gap-1.5 text-start text-sm font-semibold text-[var(--sf-text)]">
                  <span>{opt.label}</span>
                  {isSelected ? (
                    <CheckIcon className="h-4 w-4 shrink-0 text-[var(--sf-action)]" />
                  ) : null}
                </span>
                {opt.description ? (
                  <span className="text-xs leading-[1.5] text-[var(--sf-text-secondary)]">
                    {opt.description}
                  </span>
                ) : null}
                {opt.disabled && opt.disabledReason ? (
                  <span className="text-xs leading-[1.5] text-[var(--sf-text-secondary)]">
                    {opt.disabledReason}
                  </span>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>

      {error ? (
        <p
          id={errorId}
          role="alert"
          className="text-xs font-medium leading-[1.6] text-[var(--sf-danger)]"
        >
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

export interface CheckboxFieldProps {
  id?: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  error?: string;
}

export function CheckboxField({
  id: providedId,
  label,
  description,
  checked,
  onChange,
  disabled,
  error,
}: CheckboxFieldProps) {
  const generatedId = useId();
  const id = providedId ?? generatedId;
  const errorId = error ? `${id}-error` : undefined;

  return (
    <div className="flex flex-col gap-1">
      <label
        htmlFor={id}
        className={twMerge(
          "flex min-h-[44px] cursor-pointer items-start gap-3 rounded-[var(--sf-radius-control)] border border-[var(--sf-divider)] bg-[var(--sf-surface)] px-3 py-2.5",
          disabled && "cursor-not-allowed border-dashed bg-[var(--sf-canvas)] text-[var(--sf-text-secondary)]"
        )}
      >
        <input
          id={id}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={errorId}
          onChange={(event) => onChange(event.target.checked)}
          className="mt-1 h-4 w-4 shrink-0 accent-[var(--sf-action)]"
        />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="text-sm font-medium text-[var(--sf-text)]">{label}</span>
          {description ? (
            <span className="text-xs leading-[1.5] text-[var(--sf-text-secondary)]">
              {description}
            </span>
          ) : null}
        </span>
      </label>
      {error ? (
        <p id={errorId} role="alert" className="text-xs font-medium text-[var(--sf-danger)]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
