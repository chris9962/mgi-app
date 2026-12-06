"use client";

import { clsx } from "clsx";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberedSteps } from "./parts";

const STEPS = ["Bấm nút ⋯ ở góc trên bên phải", "Chọn mở bằng trình duyệt"];

export function OpenInBrowser({ url }: { url: string }) {
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-col gap-4 pt-1.5">
      <NumberedSteps steps={STEPS} />
      <div className="flex flex-col">
        <div className="flex gap-2">
          <input
            ref={input}
            readOnly
            value={url}
            aria-label="Link của trang"
            onFocus={(e) => e.currentTarget.select()}
            className="h-11 min-w-0 flex-1 rounded-[10px] border border-field-border bg-surface px-3 font-mono text-[13px] text-text"
          />
          <Button
            variant="secondary"
            onClick={async () => {
              // Trình duyệt trong app Zalo có thể chặn clipboard: báo không chép được và chọn sẵn link để học sinh tự chép.
              try {
                await navigator.clipboard.writeText(url);
                setCopy("copied");
              } catch {
                setCopy("failed");
                input.current?.focus();
                input.current?.select();
              }
            }}
          >
            {copy === "copied" ? "Đã sao chép" : "Sao chép link"}
          </Button>
        </div>
        <span
          aria-live="polite"
          className={clsx("text-[13px] text-danger", copy === "failed" && "mt-2")}
        >
          {copy === "failed" && "Không sao chép được"}
        </span>
      </div>
    </div>
  );
}
