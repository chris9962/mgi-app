"use client";

import { clsx } from "clsx";
import { CalendarDays } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { digitsOfIso, isoOfDigits, showDate, typedDigits } from "@/lib/typedDate";
import { Field, inputClass } from "./Field";

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "value" | "onChange" | "defaultValue" | "inputMode" | "min" | "max"
> & {
  label: string;
  error?: string;
  hint?: string;
  value: string;
  onChange: (isoDate: string) => void;
  pickerStart?: string;
  // Chỉ giới hạn lịch, không chặn người gõ tay: luật thật nằm ở zod.
  min?: string;
  max?: string;
};

// Chép DateField của mgst-app: ô ngày gốc trên điện thoại chỉ cho chọn lịch, không gõ được, phím xoá xoá cả khối.
export function DateField({
  label,
  error,
  hint,
  id,
  required,
  className,
  value,
  onChange,
  pickerStart,
  min,
  max,
  disabled,
  readOnly,
  ...rest
}: Props) {
  const auto = useId();
  const inputId = id ?? auto;
  const [digits, setDigits] = useState(() => digitsOfIso(value));
  // Cha đổi giá trị thì nạp lại; ô đang gõ dở thì cha nhận chuỗi rỗng, nạp theo cha sẽ xoá phần vừa gõ.
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    if (value !== isoOfDigits(digits)) setDigits(digitsOfIso(value));
  }
  const inputRef = useRef<HTMLInputElement>(null);
  const caretAfter = useRef<number | null>(null);

  // Ô dựng lại chuỗi sau mỗi lần gõ nên trình duyệt đưa con trỏ về cuối: người sửa chữ số ở giữa sẽ gõ sai chỗ.
  useLayoutEffect(() => {
    const el = inputRef.current;
    const target = caretAfter.current;
    caretAfter.current = null;
    if (!el || target === null) return;
    const text = showDate(digits);
    let seen = 0;
    let at = 0;
    while (at < text.length && seen < target) {
      if (/\d/.test(text[at])) seen += 1;
      at += 1;
    }
    el.setSelectionRange(at, at);
  }, [digits]);

  const apply = (next: string) => {
    setDigits(next);
    onChange(isoOfDigits(next));
  };

  return (
    <Field id={inputId} label={label} error={error} hint={hint} required={required}>
      <div className="relative">
        <input
          {...rest}
          id={inputId}
          ref={inputRef}
          type="text"
          inputMode="numeric"
          placeholder="dd/mm/yyyy"
          maxLength={10}
          aria-required={required || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : undefined}
          className={clsx(inputClass, "pr-11", className)}
          disabled={disabled}
          readOnly={readOnly}
          value={showDate(digits)}
          onChange={(e) => {
            const el = e.target;
            caretAfter.current = typedDigits(
              el.value.slice(0, el.selectionStart ?? el.value.length),
            ).length;
            apply(typedDigits(el.value));
          }}
        />
        {/* Ô ngày thật trong suốt nằm đè icon: Safari không cho showPicker() trên ô ẩn, chạm thẳng vào ô ngày thì hệ điều hành mở lịch. */}
        <input
          type="date"
          aria-label="Chọn ngày trên lịch"
          disabled={disabled || readOnly}
          min={min}
          max={max}
          value={value || pickerStart || ""}
          onChange={(e) => apply(digitsOfIso(e.target.value))}
          onClick={(e) => {
            // Chrome máy tính chỉ mở lịch khi bấm đúng icon gốc; điện thoại đã mở lịch nên gọi lần nữa thì trình duyệt ném lỗi.
            try {
              e.currentTarget.showPicker?.();
            } catch {}
          }}
          className="peer absolute inset-y-0 right-0 m-0 w-11 cursor-pointer appearance-none border-0 bg-transparent p-0 text-transparent opacity-0 disabled:cursor-default [&::-webkit-calendar-picker-indicator]:m-0 [&::-webkit-calendar-picker-indicator]:size-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:p-0 [&::-webkit-calendar-picker-indicator]:opacity-0"
        />
        {/* Ô ngày trong suốt nên không thấy vòng focus của nó: icon đổi màu để người dùng bàn phím biết đang đứng ở đâu. */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 inline-flex items-center px-[11px] text-text-2 peer-focus-visible:rounded-md peer-focus-visible:text-accent peer-focus-visible:outline-2 peer-focus-visible:-outline-offset-2 peer-focus-visible:outline-accent peer-enabled:peer-hover:text-accent-hover"
        >
          <CalendarDays size={16} />
        </span>
      </div>
    </Field>
  );
}
