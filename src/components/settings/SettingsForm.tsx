"use client";

import { HeartHandshake, MessageSquareText, QrCode, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, inputClass } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { TextField } from "@/components/ui/TextField";
import { apiSend } from "@/lib/api";
import {
  renderConfirmMessage,
  SettingsForm as Schema,
  VOUCHER_VALID_UNIT_LABEL,
  VOUCHER_VALID_UNITS,
  type SettingsValues,
} from "@/lib/settingsForm";
import { QrPreview } from "./QrPreview";

const SAMPLE_CODE = "PVI-KX-000000-0000";

export function SettingsForm({ initial }: { initial: SettingsValues }) {
  const router = useRouter();
  const id = useId();
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  const set = (k: keyof SettingsValues) => (v: string) => setValues((s) => ({ ...s, [k]: v }));

  async function save() {
    setStatus("");
    const parsed = Schema.safeParse(values);
    if (!parsed.success)
      return setErrors(
        Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])),
      );
    setErrors({});
    setPending(true);
    const r = await apiSend("PATCH", "/api/admin/settings", values);
    setPending(false);
    setStatus(r.ok ? "Đã lưu cấu hình." : r.message);
    if (r.ok) router.refresh();
  }

  const textarea = (k: keyof SettingsValues, label: string, rows: number, hint?: string) => {
    const fieldId = `${id}-${k}`;
    return (
      <Field id={fieldId} label={label} error={errors[k]} hint={hint}>
        <textarea
          id={fieldId}
          rows={rows}
          value={values[k]}
          onChange={(e) => set(k)(e.target.value)}
          aria-invalid={errors[k] ? true : undefined}
          aria-describedby={errors[k] ? `${fieldId}-error` : undefined}
          className={`${inputClass} leading-6`}
        />
      </Field>
    );
  };

  const qr = (k: "zaloUrl" | "zaloOaUrl", qrLabel: string, label: string) => (
    <div className="flex items-start gap-4">
      <QrPreview value={values[k]} label={qrLabel} />
      <div className="flex-1">
        <TextField
          label={label}
          value={values[k]}
          onChange={(e) => set(k)(e.target.value)}
          error={errors[k]}
          placeholder="https://zalo.me/…"
        />
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Tin Zalo gửi mã voucher" icon={<Send size={17} aria-hidden />}>
          <div className="flex flex-col gap-3">
            <TextField
              label="Mã mẫu tin ZBS"
              inputMode="numeric"
              value={values.zaloTemplateId}
              onChange={(e) => set("zaloTemplateId")(e.target.value)}
              error={errors.zaloTemplateId}
            />
            <div className="grid grid-cols-2 gap-3">
              <TextField
                label="Hạn dùng voucher"
                inputMode="numeric"
                value={values.voucherValidFor}
                onChange={(e) => set("voucherValidFor")(e.target.value)}
                error={errors.voucherValidFor}
              />
              <Select
                label="Đơn vị"
                value={values.voucherValidUnit}
                onChange={(e) => set("voucherValidUnit")(e.target.value)}
                error={errors.voucherValidUnit}
                options={VOUCHER_VALID_UNITS.map((u) => ({
                  value: u,
                  label: VOUCHER_VALID_UNIT_LABEL[u],
                }))}
              />
            </div>
          </div>
        </Card>
        <Card title="Zalo OA nhận tin xác nhận mua" icon={<QrCode size={17} aria-hidden />}>
          {qr("zaloOaUrl", "QR mở Zalo OA", "Link Zalo OA")}
        </Card>
        <Card title="Tin nhắn xác nhận mua" icon={<MessageSquareText size={17} aria-hidden />}>
          <div className="flex flex-col gap-3">
            {textarea("confirmMessage", "Mẫu tin nhắn", 2)}
            <div>
              <button
                type="button"
                onClick={() => set("confirmMessage")(`${values.confirmMessage}{MA_VOUCHER}`)}
                className="rounded-full border border-line bg-surface px-2.5 py-1 font-mono text-xs hover:border-accent"
                aria-label="Thêm MA_VOUCHER vào mẫu"
              >
                {"{MA_VOUCHER}"}
              </button>
            </div>
            <p className="rounded-[10px] bg-panel p-3 text-[13px] leading-5 wrap-anywhere">
              {renderConfirmMessage(values.confirmMessage, SAMPLE_CODE)}
            </p>
          </div>
        </Card>
        <Card title="QR kết bạn Zalo" icon={<QrCode size={17} aria-hidden />}>
          {qr("zaloUrl", "QR kết bạn Zalo", "Link Zalo")}
        </Card>
        <Card title="Lời cảm ơn ở màn Kết quả" icon={<HeartHandshake size={17} aria-hidden />}>
          {textarea("thanksText", "Nội dung", 2, "Để trống thì dùng câu mặc định")}
        </Card>
      </div>
      <div className="flex items-center justify-end gap-3">
        {status && (
          <span role="status" className="text-sm text-text-2">
            {status}
          </span>
        )}
        <Button onClick={save} disabled={pending}>
          Lưu cấu hình
        </Button>
      </div>
    </div>
  );
}
