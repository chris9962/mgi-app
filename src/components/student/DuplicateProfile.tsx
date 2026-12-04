"use client";

import { clsx } from "clsx";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import type { StudentSchool } from "@/lib/studentState";
import { supportText } from "@/lib/supportInfo";
import { formatPhone } from "@/lib/text";
import { Bottom } from "./parts";
import { ZaloButton } from "./ZaloButton";

export type InfoDraft = {
  fullName: string;
  className: string;
  parentPhone: string;
  existingBankIds: string[];
};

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
  const phone = formatPhone(draft.parentPhone);
  const text = supportText([
    `${draft.fullName} - ${draft.className}`,
    school.name,
    `SĐT phụ huynh ${phone}`,
  ]);
  return (
    <div className="flex flex-1 flex-col gap-4">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-xl border border-line bg-card p-4 text-sm">
        <dt className="text-text-2">Họ và tên</dt>
        <dd className="wrap-anywhere">{draft.fullName}</dd>
        <dt className="text-text-2">Lớp</dt>
        <dd>{draft.className}</dd>
        <dt className="text-text-2">SĐT phụ huynh</dt>
        <dd>{phone}</dd>
      </dl>
      <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm">
        <li>Sao chép thông tin</li>
        <li>Mở Zalo hỗ trợ, dán và gửi</li>
        <li>Mở link nhân viên gửi lại</li>
      </ol>
      <Bottom>
        <Button
          variant="secondary"
          large
          block
          onClick={async () => {
            // Trình duyệt trong app Zalo hay trang http không có clipboard: không được báo đã chép.
            try {
              await navigator.clipboard.writeText(text);
              setCopy("copied");
            } catch {
              setCopy("failed");
            }
          }}
        >
          Sao chép thông tin
        </Button>
        <span
          aria-live="polite"
          className={clsx(
            "text-center text-[13px] empty:hidden",
            copy === "failed" ? "text-danger" : "text-text-2",
          )}
        >
          {copy === "copied" && "Đã sao chép"}
          {copy === "failed" && "Không sao chép được"}
        </span>
        {zaloUrl && <ZaloButton href={zaloUrl}>Mở Zalo hỗ trợ</ZaloButton>}
        <Button variant="secondary" large block onClick={onEdit}>
          Sửa thông tin
        </Button>
      </Bottom>
    </div>
  );
}
