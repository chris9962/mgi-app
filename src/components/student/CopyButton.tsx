"use client";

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
