"use client";

// Công tắc bật tắt, chép Switch của mgst-app: input checkbox role="switch" thật nên bàn phím và trình đọc màn hình dùng được sẵn.
export function Switch({
  checked,
  onCheckedChange,
  label,
  disabled,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <span className="relative inline-flex flex-none">
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onCheckedChange(e.target.checked)}
        className="peer absolute inset-0 z-[1] size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
      />
      {/* Màu tắt dùng --field-border: viền điều khiển cần 3:1 với nền thẻ theo WCAG 1.4.11. */}
      <span
        aria-hidden
        className="relative h-[22px] w-10 rounded-full bg-field-border transition-colors peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent peer-disabled:opacity-50 after:absolute after:top-[3px] after:left-[3px] after:size-4 after:rounded-full after:bg-card after:shadow-sm after:transition-transform peer-checked:after:translate-x-[18px]"
      />
    </span>
  );
}
