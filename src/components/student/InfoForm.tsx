"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { DateField } from "@/components/ui/DateField";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/TextField";
import { CONSENT_TITLE } from "@/lib/consent";
import { CustomerForm, needsParentPhone, type CustomerSelfEditInput } from "@/lib/customerForm";
import { vietnamDay } from "@/lib/dates";
import { studentApi, zaloUrlOf } from "@/lib/studentApi";
import { upsertProfile, writeTab } from "@/lib/studentDevice";
import type { PublicSchool } from "@/lib/studentState";
import { dobPickerStart } from "@/lib/typedDate";
import { ConsentSections } from "./Consent";
import type { InfoDraft } from "./DuplicateProfile";
import { Bottom } from "./parts";
import { FloatingSupport } from "./SupportButton";

const EMPTY = { fullName: "", className: "", dob: "", phone: "", parentPhone: "" };
type Key = keyof typeof EMPTY;
type Checked = Key | "consent";
const ORDER: Checked[] = ["fullName", "className", "dob", "phone", "parentPhone", "consent"];

const isDuplicate = (data: unknown) =>
  typeof data === "object" && data !== null && "duplicate" in data;

// initial: học sinh quay lại sửa hồ sơ đã có; không có thì tạo hồ sơ mới.
// draft: thông tin vừa khai bị báo trùng, học sinh bấm Sửa thông tin quay lại form.
// Sửa hồ sơ đã có mà trùng hồ sơ khác cũng hiện màn hồ sơ trùng: hồ sơ kia thường là hồ sơ cũ của chính học sinh.
export function InfoForm({
  school,
  initial,
  draft,
  onSaved,
  onDuplicate,
}: {
  school: PublicSchool;
  initial?: CustomerSelfEditInput;
  draft?: InfoDraft;
  onSaved: () => void;
  onDuplicate?: (draft: InfoDraft, zaloUrl: string) => void;
}) {
  const start = initial ?? draft;
  // Chủ dự án chốt 2026-12-24: hồ sơ mới không có ô Đơn vị, QR lớp thì máy chủ ghi tên lớp, QR trường thì Đơn vị trống. Sửa lại chỉ có ô khi hồ sơ đã có Đơn vị.
  const unitField = Boolean(initial?.className);
  const fixedClass = school.schoolClass?.name;
  const [values, setValues] = useState(() =>
    start
      ? {
          fullName: start.fullName,
          className: start.className,
          dob: start.dob,
          phone: start.phone,
          parentPhone: start.parentPhone ?? "",
        }
      : EMPTY,
  );
  const [touched, setTouched] = useState<Set<Checked>>(new Set());
  const [serverError, setServerError] = useState<{ field?: string; message: string } | null>(null);
  const [pending, setPending] = useState(false);
  // Hồ sơ đã có, hay thông tin vừa khai bị báo trùng, thì học sinh đã đồng ý: không hỏi lại.
  const [consent, setConsent] = useState(Boolean(start));
  const [termsOpen, setTermsOpen] = useState(false);
  const termsLinkId = useId();
  const consentErrorId = useId();

  const raw = {
    ...values,
    schoolId: school.id,
    ...(school.schoolClass ? { classId: school.schoolClass.id } : {}),
    consent,
  };
  const parsed = CustomerForm.safeParse(raw);
  const errors = new Map<string, string>();
  if (!parsed.success)
    for (const issue of parsed.error.issues)
      if (!errors.has(String(issue.path[0]))) errors.set(String(issue.path[0]), issue.message);
  const errorOf = (k: Checked) =>
    (touched.has(k) ? errors.get(k) : undefined) ??
    (serverError?.field === k ? serverError.message : undefined);

  const update = (k: Key, value: string) => {
    setValues((v) => ({ ...v, [k]: value }));
    if (serverError?.field === k) setServerError(null);
  };
  const field = (k: Key) => ({
    name: k,
    value: values[k],
    error: errorOf(k),
    onChange: (e: { target: { value: string } }) => update(k, e.target.value),
    onBlur: () => setTouched((t) => new Set(t).add(k)),
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    // Nút Tiếp tục luôn bấm được (chốt 2026-12-11): bấm khi còn ô thiếu thì báo lỗi mọi ô và đưa con trỏ tới ô thiếu đầu tiên.
    if (!parsed.success) {
      setTouched(new Set(ORDER));
      const first = ORDER.find((k) => errors.has(k));
      if (first) (event.currentTarget.elements.namedItem(first) as HTMLElement | null)?.focus();
      return;
    }
    setPending(true);
    const { fullName, className, dob, phone, parentPhone } = parsed.data;
    const draft = {
      fullName,
      className: fixedClass ?? className,
      dob,
      phone,
      parentPhone: parentPhone ?? "",
    };
    if (initial) {
      const saved = await studentApi("PATCH", "/api/customers/me", values);
      if (!saved.ok && saved.status === 409 && isDuplicate(saved.data) && onDuplicate)
        return onDuplicate(draft, zaloUrlOf(saved.data));
      // 409: hồ sơ đã đổi ở máy chủ (tab khác đã chọn ngân hàng, trường vừa đóng): tải lại để màn khớp máy chủ.
      // 409 có ô lỗi (Đơn vị là lớp đã đóng) thì báo dưới ô đó.
      if (saved.ok || (saved.status === 409 && !saved.field)) return onSaved();
      setPending(false);
      return setServerError({ field: saved.field, message: saved.message });
    }
    const r = await studentApi<{ id: string; token: string }>("POST", "/api/customers", raw, {
      as: false,
    });
    if (!r.ok && r.status === 409 && isDuplicate(r.data) && onDuplicate)
      return onDuplicate(draft, zaloUrlOf(r.data));
    if (!r.ok) {
      setPending(false);
      return setServerError({ field: r.field, message: r.message });
    }
    upsertProfile(localStorage, { id: r.data.id, schoolId: school.id, token: r.data.token });
    writeTab(sessionStorage, { customerId: r.data.id });
    onSaved();
  }

  const consentError = errorOf("consent");
  const formError =
    serverError && !ORDER.includes(serverError.field as Checked) ? serverError.message : "";

  return (
    <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-4">
      <TextField label="Họ và tên" autoComplete="name" required {...field("fullName")} />
      {unitField && (
        <TextField
          label="Đơn vị: Ấp | lớp"
          placeholder="VD: 10A2"
          autoComplete="off"
          {...field("className")}
        />
      )}
      <DateField
        label="Ngày sinh"
        max={vietnamDay()}
        pickerStart={dobPickerStart(vietnamDay())}
        required
        {...field("dob")}
        onChange={(v) => update("dob", v)}
      />
      <TextField
        label="SĐT"
        type="tel"
        inputMode="numeric"
        autoComplete="off"
        required
        {...field("phone")}
      />
      {needsParentPhone(values.dob) && (
        <TextField
          label="SĐT phụ huynh"
          type="tel"
          inputMode="numeric"
          autoComplete="off"
          required
          {...field("parentPhone")}
        />
      )}
      {!initial && (
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-x-1.5">
            <Checkbox
              label="Đồng ý"
              name="consent"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              aria-required
              aria-invalid={consentError ? true : undefined}
              aria-describedby={consentError ? `${termsLinkId} ${consentErrorId}` : termsLinkId}
            />
            <button
              id={termsLinkId}
              type="button"
              onClick={() => setTermsOpen(true)}
              className="min-h-9 text-left text-[13.5px] text-accent-ink underline underline-offset-2"
            >
              điều khoản xử lý dữ liệu cá nhân
            </button>
            <span aria-hidden="true" className="text-[13.5px] text-danger">
              *
            </span>
          </div>
          {consentError && (
            <span id={consentErrorId} className="text-[12.5px] text-danger">
              {consentError}
            </span>
          )}
        </div>
      )}
      <Dialog
        open={termsOpen}
        title={CONSENT_TITLE}
        onClose={() => setTermsOpen(false)}
        footer={
          <Button
            type="button"
            onClick={() => {
              setConsent(true);
              setTermsOpen(false);
            }}
          >
            Đồng ý
          </Button>
        }
      >
        <ConsentSections />
      </Dialog>
      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}
      {/* Sửa thông tin đã có hồ sơ nên nút Zalo mở hộp có thông tin hồ sơ; hồ sơ mới thì mở thẳng link Zalo. */}
      <FloatingSupport
        zaloUrl={school.zaloUrl}
        lines={
          initial && [
            [initial.fullName, initial.className].filter(Boolean).join(" - "),
            school.name,
          ]
        }
        raised
      />
      <Bottom sticky>
        <Button type="submit" large block disabled={pending}>
          Tiếp tục
        </Button>
      </Bottom>
    </form>
  );
}
