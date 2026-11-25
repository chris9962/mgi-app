"use client";

import { clsx } from "clsx";
import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";

export function CopyButton({ value }: { value: string }) {
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  // Như CopyButton của mgst-app: câu báo tự mất sau 2 giây; hẹn giờ là hệ ngoài React nên dọn khi state đổi hoặc khung biến mất.
  useEffect(() => {
    if (copy === "idle") return;
    const timer = setTimeout(() => setCopy("idle"), 2000);
    return () => clearTimeout(timer);
  }, [copy]);
  return (
    // Vùng báo nằm cùng hàng với nút: lúc rỗng không thêm hàng trống.
    <div className="flex flex-wrap items-center gap-x-2">
      <Button
        variant="secondary"
        onClick={async () => {
          // Trình duyệt trong app Zalo hay trang http không có clipboard: không được báo đã chép.
          try {
            await navigator.clipboard.writeText(value);
            setCopy("copied");
          } catch {
            setCopy("failed");
          }
        }}
      >
        {copy === "copied" ? (
          <Check size={14} aria-hidden className="anim-pop text-ok-ink" />
        ) : (
          <Copy size={14} aria-hidden />
        )}
        Sao chép
      </Button>
      <span
        aria-live="polite"
        className={clsx("text-[13px]", copy === "failed" ? "text-danger" : "text-text-2")}
      >
        {copy === "copied" && <span className="anim-fade inline-block">Đã sao chép</span>}
        {copy === "failed" && <span className="anim-fade inline-block">Không sao chép được</span>}
      </span>
    </div>
  );
}
