"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/TextField";
import { CONSENT_SECTIONS, CONSENT_TITLE } from "@/lib/consent";
import { CustomerForm, needsParentPhone, type CustomerSelfEditInput } from "@/lib/customerForm";
import { vietnamDay } from "@/lib/dates";
import { studentApi, zaloUrlOf } from "@/lib/studentApi";
import { upsertProfile, writeTab } from "@/lib/studentDevice";
import type { StudentSchool } from "@/lib/studentState";
import type { InfoDraft } from "./DuplicateProfile";
import { Bottom } from "./parts";

const EMPTY = { fullName: "", className: "", dob: "", phone: "", parentPhone: "" };
type Key = keyof typeof EMPTY;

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
  school: StudentSchool;
  initial?: CustomerSelfEditInput;
  draft?: InfoDraft;
  onSaved: () => void;
  onDuplicate?: (draft: InfoDraft, zaloUrl: string) => void;
}) {
  const start = initial ?? draft;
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
  const [touched, setTouched] = useState<Set<Key>>(new Set());
  const [serverError, setServerError] = useState<{ field?: string; message: string } | null>(null);
  const [pending, setPending] = useState(false);
  // Hồ sơ đã có, hay thông tin vừa khai bị báo trùng, thì học sinh đã đồng ý: không hỏi lại.
  const [consent, setConsent] = useState(Boolean(start));
  const [termsOpen, setTermsOpen] = useState(false);
  const termsLinkId = useId();

  const raw = { ...values, schoolId: school.id, consent };
  const parsed = CustomerForm.safeParse(raw);
  const errors = new Map<string, string>();
  if (!parsed.success)
    for (const issue of parsed.error.issues)
      if (!errors.has(String(issue.path[0]))) errors.set(String(issue.path[0]), issue.message);
  const errorOf = (k: Key) =>
    (touched.has(k) ? errors.get(k) : undefined) ??
    (serverError?.field === k ? serverError.message : undefined);

  const field = (k: Key) => ({
    name: k,
    value: values[k],
    error: errorOf(k),
    onChange: (e: { target: { value: string } }) => {
      setValues((v) => ({ ...v, [k]: e.target.value }));
      if (serverError?.field === k) setServerError(null);
    },
    onBlur: () => setTouched((t) => new Set(t).add(k)),
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!parsed.success || pending) return;
    setPending(true);
    const { fullName, className, dob, phone, parentPhone } = parsed.data;
    const draft = { fullName, className, dob, phone, parentPhone: parentPhone ?? "" };
    if (initial) {
      const saved = await studentApi("PATCH", "/api/customers/me", values);
      if (!saved.ok && saved.status === 409 && isDuplicate(saved.data) && onDuplicate)
        return onDuplicate(draft, zaloUrlOf(saved.data));
      // 409: hồ sơ đã đổi ở máy chủ (tab khác đã chọn ngân hàng, trường vừa đóng): tải lại để màn khớp máy chủ.
      if (saved.ok || saved.status === 409) return onSaved();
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

  const formError =
    serverError && !(serverError.field && serverError.field in EMPTY) ? serverError.message : "";

  return (
    <form onSubmit={submit} noValidate className="flex flex-1 flex-col gap-4">
      <TextField label="Họ và tên" autoComplete="name" {...field("fullName")} />
      <TextField
        label="Lớp"
        placeholder="11A3"
        autoComplete="off"
        autoCapitalize="characters"
        {...field("className")}
      />
      <TextField label="Ngày sinh" type="date" max={vietnamDay()} {...field("dob")} />
      <TextField
        label="SĐT"
        type="tel"
        inputMode="numeric"
        autoComplete="off"
        {...field("phone")}
      />
      {needsParentPhone(values.dob) && (
        <TextField
          label="SĐT phụ huynh"
          type="tel"
          inputMode="numeric"
          autoComplete="off"
          {...field("parentPhone")}
        />
      )}
      {!initial && (
        <div className="flex flex-wrap items-center gap-x-1.5">
          <Checkbox
            label="Đồng ý"
            name="consent"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
            aria-describedby={termsLinkId}
          />
          <button
            id={termsLinkId}
            type="button"
            onClick={() => setTermsOpen(true)}
            className="min-h-9 text-left text-[13.5px] text-accent-ink underline underline-offset-2"
          >
            điều khoản xử lý dữ liệu cá nhân
          </button>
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
        {CONSENT_SECTIONS.map((section) => (
          <section key={section.title}>
            <h3 className="text-[15px] font-semibold">{section.title}</h3>
            <ul className="list-disc pl-5 text-text-2">
              {section.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        ))}
      </Dialog>
      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}
      <Bottom sticky>
        <Button type="submit" large block disabled={!parsed.success || pending}>
          Tiếp tục
        </Button>
      </Bottom>
    </form>
  );
}
