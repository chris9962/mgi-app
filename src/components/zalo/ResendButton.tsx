"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { TextField } from "@/components/ui/TextField";
import { apiSend } from "@/lib/api";

export function ResendButton({
  id,
  fullName,
  toPhone,
}: {
  id: string;
  fullName: string;
  toPhone: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [errors, setErrors] = useState<{ toPhone?: string; form?: string }>({});
  const [pending, setPending] = useState(false);
  const [stale, setStale] = useState(false);

  function close() {
    setOpen(false);
    setErrors({});
    // Máy chủ vừa từ chối vì tin đã đổi ở tab khác: đóng hộp thì tải lại bảng, dòng Lỗi cũ không còn nút Gửi lại.
    if (stale) router.refresh();
    setStale(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    const r = await apiSend("POST", `/api/admin/zalo/${id}/resend`, {
      toPhone: String(new FormData(event.currentTarget).get("toPhone") ?? ""),
    });
    setPending(false);
    // Tab khác vừa gửi lại hay mất mạng không phải lỗi của SĐT: báo ở dòng chung, không đánh dấu ô sai.
    if (!r.ok) {
      // Mất mạng thì không có status: tải lại lúc đó ra trang lỗi của trình duyệt.
      if (r.status && r.field !== "toPhone") setStale(true);
      return setErrors(r.field === "toPhone" ? { toPhone: r.message } : { form: r.message });
    }
    close();
    router.refresh();
  }

  return (
    <>
      <Button
        variant="secondary"
        onClick={() => setOpen(true)}
        aria-label={`Gửi lại tin cho ${fullName}`}
      >
        Gửi lại
      </Button>
      {open && (
        <Dialog
          open
          title="Gửi lại tin Zalo"
          onClose={close}
          dismissible={!pending}
          footer={
            <>
              <Button variant="secondary" disabled={pending} onClick={close}>
                Huỷ
              </Button>
              <Button type="submit" form="zalo-resend" disabled={pending}>
                Gửi lại
              </Button>
            </>
          }
        >
          <form
            id="zalo-resend"
            onSubmit={submit}
            noValidate
            className="flex flex-col gap-3.5 pb-1"
          >
            <TextField
              name="toPhone"
              label="SĐT nhận"
              required
              inputMode="numeric"
              defaultValue={toPhone}
              error={errors.toPhone}
              data-autofocus
            />
            {errors.form && (
              <p role="alert" className="text-[12.5px] text-danger">
                {errors.form}
              </p>
            )}
          </form>
        </Dialog>
      )}
    </>
  );
}
