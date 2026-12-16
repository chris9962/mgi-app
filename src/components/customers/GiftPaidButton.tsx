"use client";

import { BadgeCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/users/ConfirmDialog";
import { apiSend } from "@/lib/api";
import { bankGiftLabel, giftAmountLabel, type BankGift } from "@/lib/giftForm";

// bank: quà của mã Ngân hàng tự chuyển. company: quà khai tài khoản của mã Công ty chuyển, giữ câu hỏi cũ.
export type PaidGift =
  | { kind: "bank"; customerBankId: string; bankName: string; value: BankGift }
  | { kind: "company"; claimId: string; receiveBankName: string };

export function GiftPaidButton({
  customerId,
  fullName,
  gift,
  compact,
}: {
  customerId: string;
  fullName: string;
  gift: PaidGift;
  // Nút trong ô bảng theo phác thảo 5: đệm 6 px 10 px, chữ 13 px, để bảng 9 cột vừa khung.
  compact?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [label, bankName, question, body] =
    gift.kind === "bank"
      ? [
          "Xác nhận đã chuyển",
          gift.bankName,
          `${gift.bankName} đã chuyển ${bankGiftLabel(gift.value)} cho ${fullName}?`,
          { customerBankId: gift.customerBankId },
        ]
      : [
          "Xác nhận đã chuyển",
          gift.receiveBankName,
          `Đã chuyển ${giftAmountLabel()} vào ${gift.receiveBankName} cho ${fullName}?`,
          { claimId: gift.claimId },
        ];
  return (
    <>
      <Button
        variant="secondary"
        onClick={() => setOpen(true)}
        aria-label={`${label} quà ${bankName} của ${fullName}`}
        className={compact ? "min-h-[30px] px-2.5! py-1.5! text-[13px]!" : undefined}
      >
        <BadgeCheck size={16} aria-hidden />
        {label}
      </Button>
      {open && (
        <ConfirmDialog
          open
          title="Chuyển quà"
          text={question}
          confirmLabel="Đã chuyển"
          onConfirm={async () => {
            const r = await apiSend("PATCH", `/api/admin/customers/${customerId}/gift`, body);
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
