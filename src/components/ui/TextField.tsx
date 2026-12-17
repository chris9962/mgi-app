"use client";

import { clsx } from "clsx";
import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { Field, inputClass } from "./Field";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: string;
  labelAppend?: ReactNode;
};

// required chỉ hiện dấu * và gắn aria-required, không bật kiểm tra của trình duyệt: form tự kiểm bằng zod.
export function TextField({
  label,
  error,
  hint,
  id,
  className,
  required,
  labelAppend,
  ...rest
}: Props) {
  const auto = useId();
  const inputId = id ?? auto;
  return (
    <Field
      id={inputId}
      label={label}
      error={error}
      hint={hint}
      required={required}
      labelAppend={labelAppend}
    >
      <input
        id={inputId}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${inputId}-error` : undefined}
        className={clsx(inputClass, className)}
        {...rest}
      />
    </Field>
  );
}
