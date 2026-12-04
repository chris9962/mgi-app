"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/TextField";
import { CustomerEditForm } from "@/lib/customerForm";
import { studentApi } from "@/lib/studentApi";
import type { StudentState } from "@/lib/studentState";

// Sửa ở màn Kết quả tới khi có ngân hàng Đạt (chốt 2026-12-04); ngân hàng đã có không sửa ở đây vì đổi nó là đổi danh sách ngân hàng được mở.
export function EditDetailsDialog({
  state,
  onClose,
  onChange,
}: {
  state: StudentState;
  onClose: () => void;
  onChange: () => Promise<void>;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const raw = {
      fullName: f.get("fullName"),
      className: f.get("className"),
      parentPhone: f.get("parentPhone"),
    };
    const parsed = CustomerEditForm.safeParse(raw);
    setFormError("");
    if (!parsed.success)
      return setErrors(
        Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])),
      );
    setErrors({});
    setPending(true);
    const r = await studentApi("PATCH", "/api/customers/me/details", raw);
    if (!r.ok) {
      setPending(false);
      if (r.field) return setErrors({ [r.field]: r.message });
      setFormError(r.message);
      // Ngân hàng vừa được Đạt: tải lại để nút sửa ẩn theo.
      if (r.status === 409) await onChange();
      return;
    }
    await onChange();
    onClose();
  }

  return (
    <Dialog
      open
      title="Sửa thông tin"
      onClose={onClose}
      dismissible={!pending}
      width={420}
      footer={
        <>
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" form="details-form" disabled={pending}>
            Lưu
          </Button>
        </>
      }
    >
      <form id="details-form" onSubmit={submit} noValidate className="flex flex-col gap-3.5 pb-1">
        <TextField
          name="fullName"
          label="Họ và tên"
          autoComplete="name"
          defaultValue={state.customer.fullName}
          error={errors.fullName}
          data-autofocus
        />
        <TextField
          name="className"
          label="Lớp"
          autoComplete="off"
          autoCapitalize="characters"
          defaultValue={state.customer.className}
          error={errors.className}
        />
        <TextField
          name="parentPhone"
          label="SĐT phụ huynh"
          type="tel"
          inputMode="numeric"
          autoComplete="off"
          defaultValue={state.parentPhone}
          error={errors.parentPhone}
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
