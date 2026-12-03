"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/users/ConfirmDialog";
import { apiSend } from "@/lib/api";

export function DeleteZaloButton({ id, fullName }: { id: string; fullName: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [stale, setStale] = useState(false);
  const [refreshing, startTransition] = useTransition();

  function close() {
    setOpen(false);
    // Máy chủ từ chối vì worker vừa gửi xong tin: tải lại bảng khi đóng hộp, không tải lúc hộp còn mở vì dòng mất nút Xoá thì hộp đóng theo.
    if (stale) router.refresh();
    setStale(false);
  }

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => setOpen(true)}
        aria-label={`Xoá tin cho ${fullName}`}
      >
        Xoá
      </Button>
      {open && (
        <ConfirmDialog
          open
          title="Xoá tin Zalo"
          text={`Xoá tin Zalo của ${fullName}?`}
          confirmLabel="Xoá"
          danger
          busy={refreshing}
          onConfirm={async () => {
            const r = await apiSend("DELETE", `/api/admin/zalo/${id}`);
            if (!r.ok) {
              setStale(true);
              return r.message;
            }
            startTransition(() => {
              setOpen(false);
              router.refresh();
            });
            return null;
          }}
          onClose={close}
        />
      )}
    </>
  );
}
