"use client";

import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import type { StudentState } from "@/lib/studentState";
import { supportLines, supportText } from "@/lib/supportInfo";
import { ZaloCopyOpen } from "./ZaloCopyOpen";
import { ZaloLogo } from "./ZaloLogo";

export function SupportButton({ state }: { state: StudentState }) {
  const [open, setOpen] = useState(false);
  if (!state.zaloUrl) return null;
  return (
    <>
      {/* Chừa đáy màn bằng chiều cao nút nổi: cuộn hết thì nút nổi không che nút cuối màn. */}
      <div aria-hidden className="h-16 flex-none" />
      {/* Canh theo mép phải khung 480 px của web học sinh trên máy tính. Khối thương hiệu Zalo: màu xanh #0068ff viết cứng. */}
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label="Hỗ trợ qua Zalo"
        onClick={() => setOpen(true)}
        className="fixed right-[max(1rem,calc(50vw-224px))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 grid size-[52px] place-items-center rounded-full bg-[#0068ff] text-white shadow-(--elev-lg) hover:bg-[#0058d9] active:bg-[#004bb8]"
      >
        <ZaloLogo size={32} />
      </button>
      {open && <SupportDialog state={state} onClose={() => setOpen(false)} />}
    </>
  );
}

function SupportDialog({ state, onClose }: { state: StudentState; onClose: () => void }) {
  const lines = supportLines(state);
  return (
    <Dialog open title="Hỗ trợ qua Zalo" onClose={onClose} width={420}>
      <div className="flex flex-col gap-1.5">
        <h3 className="text-[13px] font-semibold text-text-2">Thông tin hồ sơ</h3>
        {/* Trình duyệt chặn clipboard thì một cú bấm chọn hết để chép tay. */}
        <p className="flex flex-col rounded-xl bg-surface px-3.5 py-2.5 select-all">
          <strong>{lines[0]}</strong>
          {lines.slice(1).map((line) => (
            <span key={line}>{line}</span>
          ))}
        </p>
      </div>
      <ZaloCopyOpen
        url={state.zaloUrl}
        text={supportText(lines)}
        label="Sao chép và mở Zalo"
        autoFocus
      />
    </Dialog>
  );
}
