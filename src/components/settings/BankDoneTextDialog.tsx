"use client";

import { clsx } from "clsx";
import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, inputClass } from "@/components/ui/Field";
import { TextField } from "@/components/ui/TextField";
import { apiSend } from "@/lib/api";
import { BankDoneTextForm, type BankDoneTextValues } from "@/lib/bankDoneTextForm";

export type BankDoneTextRow = BankDoneTextValues & { id: string };

const legendClass = "mb-2 p-0 text-[13px] font-bold";

// Câu dài tự xuống hàng và ô cao theo chữ, nên dùng textarea. Câu không nhận dấu xuống dòng: Enter gửi form như ô một dòng.
function Sentence({
  name,
  label,
  defaultValue,
  error,
  tall = false,
}: {
  name: keyof BankDoneTextValues;
  label: string;
  defaultValue?: string;
  error?: string;
  tall?: boolean;
}) {
  const id = useId();
  return (
    <Field id={id} label={label} error={error} required>
      <textarea
        id={id}
        name={name}
        rows={tall ? 2 : 1}
        defaultValue={defaultValue}
        aria-required
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          e.preventDefault();
          e.currentTarget.form?.requestSubmit();
        }}
        className={clsx(inputClass, "field-sizing-content resize-none", tall && "min-h-[58px]")}
      />
    </Field>
  );
}

export function BankDoneTextDialog({
  initial,
  onClose,
}: {
  initial?: BankDoneTextRow;
  onClose: () => void;
}) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const f = new FormData(event.currentTarget);
    const raw = {
      name: f.get("name"),
      invite: f.get("invite"),
      giftLine: f.get("giftLine"),
      thanks: f.get("thanks"),
      rewardLine: f.get("rewardLine"),
    };
    const parsed = BankDoneTextForm.safeParse(raw);
    if (!parsed.success)
      return setErrors(
        Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])),
      );
    setErrors({});
    setFormError("");
    setPending(true);
    const r = initial
      ? await apiSend("PATCH", `/api/admin/bank-done-texts/${initial.id}`, raw)
      : await apiSend("POST", "/api/admin/bank-done-texts", raw);
    setPending(false);
    if (!r.ok) return r.field ? setErrors({ [r.field]: r.message }) : setFormError(r.message);
    onClose();
    router.refresh();
  }

  return (
    <Dialog
      open
      title={initial ? "Sửa bộ câu" : "Thêm bộ câu"}
      onClose={onClose}
      dismissible={!pending}
      footer={
        <>
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" form="bank-done-text-form" disabled={pending}>
            {initial ? "Lưu" : "Tạo bộ câu"}
          </Button>
        </>
      }
    >
      <form
        id="bank-done-text-form"
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-3.5 pb-1"
      >
        <TextField
          name="name"
          label="Tên bộ câu"
          required
          autoComplete="off"
          defaultValue={initial?.name}
          error={errors.name}
          data-autofocus
        />
        <fieldset className="flex flex-col gap-3.5">
          <legend className={legendClass}>Xong ngân hàng thứ 1</legend>
          <Sentence
            name="invite"
            label="Câu mời"
            defaultValue={initial?.invite}
            error={errors.invite}
            tall
          />
          <Sentence
            name="giftLine"
            label="Dòng quà"
            defaultValue={initial?.giftLine}
            error={errors.giftLine}
          />
        </fieldset>
        <fieldset className="flex flex-col gap-3.5">
          <legend className={legendClass}>Từ ngân hàng thứ 2</legend>
          <Sentence
            name="thanks"
            label="Câu cảm ơn"
            defaultValue={initial?.thanks}
            error={errors.thanks}
          />
          <Sentence
            name="rewardLine"
            label="Dòng phần thưởng"
            defaultValue={initial?.rewardLine}
            error={errors.rewardLine}
          />
        </fieldset>
        {formError && (
          <p role="alert" className="text-[12.5px] text-danger">
            {formError}
          </p>
        )}
      </form>
    </Dialog>
  );
}
