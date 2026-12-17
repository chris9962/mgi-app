"use client";

import { clsx } from "clsx";
import {
  Ban,
  CircleCheck,
  ClipboardPaste,
  Hand,
  Pencil,
  RotateCcw,
  Send,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, inputClass } from "@/components/ui/Field";
import { TextField } from "@/components/ui/TextField";
import { ConfirmDialog } from "@/components/users/ConfirmDialog";
import { apiSend } from "@/lib/api";
import { MAX_IMAGE_BYTES } from "@/lib/imageKey";
import { defaultStartDate, type OrderAction } from "@/lib/insurance";
import { CancelOrderForm, FinishOrderForm } from "@/lib/insuranceForm";
import { OrderDialog, type OrderFormState } from "./OrderDialog";

const TOO_LARGE = "Ảnh lớn hơn 20 MB.";
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

// Đơn vừa đổi ở tab khác thì máy chủ trả 409: đóng hộp phải tải lại trang, các nút của trạng thái cũ không dùng được nữa.
const isStale = (r: { status?: number }) => r.status === 409;

type SimpleAction = "take" | "manual" | "resend";
// Lượt gửi trước không rõ kết quả: lập đơn nữa trên cổng PVI có thể ra hai hợp đồng.
const checkPvi = (pviSent: boolean) =>
  pviSent ? " Đơn có thể đã có trên PVI, tra PVI trước khi lập đơn." : "";
const SIMPLE: Record<
  SimpleAction,
  { label: string; icon: LucideIcon; text: (code: string, pviSent: boolean) => string }
> = {
  take: {
    label: "Nhận làm tay",
    icon: Hand,
    text: (code, pviSent) => `Nhận đơn ${code} để làm tay?${checkPvi(pviSent)}`,
  },
  manual: {
    label: "Chuyển làm tay",
    icon: Wrench,
    text: (code, pviSent) => `Chuyển đơn ${code} sang làm tay?${checkPvi(pviSent)}`,
  },
  resend: {
    label: "Gửi lại PVI",
    icon: Send,
    text: (code) => `Gửi lại đơn ${code} sang PVI?`,
  },
};

function FinishDialog({
  orderId,
  onStale,
  onClose,
}: {
  orderId: string;
  onStale: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const formId = useId();
  const fileId = useId();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  // blob: không tự thu hồi; ref giữ bản mới nhất cho lúc hộp đóng.
  const previewRef = useRef<string | null>(null);
  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  const show = useCallback((file: File | null) => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = file ? URL.createObjectURL(file) : null;
    setPreview(previewRef.current);
    setErrors((e) => ({ ...e, file: "" }));
  }, []);

  // Ảnh dán đi vào chính ô chọn file: ô hiện tên file và form gửi ảnh như ảnh chọn từ máy.
  const attach = useCallback(
    (file: File) => {
      if (!fileRef.current) return;
      const list = new DataTransfer();
      list.items.add(file);
      fileRef.current.files = list.files;
      show(file);
    },
    [show],
  );

  async function pasteFromClipboard() {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => IMAGE_TYPES.includes(t));
        if (type)
          return attach(
            new File([await item.getType(type)], `giay-chung-nhan.${type.slice(6)}`, { type }),
          );
      }
      setErrors((e) => ({ ...e, file: "Bộ nhớ tạm không có ảnh." }));
    } catch {
      setErrors((e) => ({ ...e, file: "Không đọc được bộ nhớ tạm. Bấm Ctrl + V để dán ảnh." }));
    }
  }

  // Như trang chi tiết đơn của mgst-app: chụp màn hình xong bấm Ctrl + V ở đâu trong hộp cũng được. Đang gõ ô chữ mà bộ nhớ tạm có chữ thì để dán chữ.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest?.(
        "input:not([type=file]), textarea",
      );
      if (typing && e.clipboardData?.getData("text")) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => IMAGE_TYPES.includes(f.type));
      if (!file) return;
      e.preventDefault();
      attach(file);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [attach]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parsed = FinishOrderForm.safeParse({ policyNumber: form.get("policyNumber") });
    if (!parsed.success) return setErrors({ policyNumber: parsed.error.issues[0].message });
    const file = form.get("file");
    if (!(file instanceof File) || !file.size)
      return setErrors({ file: "Chọn ảnh giấy chứng nhận." });
    if (file.size > MAX_IMAGE_BYTES) return setErrors({ file: TOO_LARGE });
    setErrors({});
    setPending(true);
    try {
      const res = await fetch(`/api/admin/insurance/${orderId}/finish`, {
        method: "POST",
        body: form,
      });
      // Nginx chặn request quá client_max_body_size trước khi vào app, trả trang HTML chứ không phải JSON.
      if (res.status === 413) return setErrors({ file: TOO_LARGE });
      const data = res.ok ? null : await res.json().catch(() => null);
      if (isStale(res)) onStale();
      if (!res.ok)
        return setErrors({
          [data?.field ?? "form"]: data?.message ?? "Không tải được ảnh lên. Thử lại.",
        });
      onClose();
      router.refresh();
    } catch {
      setErrors({ form: "Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại." });
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open
      title="Hoàn thành đơn"
      onClose={onClose}
      dismissible={!pending}
      footer={
        <>
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" form={formId} disabled={pending}>
            Hoàn thành
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-3.5 pb-1">
        <TextField
          name="policyNumber"
          label="Số giấy chứng nhận"
          error={errors.policyNumber}
          data-autofocus
        />
        <Field id={fileId} label="Ảnh giấy chứng nhận" error={errors.file}>
          <div className="flex gap-2">
            <input
              ref={fileRef}
              id={fileId}
              name="file"
              type="file"
              accept={IMAGE_TYPES.join(",")}
              aria-invalid={errors.file ? true : undefined}
              aria-describedby={errors.file ? `${fileId}-error` : undefined}
              className={`${inputClass} min-w-0 flex-1`}
              onChange={(e) => show(e.target.files?.[0] ?? null)}
            />
            <Button variant="secondary" disabled={pending} onClick={pasteFromClipboard}>
              <ClipboardPaste size={16} aria-hidden />
              Dán ảnh
            </Button>
          </div>
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element -- blob: của ảnh chưa tải lên, next/image không đọc được
            <img
              src={preview}
              alt="Ảnh vừa chọn"
              className="max-h-56 w-auto self-start rounded-md border border-line"
            />
          )}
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

const PviNote = ({ children }: { children: string }) => (
  <p className="rounded-[10px] border border-warn px-3 py-2 text-sm text-warn-ink">{children}</p>
);

function CancelDialog({
  orderId,
  pviSent,
  onStale,
  onClose,
}: {
  orderId: string;
  pviSent: boolean;
  onStale: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const formId = useId();
  const [errors, setErrors] = useState<{ reason?: string; form?: string }>({});
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const raw = { reason: String(new FormData(event.currentTarget).get("reason") ?? "") };
    const parsed = CancelOrderForm.safeParse(raw);
    if (!parsed.success) return setErrors({ reason: parsed.error.issues[0].message });
    setErrors({});
    setPending(true);
    const r = await apiSend("POST", `/api/admin/insurance/${orderId}/cancel`, raw);
    setPending(false);
    if (!r.ok) {
      if (isStale(r)) onStale();
      return setErrors(r.field === "reason" ? { reason: r.message } : { form: r.message });
    }
    onClose();
    router.refresh();
  }

  return (
    <Dialog
      open
      title="Huỷ đơn"
      onClose={onClose}
      dismissible={!pending}
      footer={
        <>
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            Đóng
          </Button>
          <Button variant="danger" type="submit" form={formId} disabled={pending}>
            Huỷ đơn
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-3.5 pb-1">
        {pviSent && <PviNote>Huỷ ở đây không huỷ hợp đồng bên PVI.</PviNote>}
        <TextField name="reason" label="Lý do huỷ" error={errors.reason} data-autofocus />
        {errors.form && (
          <p role="alert" className="text-[12.5px] text-danger">
            {errors.form}
          </p>
        )}
      </form>
    </Dialog>
  );
}

export function OrderActions({
  order,
  actions,
  initial,
  schoolName,
  idNumberHidden,
  statusOverride,
}: {
  order: { id: string; code: string; pviSent: boolean };
  actions: OrderAction[];
  initial: OrderFormState;
  schoolName: string;
  idNumberHidden: boolean;
  statusOverride?: ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<OrderAction | null>(null);
  const [stale, setStale] = useState(false);
  const onStale = () => setStale(true);
  function close() {
    setOpen(null);
    if (stale) router.refresh();
    setStale(false);
  }
  const has = (a: OrderAction) => actions.includes(a);
  const simple = open === "take" || open === "manual" || open === "resend" ? open : null;
  const hasMain = actions.some((a) => a !== "cancel");
  const icon = (Icon: LucideIcon) => <Icon size={16} aria-hidden />;

  return (
    <div className="flex flex-col gap-3">
      {hasMain && (
        <div className="flex flex-wrap justify-end gap-[8.8px]">
          {has("edit") && (
            <Button variant="secondary" onClick={() => setOpen("edit")}>
              {icon(Pencil)}
              Sửa đơn
            </Button>
          )}
          {(["resend", "manual", "take"] as const).filter(has).map((a) => (
            <Button
              key={a}
              variant={a === "take" ? "primary" : "secondary"}
              onClick={() => setOpen(a)}
            >
              {icon(SIMPLE[a].icon)}
              {SIMPLE[a].label}
            </Button>
          ))}
          {has("finish") && (
            <Button onClick={() => setOpen("finish")}>
              {icon(CircleCheck)}
              Hoàn thành
            </Button>
          )}
          {has("recreate") && (
            <Button onClick={() => setOpen("recreate")}>
              {icon(RotateCcw)}
              Cấp lại
            </Button>
          )}
        </div>
      )}
      {(statusOverride || has("cancel")) && (
        <div
          className={clsx(
            "flex flex-wrap items-start gap-[8.8px]",
            hasMain && "border-t border-line pt-3",
          )}
        >
          {statusOverride}
          {has("cancel") && (
            <Button variant="danger" className="ml-auto" onClick={() => setOpen("cancel")}>
              {icon(Ban)}
              Huỷ đơn
            </Button>
          )}
        </div>
      )}
      {open === "recreate" && (
        <OrderDialog
          title="Cấp lại đơn"
          submitLabel="Cấp lại"
          initial={{
            ...initial,
            startDate:
              initial.startDate < defaultStartDate() ? defaultStartDate() : initial.startDate,
          }}
          schoolName={schoolName}
          idNumberHidden={idNumberHidden}
          fixedProduct
          onSubmit={async (body) => {
            const r = await apiSend("POST", `/api/admin/insurance/${order.id}/recreate`, body);
            if (r.ok) {
              close();
              router.refresh();
            }
            return r;
          }}
          onClose={close}
        />
      )}
      {open === "edit" && (
        <OrderDialog
          title="Sửa đơn"
          submitLabel="Lưu"
          initial={initial}
          schoolName={schoolName}
          idNumberHidden={idNumberHidden}
          fixedProduct
          onSubmit={async (body) => {
            const r = await apiSend("PATCH", `/api/admin/insurance/${order.id}`, body);
            if (r.ok) {
              close();
              router.refresh();
            } else if (isStale(r)) onStale();
            return r;
          }}
          onClose={close}
        />
      )}
      {simple && (
        <ConfirmDialog
          open
          title={SIMPLE[simple].label}
          text={SIMPLE[simple].text(order.code, order.pviSent)}
          confirmLabel={SIMPLE[simple].label}
          onConfirm={async () => {
            const r = await apiSend("POST", `/api/admin/insurance/${order.id}/${simple}`);
            if (!r.ok) {
              if (isStale(r)) onStale();
              return r.message;
            }
            close();
            router.refresh();
            return null;
          }}
          onClose={close}
        />
      )}
      {open === "finish" && <FinishDialog orderId={order.id} onStale={onStale} onClose={close} />}
      {open === "cancel" && (
        <CancelDialog
          orderId={order.id}
          pviSent={order.pviSent}
          onStale={onStale}
          onClose={close}
        />
      )}
    </div>
  );
}
