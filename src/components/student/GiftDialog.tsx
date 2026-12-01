"use client";

import { Gift } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/TextField";
import { GiftForm, giftAmountLabel } from "@/lib/giftForm";
import { studentApi } from "@/lib/studentApi";
import type { StudentGift } from "@/lib/studentState";
import { BankLogo } from "./parts";

export const GIFT_LABEL = giftAmountLabel();

// Quà của một ngân hàng chuyển vào chính ngân hàng đó: học sinh chỉ khai số tài khoản và tên chủ tài khoản.
export function GiftDialog({
  gift,
  logoUrl,
  fullName,
  onClose,
  onSaved,
}: {
  gift: StudentGift;
  logoUrl: string | null;
  fullName: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const raw = {
      bankId: gift.bankId,
      accountNumber: f.get("accountNumber"),
      accountName: f.get("accountName"),
    };
    const parsed = GiftForm.safeParse(raw);
    if (!parsed.success) {
      const fieldErrors = Object.fromEntries(
        parsed.error.issues.map((i) => [String(i.path[0]), i.message]),
      );
      setFormError(fieldErrors.bankId ?? "");
      return setErrors(fieldErrors);
    }
    setErrors({});
    setFormError("");
    setPending(true);
    const r = await studentApi("POST", "/api/customers/me/gift", raw);
    if (!r.ok) {
      setPending(false);
      // Đã nhập ở tab khác: tải lại để màn khớp máy chủ.
      if (r.status === 409) {
        await onSaved();
        return onClose();
      }
      return r.field && r.field !== "bankId"
        ? setErrors({ [r.field]: r.message })
        : setFormError(r.message);
    }
    await onSaved();
    onClose();
  }

  return (
    <Dialog
      open
      title={`Nhận ${GIFT_LABEL}`}
      onClose={onClose}
      dismissible={!pending}
      footer={
        <>
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            Để sau
          </Button>
          <Button type="submit" form="gift-form" disabled={pending}>
            Nhận quà
          </Button>
        </>
      }
    >
      <p className="flex items-center gap-3 rounded-2xl bg-accent-soft/60 px-4 py-3 text-[15px] leading-snug font-medium text-accent-ink">
        <Gift size={22} aria-hidden className="flex-none" />
        Mở từ ngân hàng thứ hai, mỗi ngân hàng được tặng {GIFT_LABEL}.
      </p>
      <form id="gift-form" onSubmit={submit} noValidate className="flex flex-col gap-3.5 pb-1">
        <dl className="flex flex-col gap-1.5">
          <dt className="text-[13px] text-text-2">Chuyển vào tài khoản ngân hàng</dt>
          <dd className="flex items-center gap-3">
            <span className="w-[72px] flex-none">
              <BankLogo src={logoUrl} />
            </span>
            <span className="min-w-0 text-base font-semibold wrap-anywhere">{gift.bankName}</span>
          </dd>
        </dl>
        <TextField
          name="accountNumber"
          label="Số tài khoản"
          inputMode="numeric"
          autoComplete="off"
          error={errors.accountNumber}
          data-autofocus
        />
        <TextField
          name="accountName"
          label="Tên chủ tài khoản"
          defaultValue={fullName}
          autoComplete="off"
          error={errors.accountName}
        />
        {formError && (
          <p role="alert" className="text-sm text-danger">
            {formError}
          </p>
        )}
      </form>
    </Dialog>
  );
}
