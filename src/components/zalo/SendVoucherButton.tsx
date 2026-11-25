"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/users/ConfirmDialog";
import { apiSend } from "@/lib/api";
import { formatPhone } from "@/lib/text";

export function SendVoucherButton({
  customerId,
  parentPhone,
}: {
  customerId: string;
  parentPhone: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Gửi mã qua Zalo
      </Button>
      {open && (
        <ConfirmDialog
          open
          title="Gửi mã qua Zalo"
          text={`Gửi mã voucher tới Zalo của ${formatPhone(parentPhone)}?`}
          confirmLabel="Gửi"
          onConfirm={async () => {
            const r = await apiSend("POST", `/api/admin/customers/${customerId}/zalo`);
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
