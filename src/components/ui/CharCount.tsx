// Chép mgst-app. aria-hidden: con số đổi theo từng phím gõ, trình đọc màn hình đọc lên thì ồn.
export function CharCount({ value, max }: { value: string; max: number }) {
  return (
    <span
      aria-hidden
      className={`float-right text-xs tabular-nums ${value.length === max ? "text-ok-ink" : "text-text-3"}`}
    >
      {value.length}/{max}
    </span>
  );
}
