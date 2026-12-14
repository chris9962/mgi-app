"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/users/ConfirmDialog";
import { apiSend } from "@/lib/api";
import { formatPhone } from "@/lib/text";

export function SendVoucherButton({
  customerId,
  voucherId,
  code,
  phone,
}: {
  customerId: string;
  voucherId: string;
  code: string;
  phone: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [stale, setStale] = useState(false);

  function close() {
    setOpen(false);
    // Máy chủ vừa từ chối vì mã đã có tin Đang gửi ở tab khác: đóng hộp thì tải lại, nút ẩn.
    if (stale) router.refresh();
    setStale(false);
  }

  return (
    <>
      <Button
        variant="secondary"
        aria-label={`Gửi mã voucher ${code}`}
        onClick={() => setOpen(true)}
      >
        Gửi mã voucher
      </Button>
      {open && (
        <ConfirmDialog
          open
          title="Gửi mã voucher"
          text={`Gửi mã voucher ${code} tới Zalo của ${formatPhone(phone)}?`}
          confirmLabel="Gửi"
          onConfirm={async () => {
            const r = await apiSend("POST", `/api/admin/customers/${customerId}/zalo`, {
              voucherId,
            });
            if (!r.ok) {
              // Mất mạng thì không có status: tải lại lúc đó ra trang lỗi của trình duyệt.
              if (r.status) setStale(true);
              return r.message;
            }
            setOpen(false);
            router.refresh();
            return null;
          }}
          onClose={close}
        />
      )}
    </>
  );
}
