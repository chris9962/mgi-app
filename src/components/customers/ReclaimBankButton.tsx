"use client";

import { Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/users/ConfirmDialog";
import { apiSend } from "@/lib/api";

export function ReclaimBankButton({
  customerBankId,
  bankName,
  fullName,
  compact,
}: {
  customerBankId: string;
  bankName: string;
  fullName: string;
  // Nút trong ô bảng: cùng cỡ với nút Xác nhận đã chuyển của cột Chuyển quà.
  compact?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [refreshing, startTransition] = useTransition();
  return (
    <>
      <Button
        variant="secondary"
        onClick={() => setOpen(true)}
        aria-label={`Thu hồi ${bankName} của ${fullName}`}
        className={compact ? "min-h-[30px] px-2.5! py-1.5! text-[13px]!" : undefined}
      >
        <Undo2 size={16} aria-hidden />
        Thu hồi
      </Button>
      {open && (
        <ConfirmDialog
          open
          title="Thu hồi ngân hàng"
          text={`Thu hồi ${bankName} của hồ sơ ${fullName}?`}
          confirmLabel="Thu hồi"
          danger
          busy={refreshing}
          onConfirm={async () => {
            const r = await apiSend("POST", `/api/admin/customer-banks/${customerBankId}/reclaim`);
            // 409: học sinh vừa gửi kiểm tra. Chủ dự án chốt 2026-12-28: không báo lỗi, tải lại để dòng hiện Chờ kiểm tra và nút mất.
            if (!r.ok && r.status !== 409) return r.message;
            startTransition(() => {
              setOpen(false);
              router.refresh();
            });
            return null;
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
