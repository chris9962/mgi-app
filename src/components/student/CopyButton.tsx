"use client";

import { clsx } from "clsx";
import { Check, Copy, X } from "lucide-react";
import { useEffect, useState } from "react";

// Nút chỉ có icon để nằm cùng hàng với mã khi bên trái còn ảnh QR: màn 360 px không đủ chỗ cho chữ "Sao chép".
export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  // Như CopyButton của mgst-app: trạng thái tự mất sau 2 giây; hẹn giờ là hệ ngoài React nên dọn khi state đổi hoặc khung biến mất.
  useEffect(() => {
    if (copy === "idle") return;
    const timer = setTimeout(() => setCopy("idle"), 2000);
    return () => clearTimeout(timer);
  }, [copy]);
  return (
    <>
      <button
        type="button"
        aria-label={`Sao chép ${label}`}
        title="Sao chép"
        onClick={async () => {
          // Trình duyệt không có clipboard (trang http, trình duyệt cũ): không được báo đã chép.
          try {
            await navigator.clipboard.writeText(value);
            setCopy("copied");
          } catch {
            setCopy("failed");
          }
        }}
        className="grid size-10 flex-none cursor-pointer place-items-center rounded-[10px] border border-line bg-transparent text-text hover:bg-text/7 active:bg-text/14 pointer-coarse:size-11"
      >
        {copy === "copied" ? (
          <Check size={16} aria-hidden className="anim-pop text-ok-ink" />
        ) : copy === "failed" ? (
          <X size={16} aria-hidden className="anim-pop text-danger" />
        ) : (
          <Copy size={16} aria-hidden />
        )}
      </button>
      <span aria-live="polite" className="sr-only">
        {copy === "copied" && "Đã sao chép"}
        {copy === "failed" && "Không sao chép được"}
      </span>
    </>
  );
}

// Mã bắt buộc sao chép (plan 2026-12-25): nút có chữ, bấm xong giữ chữ Đã sao chép, bấm lại thì sao chép lần nữa.
// Trình duyệt không cho sao chép thì cú bấm vẫn được tính: không tính thì học sinh đó không sang được bước Gửi ảnh.
export function RequiredCopyButton({
  value,
  label,
  copied,
  onCopied,
}: {
  value: string;
  label: string;
  copied: boolean;
  onCopied: () => void;
}) {
  const [result, setResult] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (result === "idle") return;
    const timer = setTimeout(() => setResult("idle"), 2000);
    return () => clearTimeout(timer);
  }, [result]);
  // Trong 2 giây báo lỗi nút chưa ghi Đã sao chép: chữ đó đi cùng dấu X thì học sinh hiểu sai.
  const done = copied && result !== "failed";
  return (
    <>
      <button
        type="button"
        aria-label={`${done ? "Đã sao chép" : "Sao chép"} ${label}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setResult("copied");
          } catch {
            setResult("failed");
          }
          onCopied();
        }}
        className={clsx(
          "inline-flex min-h-11 flex-none cursor-pointer items-center gap-1.5 rounded-[10px] border px-3 text-[13px] leading-[1.2] font-semibold whitespace-nowrap",
          done ? "border-ok-ink bg-ok-soft text-ok-ink" : "border-accent bg-card text-accent-ink",
          !copied && "anim-need",
        )}
      >
        {result === "failed" ? (
          <X size={16} aria-hidden className="anim-pop text-danger" />
        ) : done ? (
          <Check size={16} aria-hidden className="anim-pop" />
        ) : (
          <Copy size={16} aria-hidden />
        )}
        {done ? "Đã sao chép" : "Sao chép"}
      </button>
      <span aria-live="polite" className="sr-only">
        {result === "copied" && "Đã sao chép"}
        {result === "failed" && "Không sao chép được"}
      </span>
    </>
  );
}
