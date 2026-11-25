"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, inputClass } from "@/components/ui/Field";
import { TextField } from "@/components/ui/TextField";
import { apiSend } from "@/lib/api";
import { ConfirmPurchaseForm } from "@/lib/voucherForm";

export function ConfirmPurchaseButton({
  id,
  code,
  fullName,
}: {
  id: string;
  code: string;
  fullName: string;
}) {
  const router = useRouter();
  const formId = useId();
  const textId = useId();
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);

  function close() {
    setOpen(false);
    setErrors({});
    setFormError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const raw = Object.fromEntries(
      ["messageAt", "messageSender", "messageText"].map((k) => [k, String(f.get(k) ?? "")]),
    );
    const parsed = ConfirmPurchaseForm.safeParse(raw);
    if (!parsed.success)
      return setErrors(
        Object.fromEntries(
          parsed.error.issues.toReversed().map((i) => [String(i.path[0]), i.message]),
        ),
      );
    setErrors({});
    setFormError("");
    setPending(true);
    const r = await apiSend("POST", `/api/admin/vouchers/${id}/confirm`, raw);
    setPending(false);
    if (!r.ok) return r.field ? setErrors({ [r.field]: r.message }) : setFormError(r.message);
    close();
    router.refresh();
  }

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => setOpen(true)}
        aria-label={`Xác nhận mua cho ${fullName}`}
      >
        Xác nhận mua
      </Button>
      {open && (
        <Dialog
          open
          title={`Xác nhận mua ${code}`}
          onClose={close}
          dismissible={!pending}
          footer={
            <>
              <Button variant="secondary" disabled={pending} onClick={close}>
                Huỷ
              </Button>
              <Button type="submit" form={formId} disabled={pending}>
                Xác nhận mua
              </Button>
            </>
          }
        >
          <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-3.5 pb-1">
            <div className="grid grid-cols-2 items-start gap-3 narrow:grid-cols-1">
              <TextField
                name="messageAt"
                type="datetime-local"
                label="Giờ nhận tin"
                error={errors.messageAt}
                data-autofocus
              />
              <TextField
                name="messageSender"
                label="Tên Zalo người nhắn"
                error={errors.messageSender}
              />
            </div>
            <Field id={textId} label="Nội dung tin" error={errors.messageText}>
              <textarea
                id={textId}
                name="messageText"
                rows={3}
                aria-invalid={errors.messageText ? true : undefined}
                aria-describedby={errors.messageText ? `${textId}-error` : undefined}
                className={`${inputClass} leading-6`}
              />
            </Field>
            {formError && (
              <p role="alert" className="text-[12.5px] text-danger">
                {formError}
              </p>
            )}
          </form>
        </Dialog>
      )}
    </>
  );
}
