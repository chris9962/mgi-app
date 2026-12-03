"use client";

import { Check, Copy, X } from "lucide-react";
import { useEffect, useState } from "react";

// Như CopyButton quiet của mgst-app: nút chỉ có icon để không đẩy cao ô trong lưới thông tin; câu báo chỉ cho trình đọc màn hình.
export function CopyIconButton({ value, label }: { value: string; label: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);
  return (
    <>
      <button
        type="button"
        aria-label={`Sao chép ${label}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setState("copied");
          } catch {
            setState("failed");
          }
        }}
        className="ml-1 inline-grid size-7 shrink-0 cursor-pointer place-items-center rounded-md align-middle text-text-3 hover:bg-text/7 hover:text-text"
      >
        {state === "copied" ? (
          <Check size={14} aria-hidden className="text-ok-ink" />
        ) : state === "failed" ? (
          <X size={14} aria-hidden className="text-danger" />
        ) : (
          <Copy size={14} aria-hidden />
        )}
      </button>
      <span className="sr-only" aria-live="polite">
        {state === "copied" && "Đã sao chép"}
        {state === "failed" && "Không sao chép được"}
      </span>
    </>
  );
}
