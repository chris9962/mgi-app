"use client";

import { Check, Gift } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/TextField";
import { GiftForm, giftAmountLabel } from "@/lib/giftForm";
import { studentApi } from "@/lib/studentApi";
import type { StudentGift } from "@/lib/studentState";
import { BankLogo } from "./parts";

export const GIFT_LABEL = giftAmountLabel();

function BankLine({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  return (
    <dd className="flex items-center gap-3">
      <span className="w-[72px] flex-none">
        <BankLogo src={logoUrl} />
      </span>
      <span className="min-w-0 text-base font-semibold wrap-anywhere">{name}</span>
    </dd>
  );
}

// Quà của một ngân hàng chuyển vào chính ngân hàng đó; quà của ví chuyển vào ngân hàng Đạt học sinh chọn (chốt 2026-12-04).
export function GiftDialog({
  gift,
  logoOf,
  fullName,
  onClose,
  onSaved,
}: {
  gift: StudentGift;
  logoOf: (bankId: string) => string | null;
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
    const receiveBankId = !gift.wallet
      ? undefined
      : gift.receivers.length === 1
        ? gift.receivers[0].bankId
        : (f.get("receiveBankId") ?? undefined);
    const raw = {
      bankId: gift.bankId,
      receiveBankId,
      accountNumber: f.get("accountNumber"),
      accountName: f.get("accountName"),
    };
    const parsed = GiftForm.safeParse(raw);
    const fieldErrors: Record<string, string> = parsed.success
      ? {}
      : Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message]));
    if (gift.wallet && !receiveBankId) fieldErrors.receiveBankId = "Chọn ngân hàng nhận";
    if (Object.keys(fieldErrors).length) {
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
        {gift.wallet && (
          <dl className="flex flex-col gap-1.5">
            <dt className="text-[13px] text-text-2">Quà của</dt>
            <BankLine name={gift.bankName} logoUrl={logoOf(gift.bankId)} />
          </dl>
        )}
        {gift.wallet && gift.receivers.length > 1 ? (
          <fieldset
            aria-describedby={errors.receiveBankId ? "receive-bank-error" : undefined}
            className="flex flex-col gap-1.5"
          >
            <legend className="mb-1.5 text-[13px] text-text-2">
              Chuyển vào tài khoản ngân hàng
              <span aria-hidden="true" className="text-danger">
                {" *"}
              </span>
            </legend>
            <div className="grid grid-cols-3 gap-2">
              {gift.receivers.map((r) => {
                const logo = logoOf(r.bankId);
                return (
                  <label key={r.bankId} className="relative cursor-pointer">
                    <input
                      type="radio"
                      name="receiveBankId"
                      value={r.bankId}
                      required
                      aria-label={r.bankName}
                      className="peer sr-only"
                    />
                    <span className="flex h-12 items-center justify-center rounded-xl border border-field-border bg-card p-1.5 text-center text-xs leading-tight font-semibold peer-checked:border-accent peer-checked:bg-accent-soft/40 peer-checked:ring-1 peer-checked:ring-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
                      {/* Ô chỉ có logo cho gọn; ngân hàng chưa có logo thì hiện tên để học sinh phân biệt. */}
                      {logo ? <BankLogo src={logo} /> : <span aria-hidden>{r.bankName}</span>}
                    </span>
                    <span className="absolute -top-1.5 -right-1.5 hidden size-5 place-items-center rounded-full bg-accent text-on-accent ring-2 ring-card peer-checked:grid">
                      <Check size={13} strokeWidth={3} aria-hidden />
                    </span>
                  </label>
                );
              })}
            </div>
            {errors.receiveBankId && (
              <p id="receive-bank-error" className="text-sm text-danger">
                {errors.receiveBankId}
              </p>
            )}
          </fieldset>
        ) : (
          <dl className="flex flex-col gap-1.5">
            <dt className="text-[13px] text-text-2">Chuyển vào tài khoản ngân hàng</dt>
            {gift.wallet ? (
              gift.receivers.map((r) => (
                <BankLine key={r.bankId} name={r.bankName} logoUrl={logoOf(r.bankId)} />
              ))
            ) : (
              <BankLine name={gift.bankName} logoUrl={logoOf(gift.bankId)} />
            )}
          </dl>
        )}
        <TextField
          name="accountNumber"
          label="Số tài khoản"
          required
          inputMode="numeric"
          autoComplete="off"
          error={errors.accountNumber}
          data-autofocus
        />
        <TextField
          name="accountName"
          label="Tên chủ tài khoản"
          required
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
