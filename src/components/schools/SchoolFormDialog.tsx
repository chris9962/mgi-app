"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Combobox } from "@/components/ui/Combobox";
import { Dialog } from "@/components/ui/Dialog";
import { Select } from "@/components/ui/Select";
import { TextField } from "@/components/ui/TextField";
import { apiSend } from "@/lib/api";
import { INSURED_GROUP_LABEL, INSURED_GROUPS, type InsuredGroup } from "@/lib/insurance";
import { SchoolForm } from "@/lib/schoolForm";

export type SchoolDefaults = {
  id?: string;
  name: string;
  insuredGroup: InsuredGroup | "";
  bankDoneTextId: string;
  provinceCode: string;
  wardCode: string;
  contactName: string;
  contactPhone: string;
};

export function SchoolFormDialog({
  provinces,
  textSets,
  initial,
  onClose,
}: {
  provinces: { code: string; name: string }[];
  textSets: { id: string; name: string }[];
  initial?: SchoolDefaults;
  onClose: () => void;
}) {
  const router = useRouter();
  const start = initial ?? {
    name: "",
    insuredGroup: "",
    bankDoneTextId: "",
    provinceCode: "",
    wardCode: "",
    contactName: "",
    contactPhone: "",
  };
  const [provinceCode, setProvinceCode] = useState(start.provinceCode);
  const [wardCode, setWardCode] = useState(start.wardCode);
  const [wards, setWards] = useState<{ code: string; name: string }[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [pending, setPending] = useState(false);

  // Tải danh mục xã của tỉnh đang chọn từ máy chủ; đổi tỉnh thì bỏ kết quả của lượt tải cũ.
  useEffect(() => {
    if (!provinceCode) return;
    let stale = false;
    fetch(`/api/admin/wards?province=${provinceCode}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => !stale && setWards(rows))
      .catch(() => !stale && setFormError("Không tải được danh sách xã/phường."));
    return () => {
      stale = true;
    };
  }, [provinceCode]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const raw = {
      name: f.get("name"),
      insuredGroup: f.get("insuredGroup"),
      bankDoneTextId: f.get("bankDoneTextId"),
      provinceCode,
      wardCode,
      contactName: f.get("contactName"),
      contactPhone: f.get("contactPhone"),
    };
    const parsed = SchoolForm.safeParse(raw);
    if (!parsed.success)
      return setErrors(
        Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])),
      );
    setErrors({});
    setFormError("");
    setPending(true);
    const r = start.id
      ? await apiSend("PATCH", `/api/admin/schools/${start.id}`, raw)
      : await apiSend("POST", "/api/admin/schools", raw);
    setPending(false);
    if (!r.ok) return r.field ? setErrors({ [r.field]: r.message }) : setFormError(r.message);
    onClose();
    router.refresh();
  }

  return (
    <Dialog
      open
      title={start.id ? "Sửa trường" : "Thêm trường"}
      onClose={onClose}
      dismissible={!pending}
      footer={
        <>
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" form="school-form" disabled={pending}>
            {start.id ? "Lưu" : "Tạo trường"}
          </Button>
        </>
      }
    >
      <form id="school-form" onSubmit={submit} noValidate className="flex flex-col gap-3.5 pb-1">
        <TextField
          name="name"
          label="Tên trường"
          required
          defaultValue={start.name}
          error={errors.name}
          data-autofocus
        />
        <Select
          name="insuredGroup"
          label="Nhóm đối tượng bảo hiểm"
          required
          defaultValue={start.insuredGroup}
          options={[
            ...(start.insuredGroup ? [] : [{ value: "", label: "Chọn nhóm đối tượng" }]),
            ...INSURED_GROUPS.map((g) => ({ value: g, label: INSURED_GROUP_LABEL[g] })),
          ]}
          error={errors.insuredGroup}
        />
        <Select
          name="bankDoneTextId"
          label="Bộ câu"
          required
          defaultValue={start.bankDoneTextId}
          options={[
            ...(start.bankDoneTextId ? [] : [{ value: "", label: "Chọn bộ câu" }]),
            ...textSets.map((t) => ({ value: t.id, label: t.name })),
          ]}
          error={errors.bankDoneTextId}
        />
        <div className="grid grid-cols-2 items-start gap-3 narrow:grid-cols-1">
          <Select
            label="Tỉnh/thành phố"
            required
            value={provinceCode}
            onChange={(e) => {
              setProvinceCode(e.target.value);
              setWardCode("");
              setWards([]);
            }}
            options={[
              { value: "", label: "Chọn tỉnh/thành phố" },
              ...provinces.map((p) => ({ value: p.code, label: p.name })),
            ]}
            error={errors.provinceCode}
          />
          <Combobox
            label="Xã/phường"
            required
            name="wardCode"
            value={wardCode}
            onChange={setWardCode}
            options={wards.map((w) => ({ value: w.code, label: w.name }))}
            placeholder={provinceCode ? "Gõ để tìm xã/phường…" : "Chọn tỉnh trước"}
            disabled={!provinceCode}
            error={errors.wardCode}
          />
        </div>
        <div className="grid grid-cols-2 items-start gap-3 narrow:grid-cols-1">
          <TextField
            name="contactName"
            label="Họ tên người liên hệ"
            required
            defaultValue={start.contactName}
            error={errors.contactName}
          />
          <TextField
            name="contactPhone"
            label="SĐT người liên hệ"
            required
            inputMode="numeric"
            defaultValue={start.contactPhone}
            error={errors.contactPhone}
          />
        </div>
        {formError && (
          <p role="alert" className="text-[12.5px] text-danger">
            {formError}
          </p>
        )}
      </form>
    </Dialog>
  );
}
