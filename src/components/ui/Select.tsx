"use client";

import { useId, type SelectHTMLAttributes } from "react";
import { Field, inputClass } from "./Field";

type Props = SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  hideLabel?: boolean;
  error?: string;
  options: { value: string; label: string }[];
};

// required như TextField: chỉ hiện dấu * và gắn aria-required.
export function Select({ label, hideLabel, error, options, id, required, ...rest }: Props) {
  const auto = useId();
  const selectId = id ?? auto;
  return (
    <Field id={selectId} label={label} hideLabel={hideLabel} error={error} required={required}>
      <select
        id={selectId}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${selectId}-error` : undefined}
        className={inputClass}
        {...rest}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}
