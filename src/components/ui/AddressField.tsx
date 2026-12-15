"use client";

import { clsx } from "clsx";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Field, inputClass } from "./Field";
import { useFloatingList } from "./useFloatingList";

async function adminSuggest(q: string): Promise<string[]> {
  const res = await fetch(`/api/admin/addresses?q=${encodeURIComponent(q)}`).catch(() => null);
  return res?.ok ? await res.json() : [];
}

// Chép AddressField của mgst-app: chữ gõ tay là giá trị lưu, gợi ý chỉ điền hộ. Combobox thì ngược lại, rời ô là bỏ chữ gõ dở.
export function AddressField({
  label,
  value,
  onChange,
  error,
  placeholder,
  required,
  suggest = adminSuggest,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  placeholder?: string;
  required?: boolean;
  suggest?: (q: string) => Promise<string[]>;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const [rows, setRows] = useState<string[]>([]);
  const [active, setActive] = useState(-1);
  const open = rows.length > 0;
  const [anchorRef, listRef] = useFloatingList<HTMLDivElement, HTMLUListElement>(open, 240);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef("");
  const focused = useRef(false);

  useEffect(() => () => clearTimeout(timer.current), []);

  function load(q: string) {
    latest.current = q;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const next = await suggest(q);
      // Kết quả về sau khi ô mất focus hay sau lần gõ mới thì bỏ.
      if (latest.current === q && focused.current) {
        setRows(next);
        setActive(-1);
      }
    }, 200);
  }

  function close() {
    latest.current = "";
    clearTimeout(timer.current);
    setRows([]);
    setActive(-1);
  }

  function choose(s: string) {
    onChange(s);
    close();
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" && open) {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, rows.length - 1));
    } else if (e.key === "ArrowUp" && open) {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && open && rows[active]) {
      // Chưa trỏ vào gợi ý nào thì Enter gửi form như ô nhập thường.
      e.preventDefault();
      choose(rows[active]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      close();
    }
  }

  return (
    <Field id={id} label={label} error={error} required={required}>
      <div ref={anchorRef} className="relative">
        <input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && rows[active] ? `${listId}-${active}` : undefined}
          aria-required={required || undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          autoComplete="off"
          placeholder={placeholder}
          value={value}
          onFocus={() => {
            focused.current = true;
            if (value.trim()) load(value);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            if (e.target.value.trim()) load(e.target.value);
            else close();
          }}
          onBlur={() => {
            focused.current = false;
            close();
          }}
          onKeyDown={onKey}
          className={inputClass}
        />
        {open && (
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            className="fixed z-20 overflow-y-auto rounded-[10px] border border-line-strong bg-surface p-1.5 shadow-(--elev-lg)"
          >
            {rows.map((s, i) => (
              <li
                key={s}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={s === value}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(s);
                }}
                onMouseEnter={() => setActive(i)}
                className={clsx(
                  "cursor-pointer rounded-md px-2.5 py-2 text-[13.5px]",
                  i === active && "bg-accent-soft",
                )}
              >
                {s}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Field>
  );
}
