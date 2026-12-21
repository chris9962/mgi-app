"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/TextField";
import { apiSend } from "@/lib/api";
import { ClassForm } from "@/lib/classForm";

export function ClassFormDialog({
  schoolId,
  initial,
  onClose,
}: {
  schoolId: string;
  initial?: { id: string; name: string };
  onClose: () => void;
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const raw = { name: new FormData(event.currentTarget).get("name") };
    const parsed = ClassForm.safeParse(raw);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setError("");
    setFormError("");
    setPending(true);
    const r = initial
      ? await apiSend("PATCH", `/api/admin/classes/${initial.id}`, raw)
      : await apiSend("POST", `/api/admin/schools/${schoolId}/classes`, raw);
    setPending(false);
    if (!r.ok) return r.field === "name" ? setError(r.message) : setFormError(r.message);
    onClose();
    router.refresh();
  }

  return (
    <Dialog
      open
      title={initial ? "Sửa lớp" : "Thêm lớp"}
      onClose={onClose}
      dismissible={!pending}
      width={440}
      footer={
        <>
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" form="class-form" disabled={pending}>
            {initial ? "Lưu" : "Tạo lớp"}
          </Button>
        </>
      }
    >
      <form id="class-form" onSubmit={submit} noValidate className="flex flex-col gap-3.5 pb-1">
        <TextField
          name="name"
          label="Tên lớp"
          required
          maxLength={30}
          autoComplete="off"
          defaultValue={initial?.name}
          error={error}
          data-autofocus
        />
        {formError && (
          <p role="alert" className="text-[12.5px] text-danger">
            {formError}
          </p>
        )}
      </form>
    </Dialog>
  );
}
