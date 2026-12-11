"use client";

import { clsx } from "clsx";
import { Copy } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import type { StudentSchool } from "@/lib/studentState";
import { supportText } from "@/lib/supportInfo";
import { formatPhone } from "@/lib/text";
import { NumberedSteps } from "./parts";
import { ZaloButton } from "./ZaloButton";

export type InfoDraft = {
  fullName: string;
  className: string;
  dob: string;
  phone: string;
  parentPhone: string;
};

const STEPS = ["Dán và gửi", "Mở link nhân viên gửi lại"];

export function DuplicateProfile({
  school,
  draft,
  zaloUrl,
  onEdit,
}: {
  school: StudentSchool;
  draft: InfoDraft;
  zaloUrl: string;
  onEdit: () => void;
}) {
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const phone = formatPhone(draft.phone);
  const text = supportText([
    [draft.fullName, draft.className].filter(Boolean).join(" - "),
    school.name,
    `SĐT ${phone}`,
  ]);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-0.5 pt-1.5">
        <p className="text-[26px] leading-[1.15] font-bold tracking-[-0.02em] wrap-anywhere">
          {draft.fullName}
        </p>
        <p className="text-[15px] text-text-2">
          {[draft.className, phone].filter(Boolean).join(" - ")}
        </p>
      </div>
      {zaloUrl && (
        <ZaloButton
          href={zaloUrl}
          large
          onClick={async () => {
            // Không chờ chép xong mới mở tab vì Safari chặn tab đó như popup; không có clipboard thì báo không chép được.
            try {
              await navigator.clipboard.writeText(text);
              setCopy("copied");
            } catch {
              setCopy("failed");
            }
          }}
        >
          <Copy size={18} aria-hidden />
          Sao chép và mở Zalo
        </ZaloButton>
      )}
      <span
        aria-live="polite"
        className={clsx(
          "-mt-2 text-center text-[13px] empty:hidden",
          copy === "failed" ? "text-danger" : "text-text-2",
        )}
      >
        {copy === "copied" && "Đã sao chép"}
        {copy === "failed" && "Không sao chép được"}
      </span>
      <NumberedSteps steps={STEPS} />
      <Button variant="secondary" large block onClick={onEdit}>
        Sửa thông tin
      </Button>
    </div>
  );
}
