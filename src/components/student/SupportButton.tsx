"use client";

import { clsx } from "clsx";
import { X } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { closeSupportHint, supportHintClosed } from "@/lib/studentDevice";
import type { StudentState } from "@/lib/studentState";
import { supportLines, supportText } from "@/lib/supportInfo";
import { createSupportHint } from "@/lib/supportHint";
import { ZaloCopyOpen } from "./ZaloCopyOpen";
import { ZaloLogo } from "./ZaloLogo";

// Một nhịp cho cả lượt mở web: mỗi bước dựng lại màn và nút Zalo, nên nhịp không nằm trong state của nút.
let hint: ReturnType<typeof createSupportHint> | null = null;
const supportHint = () =>
  (hint ??= createSupportHint({
    now: Date.now,
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: (id) => window.clearTimeout(id),
    // Mọi hộp của web học sinh là Radix Dialog, gắn vào body lúc mở và gỡ ra lúc đóng.
    dialogOpen: () => document.querySelector('[role="dialog"]') !== null,
    watchDialogs: (fn) => {
      const observer = new MutationObserver(fn);
      observer.observe(document.body, { childList: true });
      return () => observer.disconnect();
    },
    closed: () => supportHintClosed(localStorage),
    markClosed: () => closeSupportHint(localStorage),
  }));
const subscribeHint = (fn: () => void) => supportHint().subscribe(fn);
const hintShown = () => supportHint().shown();

// raised: màn có thanh dính đáy (bước 2), nút nổi đứng trên thanh.
export function SupportButton({
  state,
  raised = false,
}: {
  state: StudentState;
  raised?: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (!state.zaloUrl) return null;
  // Thanh dính đáy cao 61 px (viền, đệm trên, nút lớn 48 px) cộng đệm đáy; nút nổi cách đỉnh thanh 16 px theo plan 2026-12-14.
  const bottom = raised
    ? "bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+77px)]"
    : "bottom-[max(1rem,env(safe-area-inset-bottom))]";
  return (
    <>
      {/* Chừa đáy màn bằng chiều cao nút nổi: cuộn hết thì nút nổi không che nút cuối màn. */}
      <div aria-hidden className="h-16 flex-none" />
      <SupportHint bottom={bottom} onOpen={() => setOpen(true)} />
      {/* Canh theo mép phải khung 480 px của web học sinh trên máy tính. Khối thương hiệu Zalo: màu xanh #0068ff viết cứng. */}
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label="Hỗ trợ qua Zalo"
        onClick={() => setOpen(true)}
        className={clsx(
          "fixed right-[max(1rem,calc(50vw-224px))] z-20 grid size-[52px] place-items-center rounded-full bg-[#0068ff] text-white shadow-(--elev-lg) hover:bg-[#0058d9] active:bg-[#004bb8]",
          bottom,
        )}
      >
        <ZaloLogo size={32} />
      </button>
      {open && <SupportDialog state={state} onClose={() => setOpen(false)} />}
    </>
  );
}

// Không có aria-live: trình đọc màn hình không đọc lại lời nhắc mỗi phút. Ẩn bằng invisible để nút trong lời nhắc rời thứ tự Tab.
function SupportHint({ bottom, onOpen }: { bottom: string; onOpen: () => void }) {
  const shown = useSyncExternalStore(subscribeHint, hintShown, () => false);
  return (
    <div
      className={clsx(
        "fixed right-[calc(max(1rem,calc(50vw-224px))+62px)] z-20 flex w-[220px] origin-[100%_calc(100%-26px)] items-start gap-0.5 rounded-[14px] border border-line bg-card py-[9px] pr-1 pl-3 text-[14px] leading-[1.4] font-semibold text-text shadow-(--elev-lg) transition-[opacity,translate,scale,visibility] duration-200 ease-out",
        "after:absolute after:-right-[7px] after:bottom-5 after:size-3 after:rotate-45 after:border-t after:border-r after:border-line after:bg-card",
        bottom,
        !shown && "invisible translate-x-2.5 scale-90 opacity-0",
      )}
    >
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onOpen}
        className="flex-1 pt-px text-left text-text"
      >
        Vui lòng liên hệ để nhận được sự hỗ trợ
      </button>
      <button
        type="button"
        aria-label="Ẩn lời nhắc"
        onClick={() => supportHint().close()}
        className="grid size-7 flex-none place-items-center rounded-full text-text-2 hover:bg-surface"
      >
        <X size={16} aria-hidden />
      </button>
    </div>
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
