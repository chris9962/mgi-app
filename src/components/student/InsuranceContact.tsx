"use client";

import { clsx } from "clsx";
import { Check, Copy, ExternalLink } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Dialog } from "@/components/ui/Dialog";
import type { StudentState, StudentVoucher } from "@/lib/studentState";
import { insuranceSupportText, missingItem } from "@/lib/supportInfo";

// Là thẻ a chứ không phải button: trình duyệt không cho button xuống dòng giữa chữ, câu sẽ gãy thành hai khối.
export function InsuranceContact({
  state,
  voucher,
  className = "text-sm",
}: {
  state: StudentState;
  voucher: StudentVoucher;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  if (!state.zaloOaUrl) return null;
  return (
    <>
      <p className={clsx("leading-relaxed", className)}>
        {`Nếu chưa nhận được ${missingItem(voucher)}, vui lòng `}
        <a
          href={state.zaloOaUrl}
          aria-haspopup="dialog"
          onClick={(e) => {
            e.preventDefault();
            setOpen(true);
          }}
          className="font-semibold text-accent-ink underline underline-offset-2 hover:text-accent-hover"
        >
          liên hệ Zalo để được hỗ trợ
        </a>
      </p>
      {open && (
        <ContactDialog
          url={state.zaloOaUrl}
          text={insuranceSupportText(state, voucher)}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

const ACTION =
  "flex h-12 w-full items-center justify-center gap-2 rounded-[10px] border px-3 text-[15px] font-semibold";
const FILLED =
  "border-transparent bg-accent text-on-accent hover:bg-accent-hover active:bg-accent-ink";
const OUTLINED = "border-accent bg-card text-accent-ink hover:bg-accent-soft/40";

// Zalo không có link chèn sẵn nội dung tin: học sinh tự chép, mở Zalo OA rồi dán.
function ContactDialog({ url, text, onClose }: { url: string; text: string; onClose: () => void }) {
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const copied = copy === "copied";
  return (
    <Dialog open title="Liên hệ Zalo để được hỗ trợ" onClose={onClose} width={420}>
      <ol className="flex flex-col gap-[18px]">
        <Step no={1}>
          <strong className="leading-[26px] font-semibold">Sao chép nội dung</strong>
          {/* Trình duyệt chặn clipboard thì một cú bấm chọn hết để chép tay. */}
          <p className="rounded-xl bg-surface px-3 py-2.5 text-sm leading-[1.6] whitespace-pre-line select-all">
            {text}
          </p>
          <div>
            <button
              type="button"
              data-autofocus
              onClick={async () => {
                // Trình duyệt trong app Zalo hay trang http không có clipboard: không được báo đã chép.
                try {
                  await navigator.clipboard.writeText(text);
                  setCopy("copied");
                } catch {
                  setCopy("failed");
                }
              }}
              className={clsx(ACTION, copied ? OUTLINED : FILLED)}
            >
              {copied ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
              {copied ? "Đã sao chép" : "Sao chép"}
            </button>
            <p
              aria-live="polite"
              className={
                copy === "failed" ? "mt-2.5 text-center text-[13px] text-danger" : "sr-only"
              }
            >
              {copied && "Đã sao chép"}
              {copy === "failed" && "Không sao chép được"}
            </p>
          </div>
        </Step>
        <Step no={2} middle>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className={clsx(ACTION, copied ? FILLED : OUTLINED)}
          >
            Mở Zalo OA
            <ExternalLink size={15} aria-hidden />
          </a>
        </Step>
        <Step no={3}>
          <strong className="leading-[26px] font-semibold">
            Dán nội dung vừa sao chép vào ô tin nhắn, rồi gửi
          </strong>
        </Step>
      </ol>
    </Dialog>
  );
}

function Step({ no, middle, children }: { no: number; middle?: boolean; children: ReactNode }) {
  return (
    <li className={clsx("flex gap-2.5", middle && "items-center")}>
      <span className="grid size-[26px] flex-none place-items-center rounded-full bg-accent-soft text-sm font-bold text-accent-ink">
        {no}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">{children}</div>
    </li>
  );
}
