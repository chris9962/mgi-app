"use client";

import { clsx } from "clsx";
import { ClipboardPaste } from "lucide-react";
import { useId, useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { AddressField } from "@/components/ui/AddressField";
import { Button } from "@/components/ui/Button";
import { CharCount } from "@/components/ui/CharCount";
import { DateField } from "@/components/ui/DateField";
import { Dialog } from "@/components/ui/Dialog";
import { Field, inputClass } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { TextField } from "@/components/ui/TextField";
import type { ApiResult } from "@/lib/api";
import { isUnder18 } from "@/lib/customerForm";
import { formatDay, vietnamDay } from "@/lib/dates";
import {
  DEFAULT_VEHICLE_TYPE,
  GENDER_LABEL,
  GENDERS,
  INSURANCE_PRODUCTS,
  policyEndDate,
  PRODUCT_LABEL,
  studentAddress,
  valueOnProductChange,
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
  schoolName: string;
  phone: string;
  address: string;
  dob: string;
  gender: string;
  idNumber: string;
  parentName: string;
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
  student: [
    "fullName",
    "className",
    "schoolName",
    "address",
    "dob",
    "gender",
    "idNumber",
    "parentName",
  ],
};

export function OrderDialog({
  title,
  submitLabel,
  initial,
  fixedProduct = false,
  forStudent = false,
  classHidden = false,
  idNumberHidden = false,
  voucherNote,
  suggestAddress,
  onSubmit,
  onClose,
}: {
  title: string;
  submitLabel: string;
  initial: OrderFormState;
  fixedProduct?: boolean;
  // Web học sinh: thêm ô mã voucher nhận qua Zalo ở cuối hộp, xe máy không hỏi loại xe.
  forStudent?: boolean;
  // Form Nhận bảo hiểm của học sinh: máy chủ lấy Đơn vị của hồ sơ.
  classHidden?: boolean;
  // Đơn đã có CCCD mà người sửa không có quyền xem: máy chủ dùng số của đơn.
  idNumberHidden?: boolean;
  // Dòng nằm ngay dưới ô mã voucher.
  voucherNote?: ReactNode;
  suggestAddress?: (q: string) => Promise<string[]>;
  // Trả kết quả gọi máy chủ; thành công thì nơi gọi tự đóng hộp.
  onSubmit: (body: unknown) => Promise<ApiResult<unknown>>;
  onClose: () => void;
}) {
  const formId = useId();
  const [values, setValues] = useState(initial);
  // null: chưa ai sửa địa chỉ của đơn học sinh, ô đổi theo Đơn vị và Trường.
  const [ownAddress, setOwnAddress] = useState(
    initial.product === "student" && initial.address && initial.address !== studentAddress(initial)
      ? initial.address
      : null,
  );
  const [voucherCode, setVoucherCode] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const [overlap, setOverlap] = useState("");
  const [pending, setPending] = useState(false);
  const schoolAddress = ownAddress ?? studentAddress(values);
  const set = (patch: Partial<OrderFormState>) => {
    setOverlap("");
    setValues((v) => ({ ...v, ...patch }));
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const sent = values.product === "student" ? { ...values, address: schoolAddress } : values;
    const body = {
      ...Object.fromEntries(
        (["product", "startDate", ...FIELDS[values.product]] as const)
          .filter((k) => !(idNumberHidden && k === "idNumber"))
          .map((k) => [k, sent[k]]),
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
    rest: Partial<ComponentProps<typeof TextField>> = {},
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
  const dobField = (
    <DateField
      label="Ngày sinh"
      required
      max={vietnamDay()}
      pickerStart={dobPickerStart(vietnamDay())}
      value={values.dob}
      onChange={(v) => set({ dob: v })}
      error={errors.dob}
    />
  );
  const fullNameField = text("fullName", "Họ tên học sinh", { required: true });
  const classField = text("className", "Đơn vị: Ấp | lớp");
  const schoolField = text("schoolName", "Trường", { required: true });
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
          required={!fixedProduct}
          value={values.product}
          disabled={fixedProduct}
          onChange={(e) => {
            const product = e.target.value as InsuranceProduct;
            setErrors({});
            set({
              product,
              fullName: valueOnProductChange(
                values.product,
                product,
                values.fullName,
                initial.fullName,
              ),
              dob: valueOnProductChange(values.product, product, values.dob, initial.dob),
            });
          }}
          options={INSURANCE_PRODUCTS.map((p) => ({ value: p, label: PRODUCT_LABEL[p] }))}
          data-autofocus={fixedProduct ? undefined : true}
        />
        <div className={pair}>
          <TextField
            type="date"
            label="Ngày bắt đầu"
            required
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
            {forStudent ? (
              fullNameField
            ) : (
              <div className={pair}>
                {fullNameField}
                {classField}
              </div>
            )}
            <div className={pair}>
              {dobField}
              <Select
                label="Giới tính"
                required
                value={values.gender}
                onChange={(e) => set({ gender: e.target.value })}
                error={errors.gender}
                options={[
                  { value: "", label: "Chọn giới tính" },
                  ...GENDERS.map((g) => ({ value: g, label: GENDER_LABEL[g] })),
                ]}
                className={clsx(inputClass, !values.gender && "text-text-3!")}
              />
            </div>
            {!idNumberHidden &&
              text("idNumber", "CCCD của học sinh", {
                required: true,
                inputMode: "numeric",
                autoComplete: "off",
                maxLength: 12,
                labelAppend: <CharCount value={values.idNumber} max={12} />,
              })}
            {isDay(values.dob) &&
              isUnder18(values.dob, vietnamDay()) &&
              text("parentName", "Họ tên phụ huynh", { required: true, autoComplete: "off" })}
            {forStudent && !classHidden ? (
              <div className={pair}>
                {classField}
                {schoolField}
              </div>
            ) : (
              schoolField
            )}
            {text("address", "Địa chỉ", {
              value: schoolAddress,
              onChange: (e) => setOwnAddress(e.target.value),
            })}
          </>
        ) : (
          <>
            <div className={pair}>
              {text(
                "fullName",
                values.product === "motorbike" ? "Họ tên chủ xe" : "Họ tên chủ hộ",
                { required: true },
              )}
              {text("phone", "SĐT", { inputMode: "numeric", required: true })}
            </div>
            <AddressField
              label="Địa chỉ"
              required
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
                {text("licensePlate", "Biển số xe", { required: true })}
                <Select
                  label="Loại xe"
                  required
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
              {text("chassisNumber", "Số khung")}
              {text("engineNumber", "Số máy")}
            </div>
          </>
        )}
        {values.product === "electric" && (
          <div className={pair}>
            {dobField}
            {text("householdSize", "Số thành viên trong hộ", {
              inputMode: "numeric",
              required: true,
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
