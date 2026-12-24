"use client";

import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type WheelEvent,
} from "react";
import { twMerge } from "tailwind-merge";
import { normalizeDigits } from "@/lib/format";
import { ChevronDownIcon } from "./Icons";

interface FieldChromeProps {
  id: string;
  label: string;
  required?: boolean;
  requiredText?: string;
  hint?: string;
  error?: string;
  disabledReason?: string;
  disabled?: boolean;
  readOnly?: boolean;
  readOnlyText?: string;
  children: ReactNode;
}

function FieldChrome({
  id,
  label,
  required,
  requiredText,
  hint,
  error,
  disabledReason,
  disabled,
  readOnly,
  readOnlyText,
  children,
}: FieldChromeProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const reasonId = disabled && disabledReason ? `${id}-disabled-reason` : undefined;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <label
          htmlFor={id}
          className="text-sm font-medium text-[var(--sf-text)]"
        >
          {label}
          {required ? (
            <span className="ms-1 text-xs font-semibold text-[var(--sf-danger)]">
              {requiredText ?? "*"}
            </span>
          ) : null}
        </label>
        {readOnly && readOnlyText ? (
          <span className="text-xs font-medium text-[var(--sf-text-secondary)]">
            {readOnlyText}
          </span>
        ) : null}
      </div>

      {children}

      {hint ? (
        <p id={hintId} className="text-xs leading-[1.6] text-[var(--sf-text-secondary)]">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p
          id={errorId}
          role="alert"
          className="text-xs font-medium leading-[1.6] text-[var(--sf-danger)]"
        >
          {error}
        </p>
      ) : null}
      {disabled && disabledReason ? (
        <p
          id={reasonId}
          className="text-xs leading-[1.6] text-[var(--sf-text-secondary)]"
        >
          {disabledReason}
        </p>
      ) : null}
    </div>
  );
}

function getFieldDescribedBy(
  id: string,
  hint?: string,
  error?: string,
  disabled?: boolean,
  disabledReason?: string
): string | undefined {
  const ids = [
    hint ? `${id}-hint` : undefined,
    error ? `${id}-error` : undefined,
    disabled && disabledReason ? `${id}-disabled-reason` : undefined,
  ].filter(Boolean);
  return ids.length > 0 ? ids.join(" ") : undefined;
}

const INPUT_BASE_CLASSES =
  "min-h-[44px] w-full rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] px-3 py-2 text-base text-[var(--sf-text)] placeholder:text-[var(--sf-text-secondary)] transition-colors duration-[var(--sf-duration-hover)] hover:border-[var(--sf-action)]";

export interface TextFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "id"> {
  id?: string;
  label: string;
  requiredText?: string;
  hint?: string;
  error?: string;
  disabledReason?: string;
  readOnlyText?: string;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(
  function TextField(
    {
      id: providedId,
      label,
      required,
      requiredText,
      hint,
      error,
      disabled,
      disabledReason,
      readOnly,
      readOnlyText,
      className,
      ...rest
    },
    ref
  ) {
    const generatedId = useId();
    const id = providedId ?? generatedId;

    return (
      <FieldChrome
        id={id}
        label={label}
        required={required}
        requiredText={requiredText}
        hint={hint}
        error={error}
        disabled={disabled}
        disabledReason={disabledReason}
        readOnly={readOnly}
        readOnlyText={readOnlyText}
      >
        <input
          ref={ref}
          id={id}
          required={required}
          disabled={disabled}
          readOnly={readOnly}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={getFieldDescribedBy(id, hint, error, disabled, disabledReason)}
          className={twMerge(
            INPUT_BASE_CLASSES,
            error && "border-2 border-[var(--sf-danger)]",
            readOnly && "bg-[var(--sf-canvas)] text-[var(--sf-text-secondary)]",
            disabled && "cursor-not-allowed border-dashed bg-[var(--sf-canvas)] text-[var(--sf-text-secondary)]",
            className
          )}
          {...rest}
        />
      </FieldChrome>
    );
  }
);

export interface PhoneFieldProps extends Omit<TextFieldProps, "type" | "dir"> {
  onNormalizedChange?: (value: string) => void;
}

export const PhoneField = forwardRef<HTMLInputElement, PhoneFieldProps>(
  function PhoneField({ onNormalizedChange, onChange, className, ...rest }, ref) {
    return (
      <TextField
        ref={ref}
        type="tel"
        dir="ltr"
        inputMode="tel"
        autoComplete="tel"
        onChange={(event) => {
          if (onNormalizedChange) {
            onNormalizedChange(normalizeDigits(event.target.value));
          }
          onChange?.(event);
        }}
        className={twMerge("sf-tabular text-start", className)}
        {...rest}
      />
    );
  }
);

export interface NumberFieldProps
  extends Omit<TextFieldProps, "type" | "dir" | "inputMode"> {
  onNormalizedChange?: (value: string) => void;
}

export const NumberField = forwardRef<HTMLInputElement, NumberFieldProps>(
  function NumberField(
    { onNormalizedChange, onChange, onWheel, className, ...rest },
    ref
  ) {
    const handleWheel = (event: WheelEvent<HTMLInputElement>) => {
      event.currentTarget.blur();
      onWheel?.(event);
    };

    return (
      <TextField
        ref={ref}
        type="text"
        dir="ltr"
        inputMode="decimal"
        onWheel={handleWheel}
        onChange={(event) => {
          if (onNormalizedChange) {
            onNormalizedChange(normalizeDigits(event.target.value));
          }
          onChange?.(event);
        }}
        className={twMerge("sf-tabular text-start", className)}
        {...rest}
      />
    );
  }
);

export interface MoneyFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "type" | "dir"> {
  id?: string;
  label: string;
  currencyUnit: string;
  requiredText?: string;
  hint?: string;
  error?: string;
  disabledReason?: string;
  readOnlyText?: string;
  onNormalizedChange?: (value: string) => void;
}

/**
 * Exact-decimal money field that keeps empty distinct from zero, preserves
 * raw invalid input for user correction, normalizes Arabic-Indic digits via
 * callback, and never alters a charge on scroll wheel.
 */
export const MoneyField = forwardRef<HTMLInputElement, MoneyFieldProps>(
  function MoneyField(
    {
      id: providedId,
      label,
      currencyUnit,
      required,
      requiredText,
      hint,
      error,
      disabled,
      disabledReason,
      readOnly,
      readOnlyText,
      onNormalizedChange,
      onChange,
      onWheel,
      className,
      ...rest
    },
    ref
  ) {
    const generatedId = useId();
    const id = providedId ?? generatedId;

    const handleWheel = (event: WheelEvent<HTMLInputElement>) => {
      event.currentTarget.blur();
      onWheel?.(event);
    };

    return (
      <FieldChrome
        id={id}
        label={label}
        required={required}
        requiredText={requiredText}
        hint={hint}
        error={error}
        disabled={disabled}
        disabledReason={disabledReason}
        readOnly={readOnly}
        readOnlyText={readOnlyText}
      >
        <div
          className={twMerge(
            "flex min-h-[44px] items-stretch overflow-hidden rounded-[var(--sf-radius-control)] border border-[var(--sf-border-control)] bg-[var(--sf-surface)] transition-colors duration-[var(--sf-duration-hover)] hover:border-[var(--sf-action)] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--sf-focus)]",
            error && "border-2 border-[var(--sf-danger)]",
            disabled && "border-dashed bg-[var(--sf-canvas)]"
          )}
        >
          <input
            ref={ref}
            id={id}
            type="text"
            dir="ltr"
            inputMode="decimal"
            required={required}
            disabled={disabled}
            readOnly={readOnly}
            aria-invalid={Boolean(error) || undefined}
            aria-describedby={getFieldDescribedBy(id, hint, error, disabled, disabledReason)}
            onWheel={handleWheel}
            onChange={(event) => {
              if (onNormalizedChange) {
                onNormalizedChange(normalizeDigits(event.target.value));
              }
              onChange?.(event);
            }}
            className={twMerge(
              "min-w-0 flex-1 bg-transparent px-3 py-2 sf-tabular text-start text-base text-[var(--sf-text)] placeholder:text-[var(--sf-text-secondary)] focus:outline-none",
              (disabled || readOnly) && "text-[var(--sf-text-secondary)]",
              disabled && "cursor-not-allowed",
              className
            )}
            {...rest}
          />
          <span
            className="inline-flex shrink-0 items-center border-s border-[var(--sf-divider)] bg-[var(--sf-canvas)] px-3 text-sm font-semibold text-[var(--sf-text-secondary)]"
            aria-hidden="true"
          >
            {currencyUnit}
          </span>
        </div>
      </FieldChrome>
    );
  }
);

export interface SelectOption {
  readonly value: string;
  readonly label: string;
  readonly disabled?: boolean;
}

export interface SelectFieldProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "id"> {
  id?: string;
  label: string;
  options: readonly SelectOption[];
  placeholder?: string;
  requiredText?: string;
  hint?: string;
  error?: string;
  disabledReason?: string;
}

export function SelectField({
  id: providedId,
  label,
  options,
  placeholder,
  required,
  requiredText,
  hint,
  error,
  disabled,
  disabledReason,
  className,
  ...rest
}: SelectFieldProps) {
  const generatedId = useId();
  const id = providedId ?? generatedId;

  return (
    <FieldChrome
      id={id}
      label={label}
      required={required}
      requiredText={requiredText}
      hint={hint}
      error={error}
      disabled={disabled}
      disabledReason={disabledReason}
    >
      <div className="relative">
        <select
          id={id}
          required={required}
          disabled={disabled}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={getFieldDescribedBy(id, hint, error, disabled, disabledReason)}
          className={twMerge(
            INPUT_BASE_CLASSES,
            "appearance-none pe-10",
            error && "border-2 border-[var(--sf-danger)]",
            disabled && "cursor-not-allowed border-dashed bg-[var(--sf-canvas)] text-[var(--sf-text-secondary)]",
            className
          )}
          {...rest}
        >
          {placeholder ? (
            <option value="" disabled={required}>
              {placeholder}
            </option>
          ) : null}
          {options.map((opt) => (
            <option key={opt.value} value={opt.value} disabled={opt.disabled}>
              {opt.label}
            </option>
          ))}
        </select>
        <span
          className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-[var(--sf-text-secondary)]"
          aria-hidden="true"
        >
          <ChevronDownIcon className="h-4 w-4" />
        </span>
      </div>
    </FieldChrome>
  );
}
