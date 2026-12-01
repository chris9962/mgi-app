"use client";

import { clsx } from "clsx";
import { ExternalLink, MessageCircle } from "lucide-react";
import { useState } from "react";

// Zalo không có link chèn sẵn nội dung tin: một nút chép tin rồi mở Zalo, học sinh dán và gửi.
export function ZaloCopyOpen({
  url,
  text,
  label,
  autoFocus,
}: {
  url: string;
  text: string;
  label: string;
  autoFocus?: boolean;
}) {
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <div className="flex flex-col">
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        data-autofocus={autoFocus || undefined}
        onClick={async () => {
          // Trình duyệt trong app Zalo hay trang http không có clipboard: không được báo đã chép.
          try {
            await navigator.clipboard.writeText(text);
            setCopy("copied");
          } catch {
            setCopy("failed");
          }
        }}
        className="flex h-12 items-center justify-center gap-2 rounded-[10px] bg-accent px-4 text-[15px] font-semibold text-on-accent hover:bg-accent-hover active:bg-accent-ink"
      >
        <MessageCircle size={18} aria-hidden />
        {label}
        <ExternalLink size={15} aria-hidden className="opacity-85" />
      </a>
      <span
        aria-live="polite"
        className={clsx(
          "text-center text-[13px] [&:not(:empty)]:mt-2",
          copy === "failed" ? "text-danger" : "text-text-2",
        )}
      >
        {copy === "copied" && "Đã sao chép"}
        {copy === "failed" && "Không sao chép được"}
      </span>
    </div>
  );
}
