"use client";

import { Lock } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/TextField";
import { CustomerEditForm, needsParentPhone } from "@/lib/customerForm";
import { vietnamDay } from "@/lib/dates";
import { studentApi } from "@/lib/studentApi";
import type { StudentState } from "@/lib/studentState";
import { dobPickerStart } from "@/lib/typedDate";

// Sửa ở màn Kết quả tới khi có ngân hàng Đạt (chốt 2026-12-04), sau đó chỉ xem (chốt 2026-12-05); ngân hàng đã có không sửa ở đây vì đổi nó là đổi danh sách ngân hàng được mở.
export function EditDetailsDialog({
  state,
  locked,
  onClose,
  onChange,
}: {
  state: StudentState;
  locked: boolean;
  onClose: () => void;
  onChange: () => Promise<void>;
}) {
  const [typedDob, setDob] = useState(state.dob ?? "");
  // Hộp khoá lúc đang sửa thì hiện ngày đã lưu như các ô khác, không giữ ngày vừa chọn.
  const dob = locked ? (state.dob ?? "") : typedDob;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const raw = {
      fullName: f.get("fullName"),
      className: f.get("className") ?? "",
      dob,
      phone: f.get("phone"),
      parentPhone: f.get("parentPhone") ?? "",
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
      // Ngân hàng vừa được Đạt: tải lại để hộp chuyển sang chỉ xem.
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
        locked ? (
          <Button variant="secondary" onClick={onClose}>
            Đóng
          </Button>
        ) : (
          <>
            <Button variant="secondary" disabled={pending} onClick={onClose}>
              Huỷ
            </Button>
            <Button type="submit" form="details-form" disabled={pending}>
              Lưu
            </Button>
          </>
        )
      }
    >
      {/* key: hộp khoá lúc đang sửa thì ô hiện lại dữ liệu đã lưu, không giữ chữ vừa gõ. */}
      <form
        key={String(locked)}
        id="details-form"
        onSubmit={submit}
        noValidate
        className="flex flex-col gap-3.5 pb-1"
      >
        {locked && (
          <p className="flex items-center gap-2.5 rounded-xl bg-surface px-3.5 py-3 text-sm">
            <Lock size={18} aria-hidden className="flex-none text-text-2" />
            Hồ sơ đã duyệt, không thể thay đổi.
          </p>
        )}
        <TextField
          name="fullName"
          label="Họ và tên"
          autoComplete="name"
          defaultValue={state.customer.fullName}
          error={errors.fullName}
          disabled={locked}
          required={!locked}
          data-autofocus={locked ? undefined : true}
        />
        {/* Chủ dự án chốt 2026-12-24: hồ sơ không có Đơn vị thì học sinh không gõ Đơn vị. */}
        {state.customer.className && (
          <TextField
            name="className"
            label="Đơn vị: Ấp | lớp"
            placeholder="VD: 10A2"
            autoComplete="off"
            defaultValue={state.customer.className}
            error={errors.className}
            disabled={locked}
          />
        )}
        <DateField
          name="dob"
          label="Ngày sinh"
          max={vietnamDay()}
          pickerStart={dobPickerStart(vietnamDay())}
          value={dob}
          onChange={setDob}
          error={errors.dob}
          disabled={locked}
          required={!locked}
        />
        <TextField
          name="phone"
          label="SĐT"
          type="tel"
          inputMode="numeric"
          autoComplete="off"
          defaultValue={state.phone}
          error={errors.phone}
          disabled={locked}
          required={!locked}
        />
        {needsParentPhone(dob) && (
          <TextField
            name="parentPhone"
            label="SĐT phụ huynh"
            type="tel"
            inputMode="numeric"
            autoComplete="off"
            defaultValue={state.parentPhone ?? ""}
            error={errors.parentPhone}
            disabled={locked}
            required={!locked}
          />
        )}
        {!locked && formError && (
          <p role="alert" className="text-sm text-danger">
            {formError}
          </p>
        )}
      </form>
    </Dialog>
  );
}
