"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberedSteps } from "./parts";

const STEPS = ["Bấm nút ⋯ ở góc trên bên phải", "Chọn mở bằng trình duyệt"];

export function OpenInBrowser({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-4 pt-1.5">
      <NumberedSteps steps={STEPS} />
      <div className="flex gap-2">
        <input
          readOnly
          value={url}
          aria-label="Link đăng nhập"
          onFocus={(e) => e.currentTarget.select()}
          className="h-11 min-w-0 flex-1 rounded-[10px] border border-field-border bg-surface px-3 font-mono text-[13px] text-text"
        />
        <Button
          variant="secondary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? "Đã sao chép" : "Sao chép link"}
        </Button>
      </div>
    </div>
  );
}
