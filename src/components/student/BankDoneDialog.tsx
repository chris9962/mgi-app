"use client";

import { Gift, Heart, ShieldCheck, Trophy } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { bankDoneView, type DoneLine, type DonePrimary } from "@/lib/bankDone";
import { markThanksSeen, thanksSeen } from "@/lib/studentDevice";
import type { StudentState } from "@/lib/studentState";

const ICON = { gift: Gift, insurance: ShieldCheck, fund: Heart };

// Vị trí cố định: hoa giấy giống nhau mỗi lần mở, không cần số ngẫu nhiên lúc vẽ.
const CONFETTI = [
  [6, 0, -18, "bg-accent"],
  [14, 260, 22, "bg-ok"],
  [22, 120, -10, "bg-warn"],
  [31, 380, 16, "bg-accent-light"],
  [39, 60, -24, "bg-ok"],
  [47, 300, 12, "bg-accent"],
  [55, 180, -14, "bg-warn"],
  [63, 420, 20, "bg-accent"],
  [71, 90, -8, "bg-accent-light"],
  [79, 340, 26, "bg-ok"],
  [87, 210, -20, "bg-warn"],
  [94, 40, 10, "bg-accent"],
] as const;

function Lines({ lines, tone }: { lines: DoneLine[]; tone: "earned" | "next" }) {
  return (
    <ul className="flex flex-col gap-1.5">
      {lines.map((l) => {
        const Icon = ICON[l.icon];
        return tone === "earned" ? (
          <li
            key={l.text}
            className="flex items-center gap-2 rounded-[10px] bg-surface px-2.5 py-2 text-left text-sm font-semibold"
          >
            <Icon size={18} aria-hidden className="flex-none text-accent-ink" />
            <span className="wrap-anywhere">{l.text}</span>
          </li>
        ) : (
          <li key={l.text} className="flex items-center gap-2 text-sm">
            <Icon size={18} aria-hidden className="flex-none text-ok-ink" />
            <span className="wrap-anywhere">{l.text}</span>
          </li>
        );
      })}
    </ul>
  );
}

// Hộp hiện ngay khi ngân hàng vừa đủ ảnh (chốt 2026-12-11); lần đầu của hồ sơ kèm câu cảm ơn ở Cài đặt, thay hộp Cảm ơn riêng.
export function BankDoneDialog({
  state,
  bankId,
  onClose,
}: {
  state: StudentState;
  bankId: string;
  // primary: học sinh bấm nút chính; không có là bấm Để sau, Esc.
  onClose: (primary?: DonePrimary) => void;
}) {
  const customerId = state.customer.id;
  const [thanks] = useState(() => (thanksSeen(localStorage, customerId) ? "" : state.thanksText));
  const view = bankDoneView(state, bankId);
  if (!view) return null;
  const close = (primary?: DonePrimary) => {
    markThanksSeen(localStorage, customerId);
    onClose(primary);
  };
  const pct = (n: number) => `${view.total ? Math.round((n / view.total) * 100) : 100}%`;
  return (
    <Dialog open bare title={view.title} onClose={() => close()} width={400}>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 overflow-hidden motion-reduce:hidden"
      >
        {CONFETTI.map(([left, delay, drift, color], i) => (
          <span
            key={i}
            className={`anim-confetti absolute top-0 h-2.5 w-1.5 rounded-[1px] ${color}`}
            style={
              {
                left: `${left}%`,
                animationDelay: `${delay}ms`,
                "--drift": `${drift}px`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="flex flex-col items-center gap-3.5 pt-5 text-center">
        <span
          aria-hidden
          className="anim-trophy grid size-16 place-items-center rounded-full bg-accent-soft text-accent-ink"
        >
          <Trophy size={32} />
        </span>
        <p aria-hidden className="text-xl leading-tight font-bold">
          {view.title}
        </p>
        {view.thanks && (
          <p className="flex w-full items-center justify-center gap-2 rounded-[10px] bg-accent-soft px-3 py-2.5 text-[14.5px] leading-snug font-semibold text-accent-ink">
            <Heart size={18} aria-hidden className="flex-none" />
            {view.thanks}
          </p>
        )}
        <div className="flex w-full flex-col gap-1.5">
          <p className="text-[13px] font-semibold text-text-2">{`Đã xong ${view.done}/${view.total} ngân hàng`}</p>
          <div aria-hidden className="h-2 overflow-hidden rounded-full bg-surface">
            <div
              className="anim-bar h-full rounded-full bg-accent"
              style={{ width: pct(view.done), "--bar-from": pct(view.done - 1) } as CSSProperties}
            />
          </div>
        </div>
        {view.earned.length > 0 && (
          <div className="flex w-full flex-col items-start gap-1.5">
            {view.pendingLabel && (
              <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[12.5px] font-semibold text-accent-ink">
                Quà chờ kiểm tra
              </span>
            )}
            <div className="w-full">
              <Lines lines={view.earned} tone="earned" />
            </div>
          </div>
        )}
        {view.mission && (
          <div className="flex w-full flex-col gap-2 rounded-[14px] border-[1.5px] border-dashed border-accent p-3 text-left">
            <p className="flex items-center gap-2 text-[14.5px] font-bold">
              {view.mission.fund && (
                <Heart size={18} aria-hidden className="flex-none text-accent-ink" />
              )}
              {view.mission.heading}
            </p>
            <p className="text-sm">{view.mission.text}</p>
            {view.mission.lines.length > 0 && (
              <>
                <p className="mt-0.5 text-[13px] font-semibold text-text-2">Quà tặng kèm</p>
                <Lines lines={view.mission.lines} tone="next" />
              </>
            )}
          </div>
        )}
        {thanks && <p className="text-[13.5px] text-text-2">{thanks}</p>}
        <Button large block data-autofocus onClick={() => close(view.primary)}>
          {view.primary.label}
        </Button>
        {view.mission && (
          <Button variant="ghost" block className="-mt-1.5 text-text-2" onClick={() => close()}>
            Để sau
          </Button>
        )}
      </div>
    </Dialog>
  );
}
