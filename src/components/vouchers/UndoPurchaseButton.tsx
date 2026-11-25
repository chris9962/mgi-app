"use client";

import { Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { rowIconButton } from "@/components/ui/DataTable";
import { ConfirmDialog } from "@/components/users/ConfirmDialog";
import { apiSend } from "@/lib/api";

export function UndoPurchaseButton({
  id,
  code,
  fullName,
}: {
  id: string;
  code: string;
  fullName: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Bỏ xác nhận mua của ${fullName}`}
        title="Bỏ xác nhận mua"
        className={rowIconButton}
      >
        <Undo2 size={16} aria-hidden />
      </button>
      {open && (
        <ConfirmDialog
          open
          title={`Bỏ xác nhận mua ${code}`}
          text={`Bỏ xác nhận mua của ${fullName}?`}
          confirmLabel="Bỏ xác nhận"
          danger
          onConfirm={async () => {
            const r = await apiSend("DELETE", `/api/admin/vouchers/${id}/confirm`);
            if (!r.ok) return r.message;
            setOpen(false);
            router.refresh();
            return null;
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
