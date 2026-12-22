"use client";

import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/TextField";
import { apiSend } from "@/lib/api";
import { CustomerEditForm, needsParentPhone } from "@/lib/customerForm";
import { vietnamDay } from "@/lib/dates";
import { dobPickerStart } from "@/lib/typedDate";

export type CustomerEditDefaults = {
  id: string;
  fullName: string;
  className: string;
  dob: string | null;
  phone: string;
  parentPhone: string | null;
};

export function CustomerEditButton({ customer }: { customer: CustomerEditDefaults }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Pencil size={16} aria-hidden />
        Sửa thông tin
      </Button>
      {open && <CustomerEditDialog customer={customer} onClose={() => setOpen(false)} />}
    </>
  );
}

// Dựng lại mỗi lần mở: ô Ngày sinh lấy ngày đã lưu mới nhất sau router.refresh.
function CustomerEditDialog({
  customer,
  onClose,
}: {
  customer: CustomerEditDefaults;
  onClose: () => void;
}) {
  const router = useRouter();
  const [dob, setDob] = useState(customer.dob ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const raw = {
      ...Object.fromEntries(
        ["fullName", "className", "phone", "parentPhone"].map((k) => [k, String(f.get(k) ?? "")]),
      ),
      dob,
    };
    const parsed = CustomerEditForm.safeParse(raw);
    if (!parsed.success)
      return setErrors(
        Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])),
      );
    setErrors({});
    setFormError("");
    setPending(true);
    const r = await apiSend("PATCH", `/api/admin/customers/${customer.id}`, raw);
    setPending(false);
    if (!r.ok) return r.field ? setErrors({ [r.field]: r.message }) : setFormError(r.message);
    onClose();
    router.refresh();
  }

  return (
    <Dialog
      open
      title="Sửa thông tin"
      onClose={onClose}
      dismissible={!pending}
      footer={
        <>
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" form="customer-edit" disabled={pending}>
            Lưu
          </Button>
        </>
      }
    >
      <form id="customer-edit" onSubmit={submit} noValidate className="flex flex-col gap-3.5 pb-1">
        <div className="grid grid-cols-[2fr_1fr] items-start gap-3 narrow:grid-cols-1">
          <TextField
            name="fullName"
            label="Họ tên"
            defaultValue={customer.fullName}
            error={errors.fullName}
            required
            data-autofocus
          />
          <TextField
            name="className"
            label="Đơn vị: Ấp | lớp"
            placeholder="VD: 10A2"
            defaultValue={customer.className}
            error={errors.className}
          />
        </div>
        <DateField
          name="dob"
          label="Ngày sinh"
          max={vietnamDay()}
          pickerStart={dobPickerStart(vietnamDay())}
          value={dob}
          onChange={setDob}
          error={errors.dob}
          required
        />
        <TextField
          name="phone"
          label="SĐT"
          inputMode="numeric"
          defaultValue={customer.phone}
          error={errors.phone}
          required
        />
        {needsParentPhone(dob) && (
          <TextField
            name="parentPhone"
            label="SĐT phụ huynh"
            inputMode="numeric"
            defaultValue={customer.parentPhone ?? ""}
            error={errors.parentPhone}
            required
          />
        )}
        {formError && (
          <p role="alert" className="text-[12.5px] text-danger">
            {formError}
          </p>
        )}
      </form>
    </Dialog>
  );
}
