"use client";

import { Plus } from "lucide-react";

const partsOf = (note: string) =>
  note
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean);

// Chép NoteSuggestions của mgst-app: mỗi gợi ý là một đoạn ngăn bằng "; " nên chữ tự gõ vẫn giữ, gợi ý đã có trong ô thì ẩn.
export function NoteSuggestions({
  value,
  options,
  onChange,
  fieldLabel,
}: {
  value: string;
  options: string[];
  onChange: (next: string) => void;
  fieldLabel: string;
}) {
  const parts = partsOf(value);
  const suggestions = options.filter((option) => !parts.includes(option));
  if (suggestions.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[12.5px] text-text-3">Gợi ý</span>
      {suggestions.map((option) => (
        <button
          key={option}
          type="button"
          aria-label={`Thêm "${option}" vào ${fieldLabel}`}
          onClick={() => onChange([...parts, option].join("; "))}
          className="inline-flex min-h-8 items-center gap-1 rounded-full bg-chip-bg py-0 pr-3 pl-[9px] text-[13px] font-semibold text-chip-ink hover:ring-1 hover:ring-chip-ink hover:ring-inset pointer-coarse:min-h-11"
        >
          <Plus size={14} aria-hidden />
          {option}
        </button>
      ))}
    </div>
  );
}
