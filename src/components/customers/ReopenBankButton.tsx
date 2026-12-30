"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/users/ConfirmDialog";
import { apiSend } from "@/lib/api";

export function ReopenBankButton({
  customerBankId,
  bankName,
  fullName,
}: {
  customerBankId: string;
  bankName: string;
  fullName: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [refreshing, startTransition] = useTransition();
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <RotateCcw size={16} aria-hidden />
        Trả về Chờ kiểm tra
      </Button>
      {open && (
        <ConfirmDialog
          open
          title="Trả về Chờ kiểm tra"
          text={`Trả ${bankName} của hồ sơ ${fullName} về Chờ kiểm tra?`}
          confirmLabel="Trả về"
          busy={refreshing}
          onConfirm={async () => {
            const r = await apiSend("POST", `/api/admin/customer-banks/${customerBankId}/reopen`);
            if (!r.ok) return r.message;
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
