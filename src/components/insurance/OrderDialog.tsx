"use client";

import { clsx } from "clsx";
import { ClipboardPaste } from "lucide-react";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { AddressField } from "@/components/ui/AddressField";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/DateField";
import { Dialog } from "@/components/ui/Dialog";
import { Field, inputClass } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { TextField } from "@/components/ui/TextField";
import type { ApiResult } from "@/lib/api";
import { formatDay, vietnamDay } from "@/lib/dates";
import {
  DEFAULT_VEHICLE_TYPE,
  INSURANCE_PRODUCTS,
  nameOnProductChange,
  policyEndDate,
  PRODUCT_LABEL,
  vehicleTypeLabel,
  type InsuranceProduct,
} from "@/lib/insurance";
import { ClaimInsuranceForm, InsuranceOrderForm } from "@/lib/insuranceForm";
import { dobPickerStart } from "@/lib/typedDate";
import { isDay } from "@/lib/urlParams";

export type OrderFormState = {
  product: InsuranceProduct;
  startDate: string;
  fullName: string;
  className: string;
  phone: string;
  address: string;
  dob: string;
  licensePlate: string;
  vehicleType: string;
  chassisNumber: string;
  engineNumber: string;
  householdSize: string;
};

const FIELDS: Record<InsuranceProduct, (keyof OrderFormState)[]> = {
  motorbike: [
    "fullName",
    "phone",
    "address",
    "licensePlate",
    "vehicleType",
    "chassisNumber",
    "engineNumber",
  ],
  electric: ["fullName", "phone", "address", "dob", "householdSize"],
  student: ["fullName", "className"],
};

export function OrderDialog({
  title,
  submitLabel,
  initial,
  schoolName,
  fixedProduct = false,
  forStudent = false,
  voucherNote,
  suggestAddress,
  onSubmit,
  onClose,
}: {
  title: string;
  submitLabel: string;
  initial: OrderFormState;
  schoolName: string;
  fixedProduct?: boolean;
  // Web học sinh: thêm ô mã voucher nhận qua Zalo ở cuối hộp, xe máy không hỏi loại xe, ô bắt buộc có dấu *.
  forStudent?: boolean;
  // Dòng nằm ngay dưới ô mã voucher.
  voucherNote?: ReactNode;
  suggestAddress?: (q: string) => Promise<string[]>;
  // Trả kết quả gọi máy chủ; thành công thì nơi gọi tự đóng hộp.
  onSubmit: (body: unknown) => Promise<ApiResult<unknown>>;
  onClose: () => void;
}) {
  const formId = useId();
  const [values, setValues] = useState(initial);
  const [voucherCode, setVoucherCode] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [overlap, setOverlap] = useState("");
  const [pending, setPending] = useState(false);
  const set = (patch: Partial<OrderFormState>) => {
    setOverlap("");
    setValues((v) => ({ ...v, ...patch }));
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = {
      ...Object.fromEntries(
        (["product", "startDate", ...FIELDS[values.product]] as const).map((k) => [k, values[k]]),
      ),
      ...(overlap ? { acceptOverlap: true } : {}),
      ...(forStudent ? { voucherCode } : {}),
    };
    const issues = [
      ...(InsuranceOrderForm.safeParse(body).error?.issues ?? []),
      ...((forStudent && ClaimInsuranceForm.safeParse(body).error?.issues) || []),
    ];
    if (issues.length)
      return setErrors(
        Object.fromEntries([...issues].reverse().map((i) => [String(i.path[0]), i.message])),
      );
    setErrors({});
    setFormError("");
    setPending(true);
    const r = await onSubmit(body);
    setPending(false);
    if (r.ok) return;
    if (r.field === "acceptOverlap") setOverlap(r.message);
    else if (r.field) setErrors({ [r.field]: r.message });
    else setFormError(r.message);
  }

  const text = (
    key: Exclude<keyof OrderFormState, "product">,
    label: string,
    rest: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <TextField
      label={label}
      value={values[key]}
      onChange={(e) => set({ [key]: e.target.value })}
      error={errors[key]}
      {...rest}
    />
  );
  const pair = "grid grid-cols-2 items-start gap-3 narrow:grid-cols-1";
  const voucherId = `${formId}-voucher`;

  // Trình duyệt trong app Zalo hay chặn đọc bộ nhớ tạm: học sinh vẫn gõ hoặc giữ ô để dán tay.
  async function pasteVoucherCode() {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) return setErrors((e) => ({ ...e, voucherCode: "Bộ nhớ tạm không có mã." }));
      setVoucherCode(text);
      setErrors((e) => ({ ...e, voucherCode: "" }));
    } catch {
      setErrors((e) => ({ ...e, voucherCode: "Không đọc được bộ nhớ tạm. Gõ mã vào ô." }));
    }
  }

  return (
    <Dialog
      open
      title={title}
      onClose={onClose}
      dismissible={!pending}
      footer={
        <>
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" form={formId} disabled={pending}>
            {overlap ? `Vẫn ${submitLabel.toLowerCase()}` : submitLabel}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-3.5 pb-1">
        <Select
          label="Loại bảo hiểm"
          required={forStudent}
          value={values.product}
          disabled={fixedProduct}
          onChange={(e) => {
            const product = e.target.value as InsuranceProduct;
            setErrors({});
            set({
              product,
              fullName: nameOnProductChange(
                values.product,
                product,
                values.fullName,
                initial.fullName,
              ),
            });
          }}
          options={INSURANCE_PRODUCTS.map((p) => ({ value: p, label: PRODUCT_LABEL[p] }))}
          data-autofocus={fixedProduct ? undefined : true}
        />
        <div className={pair}>
          <TextField
            type="date"
            label="Ngày bắt đầu"
            required={forStudent}
            min={vietnamDay()}
            value={values.startDate}
            onChange={(e) => set({ startDate: e.target.value })}
            error={errors.startDate}
            data-autofocus={fixedProduct ? true : undefined}
          />
          <TextField
            label="Ngày kết thúc"
            disabled
            value={isDay(values.startDate) ? formatDay(policyEndDate(values.startDate)) : ""}
          />
        </div>
        {values.product === "student" ? (
          <>
            <div className={pair}>
              {text("fullName", "Họ tên học sinh", { required: forStudent })}
              {text("className", "Lớp (không bắt buộc)")}
            </div>
            <TextField label="Trường" disabled value={schoolName} />
          </>
        ) : (
          <>
            <div className={pair}>
              {text(
                "fullName",
                values.product === "motorbike" ? "Họ tên chủ xe" : "Họ tên chủ hộ",
                { required: forStudent },
              )}
              {text("phone", "SĐT", { inputMode: "numeric", required: forStudent })}
            </div>
            <AddressField
              label="Địa chỉ"
              required={forStudent}
              value={values.address}
              onChange={(address) => set({ address })}
              error={errors.address}
              placeholder="Gõ để tìm Xã, Tỉnh"
              suggest={suggestAddress}
            />
          </>
        )}
        {values.product === "motorbike" && (
          <>
            {forStudent ? (
              text("licensePlate", "Biển số xe", { required: true })
            ) : (
              <div className={pair}>
                {text("licensePlate", "Biển số xe")}
                <Select
                  label="Loại xe"
                  value={values.vehicleType}
                  onChange={(e) => set({ vehicleType: e.target.value })}
                  error={errors.vehicleType}
                  options={[
                    { value: DEFAULT_VEHICLE_TYPE, label: vehicleTypeLabel(DEFAULT_VEHICLE_TYPE) },
                  ]}
                />
              </div>
            )}
            {overlap && (
              <p
                role="alert"
                className="rounded-[10px] border border-warn px-3 py-2 text-sm text-warn-ink"
              >
                {overlap}
              </p>
            )}
            <div className={pair}>
              {text("chassisNumber", "Số khung (không bắt buộc)")}
              {text("engineNumber", "Số máy (không bắt buộc)")}
            </div>
          </>
        )}
        {values.product === "electric" && (
          <div className={pair}>
            <DateField
              label="Ngày sinh"
              required={forStudent}
              max={vietnamDay()}
              pickerStart={dobPickerStart(vietnamDay())}
              value={values.dob}
              onChange={(v) => set({ dob: v })}
              error={errors.dob}
            />
            {text("householdSize", "Số thành viên trong hộ", {
              inputMode: "numeric",
              required: forStudent,
            })}
          </div>
        )}
        {forStudent && (
          <div className="flex flex-col gap-3">
            <Field id={voucherId} label="Mã voucher" required error={errors.voucherCode}>
              <div className="flex gap-2">
                <input
                  id={voucherId}
                  aria-required
                  value={voucherCode}
                  onChange={(e) => {
                    setVoucherCode(e.target.value);
                    setErrors((er) => ({ ...er, voucherCode: "" }));
                  }}
                  placeholder="Mã trong tin Zalo"
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  aria-invalid={errors.voucherCode ? true : undefined}
                  aria-describedby={errors.voucherCode ? `${voucherId}-error` : undefined}
                  className={clsx(inputClass, "min-w-0 flex-1 font-mono")}
                />
                <Button
                  variant="secondary"
                  disabled={pending}
                  onClick={pasteVoucherCode}
                  className="flex-none"
                >
                  <ClipboardPaste size={16} aria-hidden />
                  Dán
                </Button>
              </div>
            </Field>
            {voucherNote}
          </div>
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
