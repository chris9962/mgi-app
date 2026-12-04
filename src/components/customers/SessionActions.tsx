"use client";

import { Check, Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, inputClass } from "@/components/ui/Field";
import { InfoList } from "@/components/ui/InfoList";
import { ConfirmDialog } from "@/components/users/ConfirmDialog";
import { apiSend } from "@/lib/api";
import { formatDateTime } from "@/lib/dates";
import { formatPhone } from "@/lib/text";

type LoginLink = { url: string; expiresAt: string; parentPhone: string };

export function SessionActions({
  customerId,
  fullName,
  signedIn,
}: {
  customerId: string;
  fullName: string;
  signedIn: boolean;
}) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [link, setLink] = useState<LoginLink | null>(null);

  async function createLink() {
    if (creating) return;
    setCreating(true);
    setError("");
    const r = await apiSend<LoginLink>("POST", `/api/admin/customers/${customerId}/login-link`);
    setCreating(false);
    if (!r.ok) return setError(r.message);
    setLink(r.data);
  }

  return (
    <>
      {error && (
        <span role="alert" className="mr-auto text-[13px] text-danger">
          {error}
        </span>
      )}
      {signedIn && (
        <Button variant="danger" onClick={() => setConfirm(true)}>
          Đăng xuất học sinh
        </Button>
      )}
      <Button aria-disabled={creating || undefined} onClick={createLink}>
        Tạo link đăng nhập
      </Button>
      {confirm && (
        <ConfirmDialog
          open
          title="Đăng xuất học sinh"
          text={`Đăng xuất ${fullName}?`}
          confirmLabel="Đăng xuất học sinh"
          danger
          busy={refreshing}
          onConfirm={async () => {
            const r = await apiSend("DELETE", `/api/admin/customers/${customerId}/session`);
            if (!r.ok) return r.message;
            startTransition(() => {
              setConfirm(false);
              router.refresh();
            });
            return null;
          }}
          onClose={() => setConfirm(false)}
        />
      )}
      {link && <LinkDialog link={link} onClose={() => setLink(null)} />}
    </>
  );
}

function LinkDialog({ link, onClose }: { link: LoginLink; onClose: () => void }) {
  const id = useId();
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <Dialog open title="Link đăng nhập" onClose={onClose} width={480}>
      <Field id={id} label="Link">
        <div className="flex gap-2">
          <input
            id={id}
            readOnly
            value={link.url}
            onFocus={(e) => e.currentTarget.select()}
            className={`${inputClass} min-w-0 font-mono text-[13px]`}
          />
          <Button
            variant="secondary"
            data-autofocus
            className="flex-none"
            onClick={async () => {
              // Trang chạy http thì trình duyệt không có navigator.clipboard: phải báo không chép được.
              try {
                await navigator.clipboard.writeText(link.url);
                setCopy("copied");
              } catch {
                setCopy("failed");
              }
            }}
          >
            {copy === "copied" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
            Sao chép link
          </Button>
        </div>
      </Field>
      <span
        aria-live="polite"
        className={`text-[13px] empty:hidden ${copy === "failed" ? "text-danger" : "text-text-2"}`}
      >
        {copy === "copied" && "Đã sao chép"}
        {copy === "failed" && "Không sao chép được"}
      </span>
      <InfoList
        items={[
          ["SĐT phụ huynh", formatPhone(link.parentPhone)],
          [
            "Hết hạn lúc",
            <span key="e" className="tabular-nums">
              {formatDateTime(link.expiresAt)}
            </span>,
          ],
        ]}
      />
    </Dialog>
  );
}
