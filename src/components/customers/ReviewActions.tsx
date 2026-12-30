"use client";

import { ImageUp, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, inputClass } from "@/components/ui/Field";
import { NoteSuggestions } from "@/components/ui/NoteSuggestions";
import { Select } from "@/components/ui/Select";
import { ConfirmDialog } from "@/components/users/ConfirmDialog";
import { apiSend } from "@/lib/api";
import { MAX_IMAGE_BYTES } from "@/lib/imageKey";
import { FAIL_REASON_MAX, FAIL_REASONS } from "@/lib/reviewForm";
import type { CustomerBankStatus } from "@/lib/studentState";

const TOO_LARGE = "Ảnh lớn hơn 20 MB.";

type Bank = {
  id: string;
  name: string;
  status: CustomerBankStatus;
  note: string;
  slots: { id: string; name: string }[];
  photos: string[];
};

function ReplaceDialog({ bank, onClose }: { bank: Bank; onClose: () => void }) {
  const router = useRouter();
  const fileId = useId();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const pending = uploading || refreshing;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) return setErrors({ file: "Chọn ảnh." });
    // Như imageProblem của mgst-app: chặn ở trình duyệt để báo ngay, máy chủ vẫn kiểm lại.
    if (file.size > MAX_IMAGE_BYTES) return setErrors({ file: TOO_LARGE });
    setErrors({});
    setUploading(true);
    try {
      const res = await fetch(`/api/admin/customer-banks/${bank.id}/photos`, {
        method: "POST",
        body: form,
      });
      // Nginx chặn request quá client_max_body_size trước khi vào app, trả trang HTML chứ không phải JSON.
      if (res.status === 413) return setErrors({ file: TOO_LARGE });
      const data = res.ok ? null : await res.json().catch(() => null);
      if (!res.ok)
        return setErrors({
          [data?.field ?? "form"]: data?.message ?? "Không tải được ảnh lên. Thử lại.",
        });
      // Hộp đóng cùng lúc ảnh mới hiện: đóng trước thì mạng chậm, người kiểm bấm Đạt trên danh sách ảnh cũ và nhận 409 cho chính ảnh mình tải.
      startTransition(() => {
        onClose();
        router.refresh();
      });
    } catch {
      setErrors({ form: "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại." });
    } finally {
      setUploading(false);
    }
  }

  return (
    <Dialog
      open
      title="Tải ảnh thay thế"
      onClose={onClose}
      dismissible={!pending}
      footer={
        <>
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" form="replace-photo" disabled={pending}>
            {pending ? "Đang tải ảnh" : "Tải lên"}
          </Button>
        </>
      }
    >
      <form id="replace-photo" onSubmit={submit} noValidate className="flex flex-col gap-3.5 pb-1">
        <Select
          label="Khung ảnh"
          required
          name="slotId"
          options={bank.slots.map((s) => ({ value: s.id, label: s.name }))}
          error={errors.slotId}
          data-autofocus
        />
        <Field id={fileId} label="Ảnh" required error={errors.file}>
          <input
            id={fileId}
            aria-required
            name="file"
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic"
            aria-invalid={errors.file ? true : undefined}
            aria-describedby={errors.file ? `${fileId}-error` : undefined}
            className={inputClass}
          />
        </Field>
        {errors.form && (
          <p role="alert" className="text-[12.5px] text-danger">
            {errors.form}
          </p>
        )}
      </form>
    </Dialog>
  );
}

export function NoteDialog({
  title,
  label,
  url,
  note,
  onClose,
}: {
  title: string;
  label: string;
  url: string;
  note: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const id = useId();
  const [errors, setErrors] = useState<{ note?: string; form?: string }>({});
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    const r = await apiSend("PUT", url, {
      note: String(new FormData(event.currentTarget).get("note") ?? ""),
    });
    setPending(false);
    // Mất mạng hay ngân hàng vừa bị bỏ giao không phải lỗi của ghi chú: báo ở dòng chung, không đánh dấu ô sai.
    if (!r.ok) return setErrors(r.field === "note" ? { note: r.message } : { form: r.message });
    onClose();
    router.refresh();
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
          <Button type="submit" form="review-note" disabled={pending}>
            Lưu
          </Button>
        </>
      }
    >
      <form id="review-note" onSubmit={submit} noValidate className="flex flex-col gap-3.5 pb-1">
        <Field id={id} label={label} error={errors.note}>
          <textarea
            id={id}
            name="note"
            rows={5}
            maxLength={1000}
            defaultValue={note}
            data-autofocus
            aria-invalid={errors.note ? true : undefined}
            aria-describedby={errors.note ? `${id}-error` : undefined}
            className={inputClass}
          />
        </Field>
        {errors.form && (
          <p role="alert" className="text-[12.5px] text-danger">
            {errors.form}
          </p>
        )}
      </form>
    </Dialog>
  );
}

export function NoteButton({ bank }: { bank: Bank }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Sửa ghi chú ${bank.name}`}
        className="grid size-8 place-items-center rounded-lg text-text-2 hover:bg-surface hover:text-text"
      >
        <Pencil size={15} aria-hidden />
      </button>
      {open && (
        <NoteDialog
          title="Ghi chú nội bộ"
          label={`Ghi chú cho ${bank.name}`}
          url={`/api/admin/customer-banks/${bank.id}/note`}
          note={bank.note}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

type MarkError = { message: string; field?: string };

function FailDialog({
  bank,
  busy,
  onClose,
  onSubmit,
}: {
  bank: Bank;
  busy: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<MarkError | null>;
}) {
  const id = useId();
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ reason?: string; form?: string }>({});
  const [pending, setPending] = useState(false);
  const locked = pending || busy;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason.trim()) return setErrors({ reason: "Nhập lý do không đạt." });
    setErrors({});
    setPending(true);
    try {
      const e = await onSubmit(reason);
      if (e) setErrors(e.field === "reason" ? { reason: e.message } : { form: e.message });
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      title="Đánh dấu Không đạt"
      onClose={onClose}
      dismissible={!locked}
      footer={
        <>
          <Button variant="secondary" disabled={locked} onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" form="review-fail" variant="danger" disabled={locked}>
            Không đạt
          </Button>
        </>
      }
    >
      <form id="review-fail" onSubmit={submit} noValidate className="flex flex-col gap-3.5 pb-1">
        <p>{`Đánh dấu Không đạt cho ${bank.name}?`}</p>
        <Field id={id} label="Lý do không đạt" required error={errors.reason}>
          <textarea
            id={id}
            aria-required
            name="reason"
            rows={3}
            maxLength={FAIL_REASON_MAX}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            data-autofocus
            aria-invalid={errors.reason ? true : undefined}
            aria-describedby={errors.reason ? `${id}-error` : undefined}
            className={inputClass}
          />
        </Field>
        <NoteSuggestions
          value={reason}
          options={FAIL_REASONS}
          onChange={setReason}
          fieldLabel="lý do không đạt"
        />
        {errors.form && (
          <p role="alert" className="text-[12.5px] text-danger">
            {errors.form}
          </p>
        )}
      </form>
    </Dialog>
  );
}

export function ReviewActions({ bank }: { bank: Bank }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"passed" | "failed" | "replace" | null>(null);
  const [refreshing, startTransition] = useTransition();
  const open = bank.status === "pending" || bank.status === "failed";
  if (!open) return null;

  const mark = async (result: "passed" | "failed", reason?: string): Promise<MarkError | null> => {
    const r = await apiSend("POST", `/api/admin/customer-banks/${bank.id}/review`, {
      result,
      expected: bank.status,
      photos: bank.photos,
      reason,
    });
    if (!r.ok) return r;
    // Như hộp Tải ảnh thay thế: đóng trước khi trạng thái mới hiện thì mạng chậm, bấm Đạt trên trạng thái cũ nhận 409.
    startTransition(() => {
      setDialog(null);
      router.refresh();
    });
    return null;
  };

  return (
    <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-4">
      <Button onClick={() => setDialog("passed")}>Đạt</Button>
      {bank.status === "pending" && (
        <Button variant="danger" onClick={() => setDialog("failed")}>
          Không đạt
        </Button>
      )}
      {bank.slots.length > 0 && (
        <Button variant="secondary" onClick={() => setDialog("replace")}>
          <ImageUp size={16} aria-hidden />
          Tải ảnh thay thế
        </Button>
      )}
      {dialog === "passed" && (
        <ConfirmDialog
          open
          title="Đánh dấu Đạt"
          text={`Đánh dấu Đạt cho ${bank.name}?`}
          confirmLabel="Đạt"
          busy={refreshing}
          onClose={() => setDialog(null)}
          onConfirm={async () => (await mark("passed"))?.message ?? null}
        />
      )}
      {dialog === "failed" && (
        <FailDialog
          bank={bank}
          busy={refreshing}
          onClose={() => setDialog(null)}
          onSubmit={(reason) => mark("failed", reason)}
        />
      )}
      {dialog === "replace" && <ReplaceDialog bank={bank} onClose={() => setDialog(null)} />}
    </div>
  );
}
